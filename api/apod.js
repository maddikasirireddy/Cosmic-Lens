const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const TODAY_CACHE_TTL_MS = 15 * 60_000;
const FALLBACK_TODAY_CACHE_TTL_MS = 5 * 60_000;
const DATE_CACHE_TTL_MS = 60 * 60_000;
const MAX_CACHE_ENTRIES = 100;
const PRIMARY_TIMEOUT_MS = 3_500;
const FALLBACK_TIMEOUT_MS = 4_500;
const FALLBACK_CONCURRENCY = 5;
const APOD_ARCHIVE_START_MS = Date.UTC(1995, 5, 20);
const DAY_MS = 86_400_000;

const APOD_BASIC_URL = "https://science.nasa.gov/wp-json/wp/v2/apod-basic";
const NAMED_HTML_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
};

const rateLimitStore = new Map();
const responseCache = new Map();

/** Extract the client IP address from forwarded or socket headers. */
function getClientIp(req) {
  const forwarded = req.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

/** Enforce a fixed-window per-IP rate limit to protect the NASA API quota. */
function checkRateLimit(ip, now = Date.now()) {
  if (rateLimitStore.size > 1000) {
    for (const [key, entry] of rateLimitStore.entries()) {
      if (now >= entry.resetAt) rateLimitStore.delete(key);
    }
  }

  const current = rateLimitStore.get(ip);
  if (!current || now >= current.resetAt) {
    const entry = { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS };
    rateLimitStore.set(ip, entry);
    return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - 1, resetAt: entry.resetAt };
  }

  if (current.count >= RATE_LIMIT_MAX_REQUESTS) {
    return { allowed: false, remaining: 0, resetAt: current.resetAt };
  }

  current.count += 1;
  return {
    allowed: true,
    remaining: RATE_LIMIT_MAX_REQUESTS - current.count,
    resetAt: current.resetAt,
  };
}

/** Read a non-expired entry from the bounded in-memory APOD cache. */
function getCachedResponse(cacheKey, now = Date.now()) {
  const entry = responseCache.get(cacheKey);
  if (!entry) return null;
  if (now >= entry.expiresAt) {
    responseCache.delete(cacheKey);
    return null;
  }
  return entry;
}

/** Store an APOD response in the bounded in-memory cache. */
function setCachedResponse(cacheKey, data, ttlMs, source, now = Date.now()) {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) responseCache.delete(oldestKey);
  }
  responseCache.set(cacheKey, { data, source, expiresAt: now + ttlMs });
}

/** Remove any occurrence of the API key from error text before sending to clients. */
function redactSecrets(text, apiKey) {
  let safe = String(text || "");
  if (apiKey) {
    safe = safe.split(apiKey).join("[REDACTED]");
    const encoded = encodeURIComponent(apiKey);
    if (encoded !== apiKey) {
      safe = safe.split(encoded).join("[REDACTED]");
    }
  }
  return safe;
}

/** Decode common named and numeric HTML entities into plain text. */
function decodeHtmlEntities(text) {
  return String(text || "").replace(
    /&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g,
    (match, entity) => {
      if (entity.startsWith("#x") || entity.startsWith("#X")) {
        const code = Number.parseInt(entity.slice(2), 16);
        return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
      }
      if (entity.startsWith("#")) {
        const code = Number.parseInt(entity.slice(1), 10);
        return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
      }
      return NAMED_HTML_ENTITIES[entity.toLowerCase()] ?? match;
    }
  );
}

/** Safely strip HTML markup from fallback APOD descriptions. */
function stripHtml(html) {
  const withBreaks = String(html || "").replace(/<(?:br\s*\/?|\/p|\/div)>/gi, " ");
  const withoutTags = withBreaks.replace(/<[^>]*>/g, "");
  return decodeHtmlEntities(withoutTags).replace(/\s+/g, " ").trim();
}

/** Format a YYYY-MM-DD date string into apod-basic's YYMMDD path segment. */
function toApodBasicSlug(dateStr) {
  return dateStr.replaceAll("-", "").slice(2);
}

/** Normalize an apod-basic item to match the primary APOD schema. */
function normalizeApodBasicItem(entry) {
  if (!entry || typeof entry !== "object") return null;
  const isImage = entry.media_type === "image";
  const imageUrl = isImage ? entry.hdurl || "" : "";
  const articleUrl = entry.permalink || entry.url || "";

  return {
    date: entry.date || "",
    title: decodeHtmlEntities(entry.title || "").trim(),
    explanation: stripHtml(entry.explanation || "")
      .replace(/^Explanation:\s*/i, "")
      .trim(),
    media_type: isImage ? "image" : "video",
    url: isImage ? imageUrl : articleUrl,
    ...(isImage ? { hdurl: imageUrl } : {}),
    permalink: articleUrl,
    alt: decodeHtmlEntities(entry.alt || "").trim(),
  };
}

/** Generate unique random YYMMDD slugs from the APOD archive (1995-06-20 to today). */
function pickRandomArchiveSlugs(totalNeeded, excludeSlugs = new Set()) {
  const todayUtc = Date.UTC(
    new Date().getUTCFullYear(),
    new Date().getUTCMonth(),
    new Date().getUTCDate()
  );
  const totalDays = Math.max(1, Math.floor((todayUtc - APOD_ARCHIVE_START_MS) / DAY_MS) + 1);
  const picked = [];
  const seen = new Set(excludeSlugs);
  const maxAttempts = totalNeeded * 4;

  for (let i = 0; i < maxAttempts && picked.length < totalNeeded; i += 1) {
    const offsetDays = Math.floor(Math.random() * totalDays);
    const isoDate = new Date(APOD_ARCHIVE_START_MS + offsetDays * DAY_MS)
      .toISOString()
      .slice(0, 10);
    const slug = toApodBasicSlug(isoDate);
    if (!seen.has(slug)) {
      seen.add(slug);
      picked.push(slug);
    }
  }
  return picked;
}

/** Fetch JSON with an explicit AbortController timeout. */
async function fetchJsonWithTimeout(url, timeoutMs) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json")
      ? await response.json()
      : null;
    return { response, data };
  } finally {
    clearTimeout(timeoutId);
  }
}

/** Fetch random APOD entries from apod-basic using bounded concurrency. */
async function fetchRandomFallback(requestedCount) {
  const results = [];
  const triedSlugs = new Set();
  const maxCandidates = Math.min(requestedCount * 2, requestedCount + 12);

  while (results.length < requestedCount && triedSlugs.size < maxCandidates) {
    const batchTarget = Math.min(
      requestedCount - results.length,
      maxCandidates - triedSlugs.size
    );
    const slugs = pickRandomArchiveSlugs(batchTarget, triedSlugs);
    if (slugs.length === 0) break;
    slugs.forEach((s) => triedSlugs.add(s));

    let nextIndex = 0;
    const workerCount = Math.min(FALLBACK_CONCURRENCY, slugs.length);

    async function worker() {
      while (nextIndex < slugs.length && results.length < requestedCount) {
        const slug = slugs[nextIndex];
        nextIndex += 1;
        try {
          const { response, data } = await fetchJsonWithTimeout(
            `${APOD_BASIC_URL}/${slug}`,
            FALLBACK_TIMEOUT_MS
          );
          if (response.ok && data && !Array.isArray(data)) {
            const normalized = normalizeApodBasicItem(data);
            if (normalized && results.length < requestedCount) {
              results.push(normalized);
            }
          }
        } catch {
          // Skip transient individual archive misses during random sampling
        }
      }
    }

    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  }

  if (results.length === 0) {
    return { ok: false, status: 502, error: "Unable to fetch NASA fallback data" };
  }
  return { ok: true, status: 200, data: results.slice(0, requestedCount) };
}

/** Fetch today's, dated, or random APOD data from the apod-basic fallback. */
async function fetchFallback({ date, parsedCount }) {
  if (parsedCount) {
    return fetchRandomFallback(parsedCount);
  }

  const url = date
    ? `${APOD_BASIC_URL}/${toApodBasicSlug(date)}`
    : `${APOD_BASIC_URL}?per_page=1`;

  try {
    const { response, data } = await fetchJsonWithTimeout(url, FALLBACK_TIMEOUT_MS);

    if (!response.ok) {
      const msg = data?.message || `NASA fallback request failed (HTTP ${response.status}).`;
      return { ok: false, status: response.status, error: msg };
    }

    const rawEntry = Array.isArray(data) ? data[0] : data;
    const normalized = normalizeApodBasicItem(rawEntry);
    if (!normalized) {
      return { ok: false, status: 502, error: "Invalid response from NASA fallback API" };
    }

    return { ok: true, status: 200, data: normalized };
  } catch (error) {
    const status = error?.name === "AbortError" ? 504 : 502;
    const msg =
      error?.name === "AbortError"
        ? "NASA fallback API request timed out"
        : "Unable to fetch NASA fallback data";
    return { ok: false, status, error: msg };
  }
}

/** Reset rate-limit and cache state (intended for unit tests). */
export function resetState() {
  rateLimitStore.clear();
  responseCache.clear();
}

export default async function handler(req, res) {
  if (req.method && req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.NASA_API_KEY;
  if (!apiKey) {
    return res
      .status(500)
      .json({ error: "NASA_API_KEY is not configured on the server" });
  }

  const clientIp = getClientIp(req);
  const rate = checkRateLimit(clientIp);
  res.setHeader?.("X-RateLimit-Limit", String(RATE_LIMIT_MAX_REQUESTS));
  res.setHeader?.("X-RateLimit-Remaining", String(rate.remaining));

  if (!rate.allowed) {
    const retryAfterSec = Math.max(1, Math.ceil((rate.resetAt - Date.now()) / 1000));
    res.setHeader?.("Retry-After", String(retryAfterSec));
    return res
      .status(429)
      .json({ error: "Too many requests. Please try again shortly." });
  }

  const { date, count } = req.query || {};
  const params = new URLSearchParams();
  let parsedCount = 0;
  let cacheKey = null;
  let cacheTtlMs = 0;

  if (date !== undefined && date !== "") {
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res
        .status(400)
        .json({ error: "Invalid date format. Expected YYYY-MM-DD." });
    }
    params.append("date", date);
    cacheKey = `date:${date}`;
    cacheTtlMs = DATE_CACHE_TTL_MS;
  } else if (count !== undefined && count !== "") {
    parsedCount = Number.parseInt(String(count), 10);
    if (
      !/^\d+$/.test(String(count)) ||
      parsedCount < 1 ||
      parsedCount > 100
    ) {
      return res
        .status(400)
        .json({ error: "Invalid count. Expected an integer from 1 to 100." });
    }
    params.append("count", String(parsedCount));
  } else {
    cacheKey = `today:${new Date().toISOString().slice(0, 10)}`;
    cacheTtlMs = TODAY_CACHE_TTL_MS;
  }

  if (cacheKey) {
    const cached = getCachedResponse(cacheKey);
    if (cached) {
      const maxAgeSec = Math.floor(cacheTtlMs / 1000);
      res.setHeader?.(
        "Cache-Control",
        `s-maxage=${maxAgeSec}, stale-while-revalidate=${maxAgeSec * 2}`
      );
      res.setHeader?.("X-Cache", "HIT");
      res.setHeader?.("X-Source", cached.source);
      return res.status(200).json(cached.data);
    }
  }

  params.append("api_key", apiKey);

  let shouldFallback = false;
  let primaryFailureStatus = 502;
  let primaryFailureMessage = "Unable to fetch NASA data";

  try {
    const { response, data } = await fetchJsonWithTimeout(
      `https://api.nasa.gov/planetary/apod?${params.toString()}`,
      PRIMARY_TIMEOUT_MS
    );

    if (response.ok && data) {
      if (cacheKey) {
        setCachedResponse(cacheKey, data, cacheTtlMs, "primary");
        const maxAgeSec = Math.floor(cacheTtlMs / 1000);
        res.setHeader?.(
          "Cache-Control",
          `s-maxage=${maxAgeSec}, stale-while-revalidate=${maxAgeSec * 2}`
        );
        res.setHeader?.("X-Cache", "MISS");
      } else {
        res.setHeader?.("Cache-Control", "no-store");
      }
      res.setHeader?.("X-Source", "primary");
      return res.status(200).json(data);
    }

    if (response.status >= 500 || (response.ok && !data)) {
      shouldFallback = true;
      primaryFailureStatus = response.ok ? 502 : response.status;
      primaryFailureMessage =
        data?.error?.message ||
        (typeof data?.error === "string" ? data.error : null) ||
        data?.msg ||
        `NASA API request failed (HTTP ${primaryFailureStatus}).`;
    } else {
      const rawMessage =
        data?.error?.message ||
        (typeof data?.error === "string" ? data.error : null) ||
        data?.msg ||
        `NASA API request failed (HTTP ${response.status}).`;
      return res
        .status(response.status)
        .json({ error: redactSecrets(rawMessage, apiKey) });
    }
  } catch (error) {
    shouldFallback = true;
    primaryFailureStatus = error?.name === "AbortError" ? 504 : 502;
    primaryFailureMessage =
      error?.name === "AbortError"
        ? "NASA API request timed out"
        : "Unable to fetch NASA data";
  }

  if (shouldFallback) {
    const fallback = await fetchFallback({
      date: date || "",
      parsedCount,
    });

    if (fallback.ok) {
      if (cacheKey) {
        const ttl = date ? DATE_CACHE_TTL_MS : FALLBACK_TODAY_CACHE_TTL_MS;
        setCachedResponse(cacheKey, fallback.data, ttl, "fallback");
        const maxAgeSec = Math.floor(ttl / 1000);
        res.setHeader?.(
          "Cache-Control",
          `s-maxage=${maxAgeSec}, stale-while-revalidate=${maxAgeSec * 2}`
        );
        res.setHeader?.("X-Cache", "MISS");
      } else {
        res.setHeader?.("Cache-Control", "no-store");
      }
      res.setHeader?.("X-Source", "fallback");
      return res.status(200).json(fallback.data);
    }

    return res.status(fallback.status || primaryFailureStatus).json({
      error: redactSecrets(fallback.error || primaryFailureMessage, apiKey),
    });
  }
}

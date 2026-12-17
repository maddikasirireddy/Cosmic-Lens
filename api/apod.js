const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const TODAY_CACHE_TTL_MS = 15 * 60_000;
const DATE_CACHE_TTL_MS = 60 * 60_000;
const MAX_CACHE_ENTRIES = 100;
const UPSTREAM_TIMEOUT_MS = 10_000;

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
function setCachedResponse(cacheKey, data, ttlMs, now = Date.now()) {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) responseCache.delete(oldestKey);
  }
  responseCache.set(cacheKey, { data, expiresAt: now + ttlMs });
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
    const parsedCount = Number.parseInt(String(count), 10);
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
      res.setHeader?.("Cache-Control", `s-maxage=${maxAgeSec}, stale-while-revalidate=${maxAgeSec * 2}`);
      res.setHeader?.("X-Cache", "HIT");
      return res.status(200).json(cached.data);
    }
  }

  params.append("api_key", apiKey);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const response = await fetch(
      `https://api.nasa.gov/planetary/apod?${params.toString()}`,
      { signal: controller.signal }
    );

    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json")
      ? await response.json()
      : null;

    if (!response.ok) {
      const rawMessage =
        data?.error?.message ||
        (typeof data?.error === "string" ? data.error : null) ||
        data?.msg ||
        `NASA API request failed (HTTP ${response.status}).`;
      return res
        .status(response.status)
        .json({ error: redactSecrets(rawMessage, apiKey) });
    }

    if (!data) {
      return res.status(502).json({ error: "Invalid response from NASA API" });
    }

    if (cacheKey) {
      setCachedResponse(cacheKey, data, cacheTtlMs);
      const maxAgeSec = Math.floor(cacheTtlMs / 1000);
      res.setHeader?.("Cache-Control", `s-maxage=${maxAgeSec}, stale-while-revalidate=${maxAgeSec * 2}`);
      res.setHeader?.("X-Cache", "MISS");
    } else {
      res.setHeader?.("Cache-Control", "no-store");
    }

    return res.status(200).json(data);
  } catch (error) {
    const status = error?.name === "AbortError" ? 504 : 502;
    const message =
      error?.name === "AbortError"
        ? "NASA API request timed out"
        : "Unable to fetch NASA data";
    return res.status(status).json({ error: message });
  } finally {
    clearTimeout(timeoutId);
  }
}

# CosmicLens

**Explore the Universe Through NASA's Eyes**

CosmicLens is a simple web application for exploring NASA's Astronomy Picture of the Day (APOD).

## Features

- View NASA's APOD for today or a selected date.
- Switch between standard and high-definition images when an HD image is available.
- Open the main image in fullscreen mode.
- Browse a random collection of 10 APOD entries.
- Search entries by title or description and filter by image or video.
- Switch between dark and light themes.

## Tech Stack

- HTML, CSS, JavaScript
- NASA APOD API

## Setup

1. Get a NASA API key at <https://api.nasa.gov/>.
2. Copy `.env.example` to `.env` and set `NASA_API_KEY` to your NASA API key.
3. Run locally with Vercel CLI (`vercel dev`) or deploy with `NASA_API_KEY` configured as a server-side environment variable.

API requests from the frontend are proxied through the serverless function in `api/apod.js`, keeping `NASA_API_KEY` out of client-side code.

## API

NASA Astronomy Picture of the Day: <https://api.nasa.gov/>

> **Known Upstream Issue (HTTP 503) & Fallback:** `https://api.nasa.gov/planetary/apod` may return `HTTP 503` (`upstream connect error or disconnect/reset before headers. reset reason: connection timeout` / `connection termination`) when NASA's APOD backend behind `api-umbrella` experiences an outage. When the primary endpoint times out or returns `5xx`, `api/apod.js` automatically falls back to `https://science.nasa.gov/wp-json/wp/v2/apod-basic`, normalizes the response (using `hdurl` for images, stripping HTML from explanations, and sampling random archive dates for Random 10), and keeps `NASA_API_KEY` redacted and server-side.

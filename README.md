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
2. Open `script.js` and `explore.js`.
3. Replace `YOUR_NASA_API_KEY` in both files with your new NASA API key.
4. Open `index.html` using a local web server (for example, VS Code Live Server).

The API key is included in frontend JavaScript and is visible to anyone using the site. For a public production deployment, use a backend/serverless proxy to protect the key and apply rate limiting.

## API

NASA Astronomy Picture of the Day: <https://api.nasa.gov/>

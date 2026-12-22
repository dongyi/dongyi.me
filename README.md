# dongyi.me

Minimal bilingual personal website for Cadence, 100ls, and RaceWhere, plus a running log. Plain HTML/CSS/JavaScript, no production dependencies.

## Preview locally

```sh
npm run dev
```

Open http://127.0.0.1:3000/. Requires Python 3 for the local server.

## Build

```sh
npm run build
```

`npm run preview` serves the build locally.

## Cloudflare Pages deployment

- Production website: https://dongyi.me/
- Pages project: `dongyi-me` (production branch `main`)
- Pages address: https://dongyi-me.pages.dev/

Authenticate with the Cloudflare `cf` CLI, then run:

```sh
cf auth login
npm run deploy
```

The deploy script obtains a short-lived Pages upload token from the Cloudflare API, uploads static assets through the official Pages asset API, and creates the production deployment with `cf`. No Wrangler dependency or command is used. Upload tokens stay in memory and never enter logs or source control. The script uploads only the generated `dist/` files; image provenance notes stay local. DNS points `dongyi.me` to `dongyi-me.pages.dev` with Cloudflare proxying enabled.

Edit product links and default Chinese content in `index.html`, bilingual copy in `script.js`, and presentation in `style.css`. Language choice is saved locally when browser storage is available. Default language is Chinese.

The running page lives at `/running/`. It reads `https://dongyi.me/running/activities.json`, a privacy-safe summary generated from the private `dongyi-coros` R2 catalog: dates, sport, distance, duration, pace, heart rate, split bests, and simplified route shapes. Raw GPS coordinates and FIT files stay in the bucket.

Ongoing COROS sync lives in `sync/`. The Worker stores raw FIT files and the activity catalog in that bucket, then serves the public summary. See `sync/README.md`.

The self-hosted Manrope font is licensed under the SIL Open Font License; see `assets/OFL.txt`.

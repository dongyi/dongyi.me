# COROS archive

Private Cloudflare archive for COROS activities. FIT files stay in the `dongyi-coros` R2 bucket. `index/activities.json` is the analysis catalog.

The public running page reads only `https://dongyi.me/running/activities.json`. That response is built from `index/activities.json` and `index/tracks.json`. It includes simplified route shapes and omits FIT keys, hashes, and raw GPS. Raw FIT files stay private.

## Sync Worker

`coros-sync` runs once daily at 12:00 Asia/Shanghai (04:00 UTC). It logs in to COROS Training Hub, downloads new FIT files, and updates the catalog.

Required Worker secrets:

- `COROS_ACCOUNT` — the phone number or email you use for COROS Training Hub (China region uses `teamcnapi.coros.com`)
- `COROS_PASSWORD` — your COROS account password
- `SYNC_TOKEN` — a random bearer token for `/status`, `/activities`, `/sync`, and `/fit/:id`

Set COROS credentials from this directory. Do not put real values in git or paste them into chat:

```sh
cf workers secrets update COROS_ACCOUNT --worker coros-sync --type secret_text --text "$COROS_ACCOUNT"
cf workers secrets update COROS_PASSWORD --worker coros-sync --type secret_text --text "$COROS_PASSWORD"
```

`SYNC_TOKEN` is already bound on the deployed Worker. The local copy lives in `sync/.dev.vars` (gitignored). To rotate it:

```sh
cf workers secrets update SYNC_TOKEN --worker coros-sync --type secret_text --text "$(openssl rand -hex 24)"
```

Then update `sync/.dev.vars` with the same value.

Until `COROS_ACCOUNT` and `COROS_PASSWORD` are set, scheduled sync will fail with a login error. Historical FIT exports can still be loaded with the backfill script below.

Manual sync and analysis reads need the bearer token:

```sh
curl -H "Authorization: Bearer $SYNC_TOKEN" https://coros-sync.gpxvjpbmky-d52.workers.dev/status
curl -H "Authorization: Bearer $SYNC_TOKEN" https://coros-sync.gpxvjpbmky-d52.workers.dev/activities
curl -H "Authorization: Bearer $SYNC_TOKEN" -X POST https://coros-sync.gpxvjpbmky-d52.workers.dev/sync
```

## Local backfill

Existing COROS FIT exports can be uploaded before live sync is enabled:

```sh
node scripts/backfill-local.mjs /path/to/fit-export [/path/to/more/.fit/files ...]
```

Progress is stored in `sync/.backfill/uploaded.txt`, so interrupted runs resume without re-uploading. Failed `cf r2` puts retry up to five times.

The next successful COROS sync matches those local files by start time and distance, then stores them under the COROS `labelId`.

## Analysis

Download the catalog:

```sh
cf r2 objects get index/activities.json --bucket-name dongyi-coros > activities.json
```

Each record includes sport, start time, distance, duration, heart rate, ascent, training load, and the R2 key of the original FIT file.

## Privacy

- The `dongyi-coros` R2 bucket is private. Do not attach a public custom domain.
- FIT files may contain GPS tracks. Keep the original files private.
- The public running page reads the Worker summary at `/running/activities.json`. It may include simplified route shapes, and it does not read FIT objects or publish raw coordinates.
- Rebuild the simplified shapes with `node scripts/extract-tracks.mjs` after a historical backfill.

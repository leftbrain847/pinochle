# Pinochle

Three-handed pinochle on one device: pass and play for three people, or let the computer take up to two seats. Works offline.

## Run
```
node scripts/build.mjs
```
No dependencies (Node 22+). It writes:
- `dist/pinochle.html`: the whole game in one file that fetches nothing. Open it in a browser.
- `dist/site/`: the same game plus a service worker. Served over https, it installs to a phone's home screen and opens with no connection after the first visit.

The game in progress is saved on the device, so closing the page loses nothing.

## Test
```
node --test
```

## Deployed
- Live: none yet (not hosted)
- Day snapshot: `snapshots/2026-12-27 - Pinochle.html` (frozen; never edited)
- Living version: `live/Pinochle.html` (from the first later change)
- Public: yes (J, 2026-12-28). The day was frozen before that, so index.yml's sprint log entry publishes it; later `--live` pages opt in from `sprint.config.json`. That entry needs `latest_file: live/Pinochle.html` added with the first living version, or the tile keeps the day build

## Ship a sprint day
Set `project` in `sprint.config.json`, then freeze the day's page:
```
node scripts/snapshot.mjs <page.html>            # private
node scripts/snapshot.mjs <page.html> --public   # opts in to the public sprint site
```
Commit `snapshots/` and merge the PR to `main` the same day, before midnight ET: the index's nightly refresh reads only `main`, so a snapshot left in an open PR is a lost day. Then prove it landed from an index_engine checkout: `python tools/check_day.py OWNER/REPO --project "Project" --public` must say `OK`. Public pages still have to pass the refresh's UAT and secret scan.

After the day, changes refresh the living version instead (never a new snapshot):
```
node scripts/snapshot.mjs <page.html> --live    # live/<Project>.html; the homepage tile opens it
```

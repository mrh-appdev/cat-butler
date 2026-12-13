# CatButler（貓管家）

Private, **offline-first** family ledger PWA. Track income, expenses, liquid assets, term deposits, trips, projects, and recurring rules. All ledger data stays on the device (IndexedDB / local backup).

## Features

- **Dashboard** — bento-style money tiles (net surplus, income, expense, liquid, term investments + next maturity)
- **Records** — filterable transactions with photos, multi-currency, transfers
- **Assets** — banks, wallets, credit cards, term deposits (multi-owner)
- **Plans** — trips (FX lock + settlement) and projects (spend / save)
- **Recurring rules & due tasks** — reminders, card due days, backup nudge
- **Backup** — JSON export and optional AES-encrypted backup (HTTPS / localhost)
- **i18n** — English and Traditional Chinese

## Versioning

`MAJOR.MINOR.PATCH` (see `IDEA_LOG.md` and the top of `CHANGELOG.md`):

| Segment | Meaning |
|--------|---------|
| **MAJOR** | Significant upgrades / architecture |
| **MINOR** | Major feature or workflow changes |
| **PATCH** | Fixes and small polish |

**Release checklist:** bump `version.json`, `sw.js` `CACHE_NAME`, `APP_VERSION` / `cb-build` in `index.html`, and add a top entry in `CHANGELOG.md`.

## Run / deploy

1. Serve the folder over **HTTPS** (or `localhost`) so the service worker and optional encryption work.
2. Open `index.html` (or the site root).
3. Optional: **Install** from the browser / Settings for a home-screen PWA.

GitHub Pages, Cloudflare Pages, Netlify, or a NAS static host all work. Keep this layout:

```
index.html
manifest.json
sw.js
version.json
tailwind.min.js
sync-trystero.js
icons/
images/
CHANGELOG.md
README.md
IDEA_LOG.md
```

## Data & privacy

- Data is stored **locally** in the browser (IndexedDB).
- Export JSON or encrypted backup from **Settings → Data & Backup**.
- There is **no** cloud account and **no** bank feed.
- Local notifications (optional) use the device Notification API / service worker when the app is allowed to run; there is no push server.

## Development notes

- Single-page app: most logic lives in `index.html`.
- Theme: warm cream canvas `#FAF7F2`, primary purple `#6D3A9B`, sage / sakura accents (Japanese pastel + Material 3 tokens).
- Offline shell is cached by `sw.js`; bump `CACHE_NAME` on every release.

## License / attribution

Personal / family use. Third-party: Tailwind build (`tailwind.min.js`), optional Material Symbols font when online.

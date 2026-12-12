# CatButler changelog

All notable changes to this app are listed here (newest first).

---

## 7.3.0 — 2026-12-12

### Added — Material 3 design system
- **Full M3 token layer** on `:root`: color roles (primary / secondary / tertiary / error / surface containers / outline), shape scale (4–28px + full), elevation levels 0–5, motion durations & easing curves, typography scale.
- **Material Symbols Outlined** font linked (graceful offline fallback).
- **M3 Buttons:** filled (primary), tonal, outlined, tertiary/accent, FAB — full-pill shape, state-layer hover/press, focus rings.
- **M3 Cards:** elevated surface, outline treatment, hover elevation step-up; metrics cards use level-2/3 elevation.
- **M3 Dialogs & sheets:** scrim + blur, extra-large corner radius, bottom-sheet radius on mobile, header divider, icon-button close affordance.
- **M3 Text fields:** outlined / filled behaviour, primary focus ring, label medium style, date & time native fields styled to M3 outline.
- **M3 Chips:** assist/filter style (rounded 8px), selected = secondary-container, hover state layer.
- **M3 Lists:** state-layer hover/press on settings rows, task/rule/card-reminder rows use surface-container-low + medium radius.
- **M3 Badges:** full-pill labels; error-coloured notification badges.
- **M3 Menus:** surface-container, elevation-2, item hover state.
- **M3 Tooltips:** inverse-surface style class `.m3-tooltip`.
- **M3 Tabs / nav:** secondary-container active pill; dock uses surface-container + blur.
- **M3 Toolbars / app bars:** surface + blur, outline-variant hairline.
- **M3 Carousel:** trip/project rails keep snap scrolling; cards use large radius + elevation-1.
- **M3 Motion:** standard / emphasized curves applied to cards, buttons, chips, nav; respects `prefers-reduced-motion`.
- Brand purple `#6D3A9B` mapped to `--md-sys-color-primary`; warm cream canvas retained as surface identity.

### Notes
- Existing HTML class names continue to work; M3 is applied primarily via CSS role overrides so behaviour and i18n stay intact.
- Online Material Symbols load when network is available; offline the previous emoji/SVG icons remain.

---

## 7.2.0 — 2026-12-12

### Added
- **Card Payment Reminders manager:** From Due Tasks → “Card Reminders”, list every CREDIT account, set or clear the monthly payment due day (1–31), or jump to full account edit. Clearing also removes current-period dismissed keys for that card.
- **Editable card settlement flow:** Tapping Settle / Pay on a credit-card due task now opens the Transfer form with From (liquid account), To (card), amount and note pre-filled. Users can change the amount (partial payments, different methods, points, etc.) before saving. Completing the transfer automatically dismisses that period’s task key.

### Changed
- Credit-card bill settlement no longer posts a transfer immediately via a confirm dialog; it always goes through the normal Transfer form so the paid amount is user-controlled.

### Notes on Material 3
- Full Google Material 3 adoption (buttons, sheets, lists, menus, icons, motion, shape/spacing, cards, carousel, chips, badges, dialogs, date/time pickers, text fields, switches, tabs, toolbars, tooltips) is a multi-phase visual redesign. This release focuses on the card-payment workflow and keeps the existing CatButler Japanese-pastel visual language. M3 token foundations and component migration are planned for subsequent 7.x builds so the brand palette can map cleanly onto M3 primary/secondary/tertiary roles without a big-bang rewrite.

---

## 7.1.0 — 2026-12-09

### Added
- **Backup reminders & storage visibility:** Settings → Data & Backup now displays last backup date, overdue backup reminder (30+ days or never backed up), ledger/photo storage usage, browser quota, and requests persistent storage (`navigator.storage.persist()`).

### Fixed
- **Trip `lockedRate` FX pivot:** Fixed `convertToHKD` and `convertAmount` to convert trip locked rates via `state.baseCurrency` instead of assuming `HKD`.
- **Cross-currency balance drift:** Transactions now record `accImpact` / `fromImpact` at save time so editing or deleting after FX rate changes reverses the exact original account delta.
- **Modal timer race:** `showModal` now cancels any pending 180 ms `hideModal` timer for the same modal ID.
- **PWA & offline:** Removed portrait orientation lock in `manifest.json` (`"any"`), aligned `theme_color` (`#6D3A9B`), deduplicated icon links, pre-cached `trip-wizard-hero.jpg` in `sw.js`, reset `idbPromise` on IndexedDB open error, added salted SHA-256 PIN fallback for non-HTTPS LAN, and included `projects`/`baseCurrency`/`lang` in encrypted backups.

### Changed (UI & UX)
- Widened Dashboard member filter chips so `"Whole Family"` displays without truncation.
- Widened Active Trips & Projects cards on tablet/desktop, removed duplicate percentage text, and displayed the actual locked FX rate.
- Switched mobile Records summary strip to a 2+1 grid so `"Total Expenses"` never truncates.
- Fixed initial header `↔ Transfer` visibility and added active highlight for the selected language in Settings.

---

## 7.0.2 — 2026-12-08

### Fixed
- **Local network sync not working:** Settings Join/Leave/Push handlers were never wired (`setupSyncUI` not called on init).
- Sync payload now **strips receipt photos** (and oversized covers if needed) so WebRTC data-channel transfers can complete.
- Join waits for `sync-trystero.js` / tries dynamic import, with clearer HTTPS/network error text.
- Status line keeps updating while waiting for a peer.

### Product note
- Family vs personal dual-ledger remains a future design; **7.x keeps the current single household ledger** and focuses on making P2P sync reliable.

---

## 7.0.1 — 2026-12-08

### Added
- **Local network sync** (major): peer-to-peer ledger exchange inspired by FamCare’s Trystero design.
  - Settings → **Local network sync**: enter the same room code (4+ chars) on both devices, **Join**.
  - Encrypted P2P via Trystero (Nostr relays, then BitTorrent trackers); **no CatButler server**.
  - When a peer snapshot arrives: choose **Merge (keep both)** or **Overwrite this device**.
  - **Push** sends the current ledger while connected.
  - PIN on this device is never replaced by a peer overwrite.

### Notes
- First Join needs network once to load the Trystero library from CDN; afterwards room discovery uses public relays/trackers.
- Merge is id-based (last-write-wins using `updatedAt` / transaction date-time). Account balances follow merged account records — prefer a quiet moment and review totals after merge.
- Same Wi‑Fi helps; different networks can still connect via relays but may be slower.

---

## 6.1.9 — 2026-12-08

### Changed
- **Trip & Project detail:** transaction lists replaced with **category summaries** (icon, name, txn count, total, relative bar).
  - Tap a category to expand the **transaction breakdown**; tap a row to open/edit that record.
  - Section title: **By category** / **按類別**.

---

## 6.1.8 — 2026-12-08

### Changed
- **Assets (ZH):** shortcut label `walletsJump` **錢包／儲值** → **錢包／零用金** (aligned with section title).

---

## 6.1.7 — 2026-12-08

### Added
- **Transaction photo attachments:** On Add/Edit Record, attach up to **3** receipt/photos under the note field.
  - Interactive tile grid (add · preview · remove) matching floating-card design
  - Images compressed on device (JPEG, max edge 1024px)
  - Full-screen lightbox preview
  - 📷 count badge on Dashboard Recent and Records list
  - Stored in the transaction as `images[]` (local / backup JSON)

---

## 6.1.6 — 2026-12-08

### Changed
- **Dashboard information architecture** (handier daily use):
  1. Member filter + privacy
  2. Metrics (surplus / income / expense) + explicit living/include-plans scope line
  3. Attention chips (over-budget, active trips/projects, saving plans near target)
  4. Active Trips | Projects (md+ side-by-side; **row hidden when none active**)
  5. Recent (max 5)
  6. Category budgets (**top 5** by usage % + link to manage)
  7. Monthly overview (**collapsible**; defaults collapsed on mobile)

### Fixed
- Empty plan sections no longer occupy the top of the dashboard when there are no active trips/projects.

---

## 6.1.5 — 2026-12-08

### Changed
- **Dashboard plans layout:** Active Trips and Active Projects share one row on **md+** (tablet / iPad / PC). On **mobile** they stay **stacked** (not merged into tabs) so magazine cards keep usable width. If only one section is visible, it spans full width on larger screens.

---

## 6.1.4 — 2026-12-08

### Changed
- **Dashboard:** Member filter bar moved to sit **above Monthly Overview** (order: Trips → Projects → Metrics → Budgets → Member filter → Monthly overview → Recent).
- **Assets:** Privacy eye button on the same row as Banks / Wallets / Cards / Terms shortcuts; shares hide-amounts state with Dashboard and masks account, net, subtotals, and term amounts.

---

## 6.1.3 — 2026-12-08

### Fixed
- **Purple line under Monthly Overview:** horizontal scrollbar on the overview charts used a lavender thumb (`#E5D9F2`), which read as a thin purple line. Charts now hide scrollbars; global scrollbar thumb is neutral warm grey.

### Changed
- **Dashboard order:** Active Trips and Active Projects sit directly under the member filter bar (above income/expense metrics) so plans are easier to reach.
- This file (`CHANGELOG.md`) is maintained with each release.

---

## 6.1.2 — 2026-12-08

### Fixed
- Meaningful titles for **FX gain/loss** and **reconciliation** rows (e.g. `Reconciliation for HSBC on 2026-12-07`, `FX gain for A → B on date`) instead of raw keys such as `reconcileAdjustNote · date`.
- System bookkeeping categories (adjust / FX) excluded from Monthly Overview expense chart and category budget snapshot.
- Monthly overview chart track colour neutralised; softer chart divider.

### Added
- Floating-card elevation across dashboard, rails, records, and assets (deeper paper canvas, lifted section cards).

---

## 6.1.1 — (upstream)

### Added / changed
- Dashboard mobile income/expense on the same row; surplus green / loss red.
- FX Gain & FX Loss categories with residual booking on cross-currency transfers.

---

## 6.0.44-preview — 2026-12-08

### Experiment
- Floating card UI preview (elevation tokens, magazine tile lift). Marked as preview only.

---

## 6.0.43 — 2026-12-07

### Added
- **Projects dual-mode:** Spending project or **Saving plan** (Option A: income = contribution, expense = withdrawal).
- Wizard plan-type picker; mode-aware dashboard/detail labels; demo Emergency Fund.

---

## 6.0.42 — 2026-12-07

### Fixed
- Dashboard trip/project magazine cards show the **large centred emoji** on solid colour covers when no photo is set.

---

## Earlier

See in-app “What’s new” and `version.json` notes for builds before 6.0.42.

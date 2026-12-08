# CatButler changelog

All notable changes to this app are listed here (newest first).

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

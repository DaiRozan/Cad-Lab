# Cad-Lab 2026 — Live Application Testing Notes (`note.md`)

**Test Date:** 2026-12-29  
**Fix & Re-Verification Status:** **10/10 Resolved & Live-Verified** on `http://127.0.0.1:5173/` (`1440×900`) — `npx tsc --noEmit && vite build` passed (`0` errors, `2.34s`).  
**Tested Targets:**
- **Desktop App:** `desktop/release/win-unpacked/Cad-Lab 2026.exe` (launched on Windows laptop — 4 Electron processes, `Responding: True`)
- **Live Web App:** `http://127.0.0.1:5173/` (1440×900 viewport, full interactive flow)

> **Note:** All fixes below are applied to `ui/` source & `ui/dist/`. The existing `desktop/release/Cad-Lab 2026 Setup 6.2.0.exe` still contains the pre-fix `v6.2.0` bundle until `npm run dist:win` is re-run (e.g., for `v6.3.0`).

---

## Resolution Summary Table

| ID | Issue | Status | Verification Evidence |
| :--- | :--- | :--- | :--- |
| `LIVE-01` | `Viewer3D` `getMaxAnisotropy` crash in `Design`/`Review` | **FIXED & VERIFIED** | Sync `WebGLRenderer` + `webglcontextlost` guard; both `Design` and `Review` render WebGL `<canvas>` cleanly with 0 console errors. |
| `LIVE-02` | Hardcoded dead IP `169.233.72.176:8080` + stuck UI | **FIXED & VERIFIED** | Switched dev fallback in `backend.ts` to `127.0.0.1:8080`, added `AbortSignal.timeout()` across `perfApi`/`collabApi`/`interopApi`/`verifyApi`, plus `Retry`/offline card in `CollabTab.tsx`. `0` calls to `169.233.72.176:8080`; `Perf` finishes cleanly with `role="alert"`. |
| `LIVE-03` | `/static/twins.json` aborted once on initial load | **CONFIRMED OK** | `ui/public/static/twins.json` exists locally and returns `200 OK` (first abort was StrictMode double-mount). |
| `LIVE-04` | CAD `Home` ribbon `Modify` overlap & overflow | **FIXED & VERIFIED** | All 11 `Modify` buttons sit in a crisp 2-row grid beside `Select` with `0` pairwise overlaps (`overlaps: []`). |
| `LIVE-05` | Non-functional CAD ribbon tabs & hijack redirects | **FIXED & VERIFIED** | All 10 non-Home tabs now render dedicated real panels; `Output` no longer auto-opens Plot; `Collaborate` stays inside CAD mode. |
| `LIVE-06` | `window.prompt()` breaks inside Electron `.exe` | **FIXED & VERIFIED** | Replaced all 5 `window.prompt()` calls (`Text`, `Leader`, `AI`, `DimStyle → New...`, `Layers +`) with reusable `InputPromptDialog` (`role="dialog"`). Zero `window.prompt` left in `ui/src/`. |
| `LIVE-07` | `Plot - Model` preview omits hatch fills (+ SVG XSS) | **FIXED & VERIFIED** | `exportDocToSvg()` now emits `<defs>` `<pattern>`/`<linearGradient>` + strict color/number escaping, rendered via safe `<img src="data:image/svg+xml,...">`. Brick hatch renders inside Plot preview. |
| `LIVE-08` | `Scene and inspector` button visible/dead outside Design/Review | **FIXED & VERIFIED** | Gated to `(view === 'design' || view === 'review')` in `App.tsx:952`. |
| `LIVE-09` | Bottom `Status` bar horizontal overflow at `1440×900` | **FIXED & VERIFIED** | `Elapsed`, `Activity`, and `Units: mm` are all visible with zero horizontal clipping. *(Minor cosmetic note: `Replay offline` slightly touches `GPU` readout on narrow left side.)* |
| `LIVE-10` | Missing `role="dialog"` on CAD modals | **FIXED & VERIFIED** | Confirmed `role="dialog"` + `aria-modal="true"` on `Hatch & Gradient`, `Dimension Style Manager`, `Plot - Model`, `AI Provider Connection`, `Design Center`, and `InputPromptDialog`. |

---

## 1. Runtime Crashes & Console Errors

### [LIVE-01] 3D WebGL Crash in `Design` & `Review` Tabs (`getMaxAnisotropy`)
- **Where:** Top-nav `Design` tab (after mount) and `Review` tab.
- **Error:**
  - `Uncaught TypeError: Cannot read properties of undefined (reading 'getMaxAnisotropy')` at `@react-three/drei` (`<CanvasImpl>` inside `GlBoundary`).
- **UI Result:** 3D viewport shows `"No 3D view here: 3D stopped (Cannot read properties of undefined (reading 'getMaxAnisotropy'))."` with 0 `<canvas>` elements rendered. (Note: CAD mode's `3D View` & `2V` split WebGL canvas worked without this crash.)
- **Root Cause:** `ui/src/components/Viewer3D.tsx` initializes `@react-three/drei` texture/environment anisotropy before verifying WebGL renderer `capabilities` / context availability.
- **Fix:** Add `webglcontextlost` listener + `gl.getContext()` guard in `Viewer3D.tsx` before applying anisotropy.

---

## 2. Failed Network Requests (Live Backend Unreachable)

### [LIVE-02] Hardcoded Dead IP `http://169.233.72.176:8080` Causes Timeouts Across 5 Tabs
- **Where:** `ui/src/backend.ts:5` (dev fallback).
- **Failed Requests Observed (`status 0` / `net::ERR_CONNECTION_TIMED_OUT`):**
  - **Global polling:** `GET /status`, `GET /voice/status`
  - **Perf tab:** `GET /perf/health`, `GET /perf/samples`, `POST /perf/lod` (`Simulate Assembly LOD`)
  - **Collab tab:** `GET /collab/projects`
  - **Interop tab:** `POST /interop/route`, `POST /interop/preflight`, `GET /interop/compare-samples`
  - **Verify tab:** `POST /verify/physics-fit`, `OPTIONS`/`POST /verify/bezier`, `GET /verify/sms-lever`, `GET /verify/sample-ci`
- **Silent / Stuck UI States Caused by This:**
  - **Perf:** Sample `<select>` stays empty, `Analyze` stays disabled, and clicking `Simulate Assembly LOD` leaves the UI stuck on `"Analyzing…"` with no timeout/error message.
  - **Collab:** Project list stays completely blank with no offline banner.
  - **Interop & Verify:** Action buttons fail silently with zero UI feedback (no toast/error banner).
- **Fix:** Point dev fallback to `http://127.0.0.1:8080` (or `VITE_API_URL`) and add clear offline/error banners + request timeouts in `Perf`, `Collab`, `Interop`, and `Verify`.

### [LIVE-03] Initial Load `/static/twins.json` Aborted Once
- **Where:** Initial load at `http://127.0.0.1:5173/`.
- **Error:** `GET http://127.0.0.1:5173/static/twins.json` aborted (`status 0`) on first fetch, then succeeded (`200 OK`) on retry.

---

## 3. UI & Functional Bugs Found Live

### [LIVE-04] CAD `Home` Ribbon `Modify` Panel Overlap & Overflow (1440×900)
- **Where:** CAD Workstation → `Home` ribbon.
- **Issue:** `Modify` buttons (`Move`, `Copy`, `Scale`, `Rotate`, `Trim`, `Extend`, `Fillet`, `Chamfer`, `Array`) overlap/stack over `Select`, and the ribbon overflows horizontally/vertically (causing `Select`/`Move`/`DXF` to be occluded/offscreen).
- **Fix:** Fix flex/grid wrapping and spacing in `AutoCadWorkbench.tsx` ribbon container.

### [LIVE-05] Non-Functional CAD Ribbon Tabs & Unexpected Tab Redirect
- **Where:** CAD Workstation top ribbon tabs.
- **Issues:**
  - `Insert`, `Annotate`, `Parametric`, `View`, `Manage`, `Add-ins`, `Express Tools`, `Featured Apps` all show the exact same `Home` ribbon buttons instead of switching ribbon panels.
  - Clicking `Output` immediately opens `Plot - Model` modal instead of an Output ribbon.
  - Clicking `Collaborate` exits CAD Workstation mode and redirects to the top-level `Collab` tab.

### [LIVE-06] `window.prompt()` Used by `ai` Command (Breaks in Electron `.exe`)
- **Where:** CAD Command Line `ai` command (also `Text`, `Leader`, `+ New Layer`, `DimStyle → New...`).
- **Issue:** Triggers `window.prompt("AI floor plan prompt:", "3BHK 36x24")`, which works in Chrome/browser but is disabled and silently fails inside Electron `.exe`.
- **Fix:** Replace all `window.prompt()` calls with a custom React `<InputDialog />` modal.

### [LIVE-07] `Plot - Model` Preview Omits Hatch Fills
- **Where:** `Plot - Model` modal (`dxfIO.ts` SVG export).
- **Issue:** Brick-hatched rectangle renders only as a thin outline (`fill="none" fill-opacity="0"`), omitting the hatch pattern from the plot preview.

### [LIVE-08] CAD `Scene and inspector` Header Button Does Nothing
- **Where:** CAD mode header (`aria-expanded` toggles, no visible drawer opens).

### [LIVE-09] Status Bar Horizontal Overflow at 1440×900
- **Where:** Bottom `Status` bar in `Studio` and `CAD` modes.
- **Issue:** Overflows horizontally, clipping `Elapsed`, `Activity`, and `Units: mm` off-screen.

### [LIVE-10] Missing `role="dialog"` on CAD Modals
- **Where:** `Hatch and Gradient`, `Dimension Style Manager`, `Plot - Model`, `AI Provider Connection`, and `Design Center` modals lack `role="dialog"` for accessibility.

---

## 4. What Passed Live
- **Desktop `.exe`:** `Cad-Lab 2026.exe` launched cleanly (`Responding: True`).
- **Landing & Studio:** Prompt landing page, `3BHK Residence` 2D floor plan, `Architect Agent` chat, `Results` tab (9 PNGs + tables `200 OK`).
- **CAD 2D/3D/2V:** Restored autosaved `Drawing1.dxf*`, `1`, `2V` split, `2H`, `3D View` (`[3D Iso][Shaded with Edges]`) all rendered cleanly.
- **CAD Dialogs & Tools:** `Hatch & Gradient`, `DimStyle` (`Engineering`, `Precision`), `Plot - Model`, `AI Key` (6 providers), `Update` popover (`v6.2.0` + Release Notes), double-click inline edit (`Edit RECT` + `Undo`), `HELP`/`CHECK`/`LIST`/`ID`/`AREA`/`DIST`, `Templates`, `Layout1`, `AEC`/`Elec`/`Mech` tabs.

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


---
---

# Part 2 — Top 5 AutoCAD-Category Software Research, Source-Code Analysis & Implementation Blueprint

**Research Date:** 2026-12-29  
**Goal:** Benchmark the top 5 AutoCAD-category CAD platforms running globally, dissect their architecture and unique features, inspect real open-source CAD source code implementing equivalent engines, map exact gaps against **Caliper / Cad-Lab 2026** (`ui/src/autocad/` + Python platform), and record a concrete implementation blueprint.

> **Methodology & Reverse-Engineering Note (REA):**  
> **"REA" (*Reverse Engineer Anything*, `github.com/morluto/rea`)** is an MCP bridge/skill kit that connects AI agents to binary analyzers (Ghidra, IDA, Hopper) for authorized binary analysis. The 5 commercial leaders below are **proprietary closed-source products** — we did **not** decompile or crack commercial binaries. Instead, this study uses **two legal, high-precision engineering tracks**:
> 1. **Clean-room architectural analysis** of the 5 commercial leaders via official documentation, SDK specs, DXF specifications, and published 2025–2026 release notes.
> 2. **Direct source-code inspection** of 5 flagship **open-source CAD repositories** on GitHub (`LibreCAD`, `QCAD`, `FreeCAD`, `SolveSpace`, `ezdxf`) to extract verified classes, data structures, tolerances, and exact mathematical algorithms.

---

## 1. Top 5 AutoCAD-Category Commercial Software (2025–2026)

### 1.1 Detailed Profiles (Services, Inside the App, Agenda & Uniqueness)

#### #1 — Autodesk AutoCAD 2026
- **Company & Core Agenda:** Autodesk — keep the global **`.dwg` standard** and lock teams into the Autodesk cloud/AEC/manufacturing subscription ecosystem while accelerating drafting with **Autodesk AI**.
- **What It Does & Services Provided:** Full 2D drafting + 3D solid/surface/mesh modeling, cloud storage & collaboration (`Autodesk Docs` / `Forma Data Management Essentials`), **AutoCAD Web & Mobile apps**, and **7 bundled specialized toolsets**:
  1. **Architecture** (intelligent walls, doors, windows, schedules)
  2. **Mechanical** (700,000+ standard parts & symbols)
  3. **Electrical** (schematics, panel layouts, auto wire-numbering & tagging)
  4. **MEP** (HVAC, electrical, plumbing systems)
  5. **Map 3D** (CAD + GIS spatial integration)
  6. **Plant 3D** (P&IDs, 3D piping, orthographics/isometrics)
  7. **Raster Design** (scanned paper drawings → DWG vectors)
- **What's Inside the App:**
  - **Smart Blocks: Detect and Convert** (2025 Tech Preview → 2026 production) — AI scans loose repeated geometry and batch-converts into blocks.
  - **Markup Assist** — reads PDF/handwritten/digital markups from Autodesk Docs and converts notes into text/revisions/geometry.
  - **Activity Insights** — unified lifecycle event log tracking who edited what, XREF updates, and version history from the Start tab.
  - **Dynamic Blocks** — Parameters (Linear, Polar, XY, Rotation, Flip, Alignment) + Actions (Move, Stretch, Scale, Rotate, Flip, Array) + **Visibility States** + **Lookup/Property Tables**.
  - **Parametric Constraints** (geometric + dimensional constraints), **AutoLISP & Visual LISP IDE**, **ObjectARX (C++) / .NET API**, **XREFs**, **Sheet Set Manager (`.dst`)**, **Annotative Scaling**, **CTB/STB plot styles**, **Express Tools**.
- **Uniqueness:** Unmatched 40+ year third-party plugin ecosystem, 7 bundled vertical toolsets, native `.dwg` specification owner, and Autodesk AI document-cleanup pipeline.
- **Pricing & OS:** Subscription-only — **~\$2,300–\$2,375/yr** US (**~₹1,01,700–₹1,11,112/yr ex-GST** in India; AutoCAD LT 2D-only ~₹28,500–₹30,000/yr). Windows & macOS (no Linux).

#### #2 — BricsCAD V26 (Hexagon / Bricsys)
- **Company & Core Agenda:** Hexagon (Bricsys) — deliver **one unified, lightweight, AI-first DWG platform** that scales cleanly from 2D drafting to 3D direct modeling, BIM, and Mechanical **without Autodesk's forced subscriptions or Revit split**.
- **What It Does & Services Provided:** Native `.dwg` 2D drafting (`Lite`), 3D direct modeling + LISP + AI automation (`Pro`), IFC-compliant BIM (`BIM`), parametric 3D assemblies + sheet metal unfolding + BOM (`Mechanical`), plus `Ultimate` bundle and integrations with **Siemens Teamcenter, Autodesk Vault, and Autodesk Construction Cloud**.
- **What's Inside the App:**
  - **Quad Cursor** — context-sensitive floating toolbar right beside the cursor predicting the next command on hover/selection (replaces ribbon hunting).
  - **Blockify** — scans the whole drawing for identical loose 2D/3D geometry sets and consolidates them into reusable blocks (cutting file size up to ~80%).
  - **CopyGuided** — copies geometry **with implicit local guide curves** (e.g., walls/gridlines); on paste, auto-aligns, snaps, and heals/trims destination walls automatically.
  - **Parametricize & Parametric Blockify** — uses true **2D/3D geometric & dimensional constraints** + **Design Tables** (instead of AutoCAD's patented Action/Parameter macros) to build parametric blocks; also converts existing AutoCAD Dynamic Blocks.
  - **BricsCAD Assist (V26)** — contextual in-app AI help/command chat panel.
  - **Linear Feature Detection** for point clouds, upgraded **QDIM**, **"Design first, classify later" BIM** (freeform 3D solid → ML classifies walls/slabs/windows → IFC).
  - **APIs:** LISP, VBA, **BRX (C++)**, **.NET 8** (migrated in V26).
- **Uniqueness:** True perpetual licenses, **Windows + macOS + Linux**, AI automation included from Pro across 2D/3D/BIM/Mech inside a single fast DWG engine.
- **Pricing & OS:** Lite ~\$314–\$345/yr (~\$654 perpetual) · Pro ~\$710–\$780/yr (~\$1,356 perpetual / ~₹90,000) · BIM/Mech ~\$1,100–\$1,166/yr · Ultimate ~\$1,298–\$1,310/yr. Win/Mac/Linux.

#### #3 — ZWCAD 2026 (ZWSOFT)
- **Company & Core Agenda:** ZWSOFT — provide the **fastest, lowest-friction 1:1 AutoCAD clone** with perpetual licensing and blazing large-file (>100 MB) speed.
- **What It Does & Services Provided:** 2D/3D native `.dwg` drafting, AEC/point cloud workflows, IFC filters, batch printing, and third-party vertical add-ons (CADprofi, AutoTURN, etc.).
- **What's Inside the App:**
  - **New Engine Architecture (NEA)** — multi-core processor optimization built for >100 MB drawings without lag.
  - **Flexiblocks** — 1:1 AutoCAD-compatible Dynamic Block editor (Parameters + Actions + Visibility States + Lookup Parameters) **plus** native read/write/edit of AutoCAD Dynamic Blocks.
  - **Smart Match** (find & batch-edit matching entities) & **Smart Plot** (automated multi-sheet printing).
  - **Compiled LISP compatibility** — runs **`.fas` and `.vlx` natively** + dedicated **LISP Debugger**.
  - **Toolbox:** built-in raster-to-vector conversion, point-cloud cropping/section planes.
  - **APIs:** **ZRXSDK** (ObjectARX-compatible C++), **ZRX.NET** (C#/VB.NET), VBA IDE + COM.
- **Uniqueness:** Near-zero retraining from AutoCAD, native `.fas`/`.vlx` support, Flexiblocks matching AutoCAD's parameter+action mental model, perpetual ownership.
- **Pricing & OS:** Perpetual ~\$899–\$1,000+ (~₹43,000–₹48,000 in India) + optional maintenance/network licensing. Windows.

#### #4 — DraftSight 2026 (Dassault Systèmes)
- **Company & Core Agenda:** Dassault Systèmes (makers of SOLIDWORKS) — serve as the **clean, reliable 2D drafting companion & PDM/PLM bridge** for SOLIDWORKS / 3DEXPERIENCE engineering teams.
- **What It Does & Services Provided:** Professional 2D drafting (`Professional`), 3D modeling + constraints + BIM/IFC (`Premium`), and Enterprise/3DEXPERIENCE PLM-connected documentation.
- **What's Inside the App:**
  - **PowerTrim** — eliminates pre-selecting cutting edges: treats *everything* as a boundary; drag the cursor like a pencil across geometry to trim instantly, hold **`Shift`** to extend.
  - **Mouse Gestures** — hold right-click and drag N/S/E/W/diagonal to trigger a customizable radial command wheel.
  - **Image Tracer** — select a region on an inserted JPG/PNG/BMP/PDF, tune sensitivity/color thresholds, and auto-trace pixels into editable vector lines/arcs/polylines.
  - **Floating Windows** — tear drawing tabs out onto multi-monitor setups inside one session for side-by-side compare/edit.
  - **Powertools Tab**, **Sheet Set Manager**, **Batch Print**, **Lisp Explorer** + AutoLISP/Visual LISP + C++/.NET/ActiveX APIs.
- **Uniqueness:** Deep SOLIDWORKS PDM & 3DEXPERIENCE integration, best-in-class ergonomic 2D editing speed (`PowerTrim` + `Mouse Gestures`), clean low-noise UI.
- **Pricing & OS:** Subscription-based — Professional ~\$199–\$299/yr · Premium ~\$599/yr. Windows & macOS.

#### #5 — nanoCAD 2025 (Nanosoft)
- **Company & Core Agenda:** Nanosoft — offer a **budget-friendly, modular DWG engineering platform** where firms pay only for the vertical modules they actually need (moving teams legally off pirated CAD).
- **What It Does & Services Provided:** Native DWG R11–modern 2D core (`Platform`), 3D solid modeling powered by the **C3D kernel** (`Pro`), and modular paid vertical add-ons: **Mechanica** (parametric mechanical library), **Construction** (AEC), **Raster** (hybrid raster-vector snapping, deskew, speckle erase, vectorization, texture mapping), **Topoplan** (DTM, TIN surfaces, contours, earthwork volumes, GIS).
- **What's Inside the App:**
  - **File History + 3D History Panel** — automatic background snapshot recovery for unsaved/purged drawings + editable chronological 3D feature tree.
  - **Quick Properties Mini-Panel** — lightweight floating inline editor on selection.
  - **Built-in Script Editor** — supports **ActiveX automation (JavaScript & VBScript)** alongside **LISP + DCL** dialogs.
  - **APIs:** **NRX** (ObjectARX-style C++), **.NET API**, ActiveX JS/VBS, LISP/DCL.
- **Uniqueness:** Modular pay-per-discipline architecture (especially `Raster` hybrid snap + `Topoplan` civil TIN/contours), JS/VBS scripting out of the box, 3-year subscription-to-perpetual bundle.
- **Pricing & OS:** Platform ~\$289/yr (~\$867 3-yr perpetual) · Pro ~\$459/yr (~\$1,377 3-yr perpetual) · MAX ~\$849/yr. Windows only.

---

### 1.2 Side-by-Side Comparison Matrix

| Dimension | AutoCAD 2026 | BricsCAD V26 | ZWCAD 2026 | DraftSight 2026 | nanoCAD 2025 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Core Agenda** | Industry standard + cloud lock-in + AI cleanup | Unified 2D/3D/BIM/Mech + AI-first | Fastest 1:1 AutoCAD clone + perpetual | Clean 2D companion to SOLIDWORKS/PLM | Budget modular vertical engineering |
| **OS** | Win, macOS | **Win, macOS, Linux** | Windows | Win, macOS | Windows only |
| **License** | Subscription only | **Perpetual + Sub** | **Perpetual + Sub** | Subscription | Sub or 3-yr → Perpetual |
| **Entry Price (approx.)** | ~\$2,300/yr (LT lower) | ~\$314–\$780/yr | ~\$899+ perpetual | ~\$199–\$299/yr | ~\$289/yr |
| **Smart Blocks / Dynamic** | Dynamic Blocks + AI Detect & Convert | **Constraint Parametric Blocks + Blockify** | **Flexiblocks** (1:1 Dynamic) | Dynamic-read + custom blocks | Dynamic + Mechanica library |
| **Signature Unique Tool** | 7 Toolsets + Markup Assist + Activity Insights | **Quad Cursor + CopyGuided + Blockify** | **NEA >100MB + `.fas`/`.vlx` + Smart Plot** | **PowerTrim + Mouse Gestures + Image Tracer** | **Topoplan + Hybrid Raster + File History** |
| **Scripting & API** | AutoLISP/VLISP, ObjectARX, .NET | LISP, VBA, BRX, **.NET 8** | LISP/FAS/VLX, ZRX, .NET, VBA | LISP Explorer, C++, .NET, ActiveX | LISP/DCL, **JS/VBS ActiveX**, NRX, .NET |
| **3D / BIM Engine** | ACIS solids + Revit handoff | Direct modeling + ML BIM (IFC) + Sheet Metal | Basic 3D + IFC filter | Premium 3D + IFC | C3D kernel + Topoplan TIN + IFC |

---

## 2. Real Open-Source CAD Source-Code Analysis (Verified Code Patterns)

Because the 5 commercial tools above are closed-source, we directly downloaded and inspected **12 real source files** across **5 flagship open-source CAD repositories** that implement the exact same subsystems:

| Open-Source Project | Files Inspected Directly | Role Comparable To |
| :--- | :--- | :--- |
| **QCAD** (`qcad/qcad`) | `RTransaction.h` (503L), `RSpatialIndexNavel.h` (356L) | Document DB, R-Tree spatial index, atomic delta undo/redo |
| **LibreCAD** (`LibreCAD/LibreCAD`) | `rs_snapper.h` (380L), `rs_modification.h` (779L), `rs_hatch.h` (346L), `rs_entity.h` (772L) | 2D drafting snaps, modification pipeline, closed-loop hatch engine, `libdxfrw` |
| **FreeCAD** (`FreeCAD/FreeCAD`) | `planegcs/GCS.h` (696L), `App/ElementMap.h` (457L) | 2D geometric constraint solver (PlaneGCS) & Topological Naming |
| **SolveSpace** (`solvespace/solvespace`) | `src/expr.h` (167L), `src/system.cpp` (692L) | Symbolic autodiff AST + Newton-Raphson + SparseQR DOF solver |
| **ezdxf** (`mozman/ezdxf`) | `math/bulge.py` (244L), `tools/pattern.py` (191L) | DXF bulge arcs, `.pat` hatch compiler, `HATCH`/`INSERT`/`ATTRIB` |

### 2.1 QCAD — Atomic Transactions (`RTransaction`) & 3D R-Tree Spatial Index (`RSpatialIndexNavel`)
- **From `src/core/RTransaction.h`:**
  - Every logical user edit (e.g., moving 50 selected entities) is wrapped inside **one `RTransaction`**, storing `affectedObjectIds` and `QMap<RObject::Id, QList<RPropertyChange>> propertyChanges` — **NOT** full-document entity array clones!
  - Typed fast-path flags (`enum Type`): `CurrentLayerChange`, `LayerLockStatusChange`, `LayerVisibilityStatusChange`, `ChangeDocumentSetting`, `Undo`, `Redo` — lets UI views skip expensive geometry rebuilds when only a layer flag toggled.
  - Optimization/safety toggles: `setSpatialIndexDisabled(bool)` for bulk imports, `setBlockRecursionDetectionDisabled(bool)` to prevent cyclic nested blocks, `setKeepChildren(bool)` for block attributes, `updateAffectedBlockReferences()` to auto-refresh all `INSERT` instances when a block definition changes.
  - **Why this matters:** Memory usage scales with **delta size**, not `50 × full document size`, and undo/redo covers layers, dimstyles, blocks, and entities uniformly.
- **From `src/spatialindex/RSpatialIndexNavel.h`:**
  - Wraps libspatialindex **R-Tree** (`SpatialIndex::RTree::Data`) with 3D AABB `SpatialIndex::Region(p1, p2, 3)`.
  - Packs `(entityId, subIndex)` into a single 64-bit spatial index key via `RSpatialIndex::getSIId(ids[index], pos)` — allows multi-box indexing for polylines/hatches/blocks so a long diagonal line doesn't cause giant false-positive bounding boxes!
  - Implements **bulk streaming insertion** via `RSiDataStream : SpatialIndex::IDataStream` (O(N log N) STR-packed load on file open).
  - **Why this matters:** Hit-testing, OSNAP, marquee Window/Crossing select, and viewport culling drop from **O(N)** to **O(log N + K)** — essential to handle ZWCAD-scale large drawings smoothly.

### 2.2 LibreCAD — Multi-Mode Snapper (`RS_Snapper`), Safe Offset Pipeline (`RS_Modification`) & Moment-Aware Hatch (`RS_Hatch`)
- **From `librecad/src/lib/actions/rs_snapper.h`:**
  - `RS_SnapMode::SnapModes` bitmask: `SnapIntersection`, `SnapOnEntity` (nearest), `SnapCenter`, `SnapDistance` (distance from endpoint), `SnapMiddle` (supports **equidistant N middle points** via `m_middlePoints`), `SnapEndpoint`, `SnapGrid`, `SnapFree`, `RestrictHorizontal`, `RestrictVertical`, `RestrictOrthogonal`, `SnapAngle`, `SnapVisual`, `SnapVisualSurvive`!
  - Tracks `ImpData` with **both** `entity` and `entityOther` (for intersection snaps) and separates `snapCoord` vs `snapSpot` vs `restrictedSnapType`.
  - Uses GUI-pixel tolerance `m_catchEntityGuiRange = 32` converted to world units dynamically via viewport scale (`getSnapRange()`).
- **From `librecad/src/lib/modification/rs_modification.h`:**
  - Explicit **offset policy enums**: `LC_OffsetMode { Curve, Area }`, `LC_OffsetJoin { Miter, Round }`, `LC_CurveFillRule::NonZero`, `kOffsetVanishBand = 1.25e-6`, `kMaximumOffsetCopies = 100`.
  - Explicit **failure diagnostics enum** (`LC_OffsetFailureDetail`): `ZeroLength`, `Unbounded`, `EllipticSegments`, `SourceRetraces`, `InvalidDistance`, `AmbiguousSide`, `RequiresClosedOutline`.
  - **Preview vs Commit budget split** (`LC_OffsetBatchLimits::preview()` uses **1/8th** of full sample/intersection effort on mouse-move so preview stays 60fps while commit computes full precision!).
  - Supports `sideFallback` when the click lands directly on the entity (two-click distance + side disambiguation).
- **From `librecad/src/lib/engine/document/entities/rs_hatch.h`:**
  - Explicit error states: `HATCH_OK`, `HATCH_INVALID_CONTOUR`, `HATCH_PATTERN_NOT_FOUND`, `HATCH_TOO_SMALL`, `HATCH_TOO_DENSE` (prevents hanging the renderer on scale `0.0001`!).
  - `validate()` organizes boundary loops into a **root + nested children hierarchy** (`countAllLoops()`), detects **duplicate loops** (which otherwise cancel in odd-even fill!), caches per-hatch `ε` tolerance (`getTolerance()`).
  - Computes **0th, 1st, and 2nd area moments** directly on the hatch loops: `getTotalArea()`, `getCentroid()`, and `getMomentOfInertia()` (`ixx`, `iyy`, `ixy`).

### 2.3 FreeCAD — PlaneGCS Constraint Solver & Topological Naming (`ElementMap`)
- **From `src/Mod/Sketcher/App/planegcs/GCS.h`:**
  - Holds `plist` (unknowns), `pdrivenlist` (reference/driven dims), `clist` (constraints), bipartite adjacency maps `c2p` and `p2c`, and partitions into **independent `SubSystem` clusters** (so editing one corner doesn't re-solve the entire floor plan!).
  - Three nonlinear solvers: **`BFGS`**, **`LevenbergMarquardt`**, **`DogLeg`** (with `FullPivLU`, `LeastNormFullPivLU`, `LeastNormLdlt`).
  - **QR rank DOF diagnosis**: switches between `EigenDenseQR` and `EigenSparseQR` (`autoQRThreshold`) to compute exact `dofs`, `conflictingTags`, `redundantTags`, and `partiallyRedundantTags`!
  - **Drag priority trick (`SpecialTag::DefaultTemporaryConstraint = -1`)**: mouse-drag attaches a low-priority temporary constraint so dragging a circle's edge resizes radius before dragging its center!
- **From `src/App/ElementMap.h`:**
  - Bidirectional mapping: `indexedNames` (e.g., `Face1`, `Edge3`) ↔ `mappedNames` (history-encoded provenance names via `encodeElementName(element_type, name, ss, sids, masterTag, postfix, tag)` + `StringHasher`).
  - Supports `traceElement()` callbacks walking backward through feature history to match renamed sub-elements after upstream parametric edits.
  - **Caliper connection:** `perf/dag.py` already implements a lightweight version of this (`TopoId(op_id, role, parents)` + `MissingTopoError`)! Upgrading it with hash-interned `StringHasher`-style IDs and history tracing bridges Caliper directly toward FreeCAD-grade resilience.

### 2.4 SolveSpace — Symbolic Autodiff AST (`Expr`) + Sparse Least-Squares Newton Solver
- **From `src/expr.h`:**
  - Ultra-compact symbolic AST (`PARAM`, `PARAM_PTR`, `CONSTANT`, `PLUS`, `MINUS`, `TIMES`, `DIV`, `NEGATE`, `SQRT`, `SQUARE`, `SIN`, `COS`, `ASIN`, `ACOS`).
  - Exact analytical derivatives via **`PartialWrt(hParam p)`** + `FoldConstants()` — zero finite-difference noise!
  - Includes `ExprVector` (3D) and `ExprQuaternion` (unit quaternion rotation constraints).
  - Pre-binds handles to raw pointers (`DeepCopyWithParamsAsPointers`) for zero-overhead tight Newton iterations.
- **From `src/system.cpp`:**
  - **Step 1 — Algebraic elimination (`SolveBySubstitution()`):** any `a - b = 0` constraint merges parameters via union-find *before* building the matrix, preserving `IsDragged(p)` so dragged points aren't eliminated!
  - **Step 2 — Weighted Minimum-Norm Least-Squares:** for underconstrained systems (`m <= n`), weights dragged params by `scale[c] = 1 / 20.0` (so dragging moves smoothly instead of jumping the whole sketch!).
  - **Step 3 — Numerical Conditioning Trick (CRITICAL!):** *Never* form `A * A^T` directly (squares the condition number, breaking mixed mm/degree/area sketches!). Instead, factor **`A^T`** via `SparseQR` (`A^T * P = Q * R`) and run two triangular solves `z = P * R^-1 * R'^-1 * P^T * B` — keeps pivots scaling like `A`, not `A^2`!
  - **Step 4 — Real DOF Calculation:** `dof = mat.n - solver.rank()` from SparseQR rank, catching redundant constraints automatically.

### 2.5 ezdxf — Exact DXF Bulge Arc Math & `.pat` Hatch Pattern Compiler
- **From `src/ezdxf/math/bulge.py` (exact formulas for `LWPOLYLINE` group code `42`):**
  - `bulge = tan(sweep / 4)` (`sweep` normalized to `[0, 2π)`; positive = CCW, negative = CW; `bulge = 0` = straight; `|bulge| < 1e-6` treated as straight).
  - Signed radius: `R = chord * (1 + b²) / (4 * b)`.
  - Arc center angle from `p1 -> p2`: `α = atan2(p2-p1) + (π/2 - 2 * atan(b))`; `center = p1 + R * (cos α, sin α)`.
  - 3-point arc to bulge: `a = (π - angle(pm, p1) + angle(pm, p2)) / 2`; `bulge = tan(a)`.
  - Radius + chord to bulge: `x = |chord| / (2|R|)` → `bulge = x / (1 + sqrt(1 - x²))`.
- **From `src/ezdxf/tools/pattern.py`:**
  - Standard AutoCAD/BricsCAD `.pat` grammar: `*NAME,Description` followed by `angle, origin_x, origin_y, offset_x, offset_y, dash1, dash2, ...`
  - **Crucial detail:** rotate `(offset_x, offset_y)` by `angle` during compilation (`Vec2(line[3], line[4]).rotate_deg(angle)`), and support `$MEASUREMENT` scaling (`1.0` for ISO metric vs `1/25.4` for Imperial!).
  - Plus `PatternAnalyser` to detect pattern orientation angles rounded to `15°` buckets and solid vs dashed lines.

---

## 3. Exact Gap Analysis: Caliper / Cad-Lab 2026 vs Top 5 + Open-Source CAD

### 3.1 What Caliper / Cad-Lab 2026 Already Does Better Than Traditional CAD
*(Protect and amplify these — none of the 5 commercial tools ship this exact local multi-agent stack!)*
- **Local Multi-Agent Grammar + Constrained Decoding** (`grammar/`, `agents/`, `llm/`) — 1,021 tokens vs 4,193 free-form; zero execution of untrusted AI Python code.
- **Deterministic 11-Check OpenCascade Verifier + Exact-First Repair Loop** (`checks/`, `search/`) — pose/seat/bridge/sweep repairs solved 11/12 runs vs 6/12 without loop.
- **Salsa-Style Incremental DAG + Semantic Provenance `TopoId`** (`perf/dag.py`) — red-green memoization + backdating + explicit `MissingTopoError`.
- **Chirality-Locked Solver + MUC Conflict Core + Parametric Fuzzer** (`verify/constraints.py`) — prevents silent mirror-branch flips!
- **Built-in Local MCP Server** (`cad_mcp/server.py`) — 14 tools with `dry_run` & verified undo, plus **Rust (`cad_fast_rs`) + C++ (`cad_sidecar_cpp`) native sidecars**, **Content-Addressed Collab** (`collab/`), **Canonical Interop Loss Ledger** (`interop/`), and **Offline Electron Desktop + Web Studio** (`ui/src/autocad/`, `ui/src/stitch/`).

### 3.2 Verified Missing / Partial Features in `ui/src/autocad/` (With Exact Code Locations)

| Area | Current Caliper State (Verified in Code) | Gap vs Top 5 / OSS CAD | Reference Source Pattern |
| :--- | :--- | :--- | :--- |
| **Spatial Index** | `geometry.ts` `findSnap()` & `hitTestEntity()` scan `entities[]` linearly (**O(N)**) | Slow on >5k–50k entities; no R-Tree | QCAD `RSpatialIndexNavel` (multi-box `(id, subIdx)` R-Tree) |
| **Undo / Redo** | `AutoCadWorkbench.tsx:236` stores full `d.entities` array clones capped at 50; ignores layer/dimstyle changes | High RAM, no grouped transactions, incomplete undo | QCAD `RTransaction` (property-diff deltas + typed flags) |
| **OSNAP Engine** | `geometry.ts` only snaps `endpoint`, `midpoint`, `center`, `quadrant`, `grid` (`'intersection'` type unused!) | Missing `intersection`, `perpendicular`, `tangent`, `nearest`, `extension`, visual snap | LibreCAD `RS_SnapMode` bitmask + `entityOther` |
| **Trim / Extend / PowerTrim** | `trimLineAtIntersections` & `extendLineToNearest` only handle `line` vs `line`/`rect` | No arc/circle/polyline trim; no click-drag **PowerTrim** (+ Shift=extend) | DraftSight PowerTrim + LibreCAD `RS_Modification` |
| **Fillet / Chamfer** | `AutoCadWorkbench.tsx:696-711` only fillets/chamfers `rect` | No 2-entity Fillet/Chamfer between arbitrary lines/arcs/polylines with user radius/dist | LibreCAD `RS_Modification` |
| **Array** | `AutoCadWorkbench.tsx:681-687` hardcoded `2×2` offset `(4,0),(8,0),(0,4)` | No Rectangular (`rows×cols`), Polar (center, count, fill angle, rotate), or Path array | AutoCAD / BricsCAD / ZWCAD ARRAY |
| **Hatch Boundary & Patterns** | `AutoCadWorkbench.tsx:665-670` only fills `e.type === 'rect'`; hardcoded 9 SVG `<pattern>`s | No closed-loop pick-point detection, no island odd-even fill, no `.pat` file parser, no area/centroid/MOI, no density guard | LibreCAD `RS_Hatch` + ezdxf `tools/pattern.py` |
| **DXF / DWG Fidelity** | `dxfIO.ts` exports `AC1015` **without** `bulge`, drops `HATCH`/`ELLIPSE`/`SPLINE`/`LEADER`/`TABLE`/`LAYOUT`, exports `BLOCK` as `[Name]` TEXT & `DIMENSION` as plain LINE+TEXT; importer skips `ARC`, `bulge`, `BLOCK`, `HATCH`, `ELLIPSE` | Poor round-trip with AutoCAD/BricsCAD/ZWCAD; no native `.dwg` reader | ezdxf `bulge.py` + `INSERT`/`ATTRIB` + `libdxfrw` / `LibreDWG` |
| **Parametric 2D Sketch Constraints** | `AutoCadWorkbench.tsx:1322` `Parametric` tab only toggles Ortho/OSNAP/Polar/Grid | Zero geometric/dimensional constraints wired into 2D canvas | SolveSpace `expr.h` + `system.cpp` & FreeCAD `PlaneGCS` + Caliper `verify/constraints.py` |
| **AI Smart Tools** | Only `AI 3BHK 36x24` generator | No **Blockify** (auto-detect repeated geometry → block), no **CopyGuided**, no **Markup Assist** (PDF/sketch → CAD entities) | BricsCAD V26 + AutoCAD 2026 |
| **UX Speed Tools** | Static ribbon + right-click ends chain | No **Quad Cursor** (hover predictive toolbar), no **Mouse Gestures** radial wheel, no **Quick Properties** floating mini-panel | BricsCAD Quad + DraftSight Gestures + nanoCAD Quick Props |
| **Dynamic / Parametric Blocks** | `blocks.ts` has 19 static shape blocks (no attributes, grips, or visibility states) | No `ATTRIB` metadata tags, no Visibility States, no Lookup/Design Tables, no Stretch/Flip grips | AutoCAD Dynamic / ZWCAD Flexiblocks / BricsCAD Parametric Blocks |
| **Plotting, Sheets & Scale** | Single `Plot - Model` modal with `monochrome.ctb` / `acad.ctb` string only (hardcoded colors) | No real **CTB/STB plot-style pen table** (color→lineweight/screening), no **Paper Space `MVIEW` viewports** with locked scale (`1:100`, `1:50`), no **Annotative Scale**, no **Sheet Set Manager** batch PDF publish | AutoCAD Plotting Pipeline |
| **XREFs & Raster** | `xrefs: XRefItem[]` exists in `types.ts` only — no real file attach/reload/fade loader | No external DXF XREF underlay/sync, no raster image underlay + **Image Tracer** vectorization | AutoCAD XREF + DraftSight Image Tracer + nanoCAD Raster |
| **Scripting / Extensibility** | Command-line aliases only | No **JS/LISP-lite macro console** or plugin API (`cad.addLine`, `cad.query`, `cad.transaction`) | nanoCAD JS/VBS + QCAD ECMAScript + AutoLISP |
| **File History / Activity Insights** | `localPersistence.ts` overwrites single `autosave.json` blob (strips undo stack) | No **timestamped revision timeline**, Activity Insights log, or visual DWG/DXF diff overlay on canvas | nanoCAD File History + AutoCAD Activity Insights + `collab/` |
| **3D Engine** | `CadViewport3D.tsx` renders simple Three.js box/cylinder extrusions | No true B-Rep Boolean/push-pull/chamfer/fillet in desktop CAD tab (though `checks/` + `cad_sidecar_cpp` exist!) | BricsCAD Direct Modeling + FreeCAD OCCT |

---

## 4. Concrete Implementation Blueprints (How to Build Each Into Caliper / Cad-Lab 2026)

### Blueprint 1 — R-Tree Spatial Index (`ui/src/autocad/spatialIndex.ts`)
- **Inspired by:** QCAD `RSpatialIndexNavel.h`
- **Design:** Lightweight STR-packed / dynamic 2D R-Tree (or `rbush` zero-dep port ~180 LOC) storing `{ minX, minY, maxX, maxY, entityId, segIndex }`.
- **Multi-box rule:** Index `polyline`, `spline`, and long diagonal `line` segments individually (`segIndex`) so huge bounding boxes don't pollute queries.
- **Integration points:**
  - Replace linear loops in `findSnap()`, `hitTestEntity()`, marquee Window/Crossing select, and SVG viewport culling inside `AutoCadWorkbench.tsx`.
  - Maintain incrementally on transaction commit; bulk-load on file open / template switch.

### Blueprint 2 — Delta Transaction Undo/Redo (`ui/src/autocad/transactions.ts`)
- **Inspired by:** QCAD `RTransaction.h`
- **Design:** Replace `historyPast: CadEntity[][]` with:
  ```ts
  interface EntityDelta { id: string; before: CadEntity | null; after: CadEntity | null }
  interface CadTransaction {
    id: number
    kind: 'geometry' | 'layer' | 'dimstyle' | 'block' | 'setting'
    label: string
    deltas: EntityDelta[]
    layerDiffs?: { id: string; before: CadLayer | null; after: CadLayer | null }[]
    timestamp: string
  }
  ```
- **Bonus:** Reuse `CadTransaction[]` directly to power **Activity Insights** (Blueprint 12) and raise undo depth from 50 → 500+ with tiny RAM footprint! Also emit `cad_undo_last`-style exact entity deltas in the Command Window.

### Blueprint 3 — Full 10-Mode OSNAP Engine (`ui/src/autocad/snapEngine.ts`)
- **Inspired by:** LibreCAD `rs_snapper.h`
- **Design:** Bitmask `SnapModeFlags` (`ENDPOINT | MIDPOINT | CENTER | QUADRANT | INTERSECTION | PERPENDICULAR | TANGENT | NEAREST | EXTENSION | GRID`) + pixel-scaled tolerance via `spatialIndex.search(cursorBox)`.
- **Exact math to add:**
  - `INTERSECTION`: pairwise intersect top K candidate segments/arcs/circles from R-Tree (`line-line`, `line-circle` quadratic discriminant, `circle-circle` radical axis). Record `{ entity, entityOther }` like LibreCAD `ImpData`.
  - `PERPENDICULAR`: project `lastDraftPoint` onto target segment/circle (`t = clamp/unclamped`).
  - `TANGENT`: solve circle tangent points from external point `p` (`d > r`, `α = acos(r / d)`).
  - `NEAREST`: closest point projection on entity boundary.
  - `EXTENSION` / Visual tracking: draw dashed guide ray from hovered endpoints/angles.
  - Equidistant N-midpoint support (`middlePoints` setting, default `1`).

### Blueprint 4 — PowerTrim + True Geometry Modify (`ui/src/autocad/modifyTools.ts`)
- **Inspired by:** DraftSight `PowerTrim` + LibreCAD `rs_modification.h`
- **PowerTrim (`PTRIM` / drag mode in `trim`):**
  - Track pointer sweep path segments `prevMouse -> currMouse`.
  - Query R-Tree along the sweep bbox; any entity crossed by the drag segment gets trimmed to its two nearest intersections with **all visible unlocked entities** (no cutting-edge pre-selection!). Holding **`Shift`** flips to **Extend**!
- **Real 2-Entity `FILLET` & `CHAMFER`:**
  - Pick entity 1, pick entity 2 → intersect extended lines → trim/extend to intersection → compute tangent arc center/angles for `FILLET R` (or cut distances `d1, d2` for `CHAMFER`), emitting a single `CadTransaction`.
- **Real `OFFSET` with LibreCAD Safeguards:**
  - Support `polyline` (miter/round joins, check self-retraction), `arc`, `circle`, `line`, `rect`.
  - Two-click side disambiguation (`sideFallback`) when cursor lands on entity.
  - Guard with `kOffsetVanishBand = 1e-6` and explicit reason messages (`ZeroLength`, `Vanished`, `AmbiguousSide`).
- **Real `ARRAY`:** Add modal/command flags for `Rectangular (rows, cols, dx, dy)`, `Polar (cx, cy, count, fillAngle, rotateItems)`, and `Path (curveEntity, count/spacing)`.

### Blueprint 5 — Full DXF R2000 Round-Trip + Bulge + `.pat` Engine (`ui/src/autocad/dxfIO.ts` + `patParser.ts`)
- **Inspired by:** `mozman/ezdxf` (`math/bulge.py`, `tools/pattern.py`) + LibreCAD `libdxfrw`
- **Add to `dxfIO.ts`:**
  - Export **and** import **`bulge` (group code `42`)** on `LWPOLYLINE` using the exact `ezdxf` formulas (`bulge = tan(sweep / 4)`, `R = chord * (1 + b²) / (4b)`).
  - Emit real **`BLOCKS` / `BLOCK` / `ENDBLK`** section + **`INSERT`** entities (with `41/42/43` scale, `50` rotation, and **`ATTRIB`/`SEQEND`** metadata tags!) instead of `[Door]` text.
  - Emit real **`HATCH`** entities (polyline boundary loop, solid flag `70`, pattern name `2`, scale `41`, angle `52`, pattern lines `53/43/44/45/46/49`) + **`.pat` compiler** (`patParser.ts`) rotating `(offset_x, offset_y)` by `angle` and supporting `$MEASUREMENT` ISO vs Imperial (`1/25.4`).
  - Emit real **`ELLIPSE`**, **`SPLINE`**, **`ARC` import**, **`MTEXT`**, and basic **`DIMENSION`** anonymous block (`*D#`) geometry so AutoCAD/BricsCAD/ZWCAD show native dimension objects.
  - *(Future native desktop option)*: Bundle `LibreDWG` (`dwg2dxf` CLI) inside `desktop/native/` as an optional converter sidecar for **read-only `.dwg` open** (respecting GPL/license review before shipping in closed builds!).

### Blueprint 6 — Pick-Point Closed-Loop Hatch Engine (`ui/src/autocad/hatchEngine.ts`)
- **Inspired by:** LibreCAD `RS_Hatch`
- **Algorithm:**
  1. Given pick point `P`, query R-Tree for nearby line/arc/polyline/rect segments, split all segments at mutual intersections (planar arrangement).
  2. Walk the half-edge graph turning **minimum interior angle** (leftmost/rightmost wall-following) to trace the tightest enclosing outer polygon loop around `P`.
  3. Find contained **island loops** via point-in-polygon + bounding-box nesting tree; **deduplicate identical loops** (LibreCAD lesson: duplicates cancel in odd-even fill!).
  4. Guard with `MAX_HATCH_PIECES` (`HATCH_TOO_DENSE` protection) so tiny scale values never freeze the UI.
  5. Cache and expose **Area, Centroid, and Moment of Inertia (`Ixx, Iyy, Ixy`)** in the `Properties` panel & `AREA` command!

### Blueprint 7 — Native 2D Parametric Constraint Solver (`ui/src/autocad/constraintSolver.ts` + Python bridge)
- **Inspired by:** SolveSpace `expr.h` + `system.cpp` & FreeCAD `PlaneGCS` — **connected to Caliper's existing `verify/constraints.py`**!
- **Supported Constraints:** `Coincident`, `Horizontal`, `Vertical`, `Parallel`, `Perpendicular`, `Tangent`, `Concentric`, `EqualLength`, `Fix`, `Distance`, `Angle`, `Radius`.
- **Architecture:**
  - **Fast client-side TypeScript solver** (for live 60fps dragging):
    1. Union-find substitution for `Coincident` / `a == b` (like SolveSpace `SolveBySubstitution`, keeping dragged params).
    2. Partition into connected components (like PlaneGCS `SubSystem`).
    3. Analytical Jacobian (tiny expression/derivative callbacks, zero finite-difference jitter) + **damped least-squares / Levenberg-Marquardt** with dragged-point weight `1/20`.
    4. Numeric rank check (`DOF = unknowns - rank`) colored live in canvas (**green = fully constrained**, **blue = underconstrained**, **red = overconstrained/conflicting**).
  - **Backend escalation:** For conflicting sketches, POST constraints to Caliper's existing `verify/constraints.py` `find_muc_linear()` to display the exact **Minimal Unsatisfiable Core (MUC)** conflict subset and chirality-lock warning — a feature *none* of the top 5 commercial 2D tools expose as clearly!

### Blueprint 8 — AI Smart Drafting Tools (`Blockify`, `CopyGuided`, `Markup Assist`)
- **Inspired by:** BricsCAD V26 (`Blockify`, `CopyGuided`) + AutoCAD 2026 (`Smart Blocks`, `Markup Assist`)
- **`BLOCKIFY` (`ui/src/autocad/blockify.ts`):**
  1. Group connected entity clusters (or user-selected cluster).
  2. Compute **translation/rotation-invariant canonical signature**: sort relative edge lengths, interior angles, radii, and layer/type counts rounded to tolerance `ε` (e.g. `1e-2`).
  3. Match against all loose clusters in the drawing using hash buckets → compute rigid transform `(tx, ty, θ)` via centroid + first principal edge → replace duplicates with single `BlockDef` + `block` instances inside one `CadTransaction`!
  4. Report entity reduction & % slimming (`e.g., 148 entities → 1 block + 12 inserts`).
- **`COPYGUIDED`:** When copying a selection near walls/lines, extract nearby parallel/collinear reference edges ("guide curves"). While moving cursor, match guide curves via R-Tree, auto-rotate/snap to destination wall, and auto-break/trim the wall segment under doors/windows!
- **`MARKUP ASSIST`:** Leverage Caliper's already-configured **6 AI providers** (`ui/src/ai/aiProviders.ts`) or local Qwen vision model to read an uploaded PDF/PNG sketch markup, propose structured JSON patches (text callouts, revclouds, wall edits) displayed as reviewable diff overlays — user clicks **Accept** to commit via one `CadTransaction`.

### Blueprint 9 — Ergonomic Speed UI (`Quad Cursor`, `Mouse Gestures`, `Quick Properties`)
- **Inspired by:** BricsCAD `Quad Cursor` + DraftSight `Mouse Gestures` + nanoCAD `Quick Properties`
- **`QuadCursor.tsx`:** On hover pause (`250ms`) over an entity, pop a compact 1-row icon strip beside the cursor showing the top 6 context-relevant commands (e.g., hover `line` → `Extend, Trim, Offset, Fillet, MatchProp, Dim`; hover `rect` → `Hatch, Offset, Fillet, Array, Explode, Delete`; hover `block` → `Rotate, Mirror, Copy, Replace, Edit, Delete`).
- **`MouseGestures.tsx`:** Right-button drag > `24px` (configurable, preserves plain right-click = end chain!) opens an 8-sector SVG radial wheel (`Line, Polyline, Rect, Circle, Trim, Move, Copy, Undo`).
- **`QuickProperties` popover:** Compact floating card beside selection with Layer, Color, Length/Area, Thickness (3D height), and dynamic block params.

### Blueprint 10 — Dynamic / Parametric Blocks (`blocks.ts` + `BlockEditorDialog.tsx`)
- **Inspired by:** BricsCAD Parametric Blocks + AutoCAD Dynamic Blocks / ZWCAD Flexiblocks
- **Extend `BlockDef` schema:**
  - `params`: named dimensions/enums (e.g., `doorWidth: 0.75..1.2`, `swingSide: 'left'|'right'`, `visibilityState: 'Single'|'Double'|'Sliding'`).
  - `attribs`: `ATTRIB` tag definitions (e.g., `DOOR_ID`, `ROOM_NAME`, `AREA`) editable inline & exportable to DXF `ATTRIB` + BOM CSV schedule!
  - `designTable`: lookup matrix (e.g., `D1 -> 900×2100`, `D2 -> 750×2100`).
  - On-canvas blue grips for stretch/flip/rotate directly updating instance params!

### Blueprint 11 — Paper Space Viewports, CTB/STB Plot Styles, Annotative Scale & Sheet Set Publisher
- **Inspired by:** AutoCAD Plotting Pipeline + ZWCAD Smart Plot
- **`PlotStyleTable` (`ctb.ts`):** Real editable `monochrome.ctb` / `acad.ctb` / `arch-bold.ctb` mapping ACI color → `{ plotColor, lineweightMm, screeningPct, linetype }` applied identically in Canvas preview, `exportDocToSvg()`, and PDF plot output!
- **Real `Layout1`/`Layout2` Viewports (`MVIEW`):** Each layout stores a sheet border + title block (auto-filled from Project/Sheet Set custom fields) + **multiple rectangular viewports** `{ bboxOnPaper, modelCenter, scale: '1:50'|'1:100'|'1:20', locked, frozenLayerIds }`.
- **Annotative Scale:** Entities marked `annotative: true` auto-scale text/dim/arrow heights by `1 / viewportScale` so text prints at exact `2.5 mm` on paper across both `1:100` plans and `1:20` details.
- **Batch Publish:** One-click multi-sheet PDF export (all layouts in Sheet Set).

### Blueprint 12 — XREFs, Raster Underlay + Image Tracer, Macro Scripting & Activity Insights
- **Live XREF Manager:** Wire `doc.xrefs` in `types.ts` to Electron/browser file loading (DXF/JSON), render faded/locked underlay (`opacity: 0.45`), detect disk change timestamp for one-click Reload.
- **Raster Underlay + Image Tracer (`imageTracer.ts`):** Place calibrated PNG/JPG/PDF underlay (2-point scale align). Optional vectorization pipeline: grayscale → threshold/adaptive binarize → Zhang-Suen skeleton thinning → contour chain + RDP simplify + orthogonal/line/circle fitting → commit vector entities on dedicated `TRACED` layer.
- **Sandboxed Scripting Console (`cadScript.ts`):** Expose `cad.line()`, `cad.rect()`, `cad.circle()`, `cad.query(filter)`, `cad.transform()`, `cad.hatch()`, `cad.tx(label, fn)` via a safe sandboxed JS macro runner (plus optional simple LISP-subset parser for classic `(command "LINE" ...)`, `(setq ...)` routines!). Zero `eval` on untrusted network scripts without user confirmation.
- **Activity Insights / File History (`localPersistence.ts` + `collab/`):** Save rolling timestamped snapshot ring buffer (last 30 snapshots) on Electron disk, display searchable timeline (`who/when/action/entity delta`), and bridge directly to Caliper's existing `collab/store.py` + `cad_studio/tools.py` `diff_dxf_files()` for visual **green=added / red=removed / amber=moved** Compare overlay!

---

## 5. Prioritized Execution Roadmap for Caliper / Cad-Lab 2026

| Phase | Target Modules | Effort (est.) | User-Visible Impact | Done Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **P0 — Core Drafting Precision** | `spatialIndex.ts`, `transactions.ts`, `snapEngine.ts` (10 modes), `modifyTools.ts` (`PowerTrim`, 2-entity `Fillet`/`Chamfer`, `Rect`/`Polar Array`) | Medium | Instant AutoCAD-class feel; handles 20k+ entities smoothly; multi-hundred undo depth | Zero linear snap scans; `PowerTrim` + `Shift`=Extend works across lines/arcs/rects; unit tests pass |
| **P1 — Interop & Real Geometry** | `dxfIO.ts` (`bulge`, `BLOCK`/`INSERT`/`ATTRIB`, `HATCH`, `ELLIPSE`, `DIMENSION`), `patParser.ts`, `hatchEngine.ts` (loop + islands + area/MOI) | Medium–High | True round-trip with AutoCAD/BricsCAD/ZWCAD; click inside *any* closed room to hatch & get exact area/centroid | Round-trip test in `ezdxf` passes with zero lost hatches/blocks/bulges |
| **P2 — Differentiators (BricsCAD + DraftSight UX & AI)** | `QuadCursor.tsx`, `MouseGestures.tsx`, `blockify.ts`, `CopyGuided`, `QuickProperties`, `ctb.ts` + Paper Space `MVIEW` + `Annotative Scale` | Medium–High | Matches/beats BricsCAD AI drafting + DraftSight speed + pro architectural printing | `BLOCKIFY` collapses duplicate loose rooms/fixtures; multi-scale `1:100` + `1:20` Layout PDF exports cleanly |
| **P3 — Parametric, Scripting & Verticals** | `constraintSolver.ts` (+ `verify/constraints.py` MUC bridge), Dynamic/Parametric Blocks + `ATTRIB` BOM, XREF live loader, `imageTracer.ts`, JS/LISP-lite console, Activity Insights + visual DXF diff, Desktop OCCT B-Rep link (`cad_sidecar_cpp`) | High | Full pro CAD workstation combining AI parametric checks + 2D/3D drafting | Parametric sketch shows live DOF + MUC conflict highlight; visual diff renders added/removed/moved entities |

---

## 6. Key Verified Sources & Reference Repositories

- **Commercial Specs (2025–2026):** Autodesk AutoCAD 2026 & 7 Toolsets (`autodesk.com`), BricsCAD V26 (`bricsys.com` / Hexagon), ZWCAD 2026 (`zwsoft.com`), DraftSight 2026 (`draftsight.com` / Dassault Systèmes), nanoCAD 2025 (`nanocad.com`).
- **Inspected Open-Source Files (fetched & read directly):**
  - `qcad/qcad`: `src/core/RTransaction.h`, `src/spatialindex/RSpatialIndexNavel.h`
  - `LibreCAD/LibreCAD`: `librecad/src/lib/actions/rs_snapper.h`, `librecad/src/lib/modification/rs_modification.h`, `librecad/src/lib/engine/document/entities/rs_hatch.h`, `librecad/src/lib/engine/document/entities/rs_entity.h`
  - `FreeCAD/FreeCAD`: `src/Mod/Sketcher/App/planegcs/GCS.h`, `src/App/ElementMap.h`
  - `solvespace/solvespace`: `src/expr.h`, `src/system.cpp`
  - `mozman/ezdxf`: `src/ezdxf/math/bulge.py`, `src/ezdxf/tools/pattern.py`
  - *(Additional reference for future `.dwg` conversion: `LibreCAD/libdxfrw`, `LibreDWG/libredwg`; AI binary RE context: `morluto/rea`.)*


---
---

# Part 3 — P0 Implementation & Live Verification Log (2026-12-29)

**Status:** **P0 Complete & Verified** — `tsc --noEmit` (`PASS`), `vite build` (`PASS`), **23/23 unit & stress tests (`PASS`)**, and **Live Browser Verification (`PASS`, 0 uncaught console errors)**.

## What Was Built
1. **2D R-Tree Spatial Index** (`ui/src/autocad/spatialIndex.ts`)
   - Multi-box `(entityId, segIndex)` STR bulk-load (`O(N log N)`) + dynamic quadratic-split insert/remove.
   - Splits long diagonal lines into 4 tight sub-boxes and indexes polylines/splines/polygons per segment.
   - Verified: 200 random queries against indexed sub-boxes (0 false negatives) + **20,000-entity bulk load & tight radius query** in `<160 ms`.
2. **Atomic Delta Transactions** (`ui/src/autocad/transactions.ts`)
   - Replaces full-array 50-snapshot undo clones with compact `EntityDelta`, `LayerDelta`, and `DimStyleDelta` diffs (`MAX_TX_DEPTH = 500`).
   - Covers geometry, layers, dimStyles, grip drags (coalesced into 1 atomic undo step), and PowerTrim drag strokes (1 atomic undo step).
   - Powers the new **`Hist` Delta History popover** + R-Tree footer (`DIAG` command).
3. **10-Mode R-Tree OSNAP Engine** (`ui/src/autocad/snapEngine.ts`)
   - Modes: `Endpoint`, `Midpoint` (configurable equidistant N-divisions `1–4`), `Center`, `Quadrant`, `Intersection` (line–line, line–circle/arc, circle–circle; wins exact ties vs midpoint), `Perpendicular`, `Tangent`, `Nearest`, `Extension`, `Grid`.
   - Emits dashed **AutoTrack guide lines** (`⊥`, `TAN`, `EXT`) + distinct geometric SVG snap markers + clickable **`OS▾` settings popover**.
4. **Precision Modify Tools** (`ui/src/autocad/modifyTools.ts`)
   - **PowerTrim** drag-sweep across unlocked geometry (`Shift` = **PowerExtend**) with live dashed red/green sweep trail.
   - Single-click **Trim** for `line`, `circle` (opens into arc), `arc`, and `rect`/`polyline` edges.
   - True **2-entity Fillet** (`R=0` sharp corner & `R>0` tangent arc + minor-sweep trim/extend) and **2-entity Chamfer** (`D1`, `D2`).
   - Safeguarded **Offset** (`ZeroLength`, `InvalidDistance`, `Vanished`, `AmbiguousSide`, `miter`/`round` joins).
   - **Rect / Polar Array** (`rows×cols×ΔX×ΔY` or `center×count×fill°×rotate`, capped at 200 clones) + **bottom-docked floating Modify bar** (`P0Overlays.tsx`).
5. **Bugs Found & Fixed During Testing**
   - `snapEngine.ts`: `intersection` lost exact-coordinate tie to `midpoint` → added priority rank tie-breaker (`endpoint`/`intersection` > `center`/`quadrant` > `midpoint`).
   - `AutoCadWorkbench.tsx`: SVG `arc` hardcoded `large-arc-flag=0` → fixed with `normalizeAngle(ea - sa) > Math.PI ? 1 : 0` so trimmed circles >180° never invert.
   - `AutoCadWorkbench.tsx` + `P0Overlays.tsx`: Top-center `ModifyToolBar` overlapped `MIDPOINT` badge on narrow viewports → moved cleanly to bottom-center; added `whitespace-nowrap shrink-0` to `Hist`, `AI Key`, and `Drafting & Annotation ▾` caret.
   - `CadViewport3D.tsx`: `Live 3D Iso` skipped `arc`, `polyline`, `polygon`, and `spline` entities → added segmented 3D extrusion so `2V` split displays fillet arcs and chamfered shapes live.
   - `AutoCadWorkbench.tsx`: Grip drag & PowerTrim drag now commit as single atomic Undo transactions using ref-backed `liveEntities` (eliminates rapid-drag stale-closure races).

## Verification Evidence
- `npx tsc --noEmit` → `PASS`
- `npx vite build` → `PASS` (`dist/assets/index-BuDxrDtY.js`, 743.61 kB)
- `node --experimental-strip-types --test test/autocadP0.test.ts test/runLog.test.ts src/voice/narrate.test.mjs` → **23/23 PASS, 0 FAIL**
- Live Browser (`http://127.0.0.1:5173/`, local test user `tester@cadlab.local`):
  - `OS▾` popover (9 snap modes + N-midpoints), `DIAG`, drawing crossing lines, `PowerTrim`, `Undo` (`entities +0, remaining 2`), `Fillet R=2.00`, `Hist (3)` delta popover, `Chamfer`, bottom-docked `ARRAY` bar, `Hist`/`AI Key` single-line, `Drafting & Annotation ▾` caret, and **`2V` Live 3D Iso fillet arc extrusion** → all **PASS**, **0 uncaught console errors**.
- **Honest Note:** On a narrow split browser pane (`~798px`), the outer web `App.tsx` header text clips against `Replay` and the ribbon becomes horizontally scrollable (outside P0 CAD engine scope). Existing Windows `.exe` installer needs `npm run dist:win` to pick up the new `ui/dist/` bundle.


---
---

# Part 4 — P1 + Blockify + Quad Cursor Implementation & Verification Log (2026-12-29)

**Status:** **P1 + Blockify + Quad Cursor Complete & Verified** — `tsc --noEmit` (`PASS`), `vite build` (`PASS`), **27/27 unit & stress tests (`PASS`)**, and **Live Browser Verification (`PASS`, 0 uncaught console errors)**.

## What Was Built
1. **`.pat` Hatch Pattern Compiler & Clipper** (`ui/src/autocad/patParser.ts`)
   - Compiles standard AutoCAD/BricsCAD `.pat` syntax (`*NAME,Desc` + `angle, ox, oy, dx, dy, dashes`), rotates `(dx, dy)` by `angleDeg` per `ezdxf`, supports ISO metric vs Imperial `1/25.4`, ships 11 built-in patterns (`ANSI31–34`, `STEEL`, `ANGLE`, `CROSS`, `BRICK`, `CONCRETE`, `HONEY`, `AR-SAND`) + `IMPORTPAT` command for custom `.pat` files.
   - Even-odd scanline clipping around inner islands with **`HATCH_TOO_DENSE`** piece-budget guard (`2400` segments).
2. **Pick-Point Closed-Loop + Island Hatch Engine** (`ui/src/autocad/hatchEngine.ts`)
   - Splits nearby line/rect/polyline/polygon segments at mutual intersections, walks minimal CCW planar faces around the click point, finds and deduplicates contained islands, and guards `HATCH_INVALID_CONTOUR` / `HATCH_TOO_SMALL` / `HATCH_TOO_DENSE`.
   - Exact Green's theorem section properties + Parallel Axis Theorem subtraction for holes: **Area, Centroid `(cx, cy)`, `Ixx`, `Iyy`, `Ixy`** (displayed in Command Line, `LIST`, and Right Dock `Properties`).
3. **Full DXF R2000 (`AC1015`) Round-Trip** (`ui/src/autocad/dxfIO.ts`)
   - Exact `ezdxf` bulge math (`arcToBulge`, `bulgeToArc`, `bulgeCenter`, `bulgeRadius`, `bulge3Points`); exports rounded rectangles with exact `42` code `tan(π/8)`.
   - Exports & imports real **`BLOCKS`/`BLOCK`/`ENDBLK`** (incl. `Blockify` custom blocks & `*D#` dimension blocks), **`INSERT` + `ATTRIB` + `SEQEND`**, **`HATCH`** (outer + islands + `.pat` lines), **`ELLIPSE`**, **`SPLINE`**, **`ARC`**, **`DIMENSION`**, **`$MEASUREMENT`**, and **`$INSUNITS`**.
   - `exportDocToSvg()` renders picked-point hatches with `fill-rule="evenodd"` and clipped `.pat` lines inside `Plot - Model`.
4. **BricsCAD-Style `BLOCKIFY`** (`ui/src/autocad/blockify.ts`)
   - Spatial union-find clustering + rotation/translation-invariant signature matching + rigid vertex verification (`0.08` tol).
   - Collapses repeated loose clusters (including rotated copies) into `BFY_BLK_N` custom blocks inside **1 atomic Undo transaction**, skipping locked layers & unique shapes.
5. **BricsCAD-Style `Quad Cursor`** (`ui/src/autocad/QuadCursor.tsx`)
   - Hover dwell (`320ms` in `select` mode) opens context-aware floating action strip with live entity type, layer, and length/area readout.
   - Toggleable via `QUAD` command or bottom status-bar **`Q`** chip. Auto-dismisses when typing in Command Line, pressing `Esc`, or dragging.

## Verification Evidence
- `npx tsc --noEmit` → `PASS`
- `npx vite build` → `PASS` (`dist/assets/index-CbA6Vnbv.js`, 775.79 kB, `1.45s`)
- `node --experimental-strip-types --test test/autocadP1.test.ts test/autocadP0.test.ts test/runLog.test.ts src/voice/narrate.test.mjs` → **27/27 PASS, 0 FAIL**
- Live Browser (`http://127.0.0.1:5173/`, `Drawing2.dxf*`):
  - **Island Hatch (`10×8` room − `2×2` center column)**: `HATCH (STEEL): area=76.00, 1 island(s), centroid=(5.00, 4.00), Ixx=425.33, Iyy=665.33.` (matches exact analytical values `76.00`, `(5,4)`, `425.3333`, `665.3333`!).
  - **`Quad Cursor`**: popped on hover with `HATCH`, `hatch · A 76.00 sq ft`, `Pattern / Copy / Move / Del`.
  - **`BLOCKIFY` + `Undo`**: `BLOCKIFY: 4 entities → 1 block(s) + 2 insert(s) (-20% entities).` → `UNDO "Blockify (1 blk)" (entities +2, remaining 10)`.
  - **`Plot - Model`**: rendered room + clipped diagonal Steel hatch leaving the inner `2×2` hole empty.
  - **Console Errors**: **0**.
  - **Post-live polish:** Added auto-dismiss of `Quad Cursor` on Command Line typing & `handleCommandSubmit`.


---
---

# Part 5 — P2 Implementation & Live Verification Log (2026-12-29)

**Status:** **P2 Complete & Verified** — `tsc --noEmit` (`PASS`), `vite build` (`PASS`), **31/31 unit & stress tests (`PASS`)**, and **Live Browser Verification (`PASS`, 0 uncaught console errors)**.

## What Was Built
1. **DraftSight-Style `Mouse Gestures` Radial Wheel** (`ui/src/autocad/mouseGestureLogic.ts` + `MouseGestures.tsx`)
   - Right-button drag ≥ `20px` opens an 8-sector SVG radial wheel (`L Line`, `REC Rect`, `C Circle`, `TR Trim`, `M Move`, `CO Copy`, `U Undo`, `ZE Fit`); inner dead-zone cancels cleanly; plain right-click retains end-chain behavior.
   - Toggleable via `GESTURES` command or bottom status-bar **`MG`** chip.
2. **BricsCAD-Style `CopyGuided`** (`ui/src/autocad/copyGuided.ts`)
   - Extracts nearest source guide wall/line (`extractGuideForSources`), R-Tree snaps & rotates copies to destination wall tangent (`computeGuidedPlacement`), previews dashed amber guide curve, and **auto-breaks destination wall lines** around placed opening width (`applyGuidedCopyWithBreak`) inside **1 atomic Undo transaction**.
3. **Real `CTB / STB` Pen Plot Style Engine & Editor** (`ui/src/autocad/ctb.ts` + `PlotStyleEditor.tsx`)
   - Ships `monochrome.ctb`, `acad.ctb`, `arch-bold.ctb`, and layer-named **`iso-named.stb`**.
   - Maps ACI color (CTB) or layer ID (STB) → `{ plotColor, lineweightMm, screeningPct }`.
   - Live inline `Edit Pens` editor inside `Plot - Model`, fed directly into `exportDocToSvg()` and Paper Space viewports.
4. **Real Paper Space `MVIEW` Viewports, `Annotative Scale` & Batch Publish** (`ui/src/autocad/paperSpace.ts` + `PaperSpaceView.tsx`)
   - `Layout1` (`A01` single sheet) & `Layout2` (`A02` side-by-side `1:100` Key Plan + `1:25` Enlarged Detail) render on real white ISO A3 sheets with architectural **Title Block**, editable sheet metadata, viewport scale picker (`1:1–1:200`), Lock/Unlock + pan arrows, `VP-Freeze Hatch`, `+ Detail VP`, and **`Publish All`** multi-sheet HTML/SVG print bundle.
   - **`Annotative` toggle** added to `RightDockPanels.tsx` so text/dimensions scale to exact paper millimeters (`2.5 mm`) across both `1:100` and `1:25` viewports (`4×` ratio verified!).

## Bugs Found & Fixed During Testing
1. **Test loader JSX parsing** (`MouseGestures.tsx`): Extracted pure 8-sector math to `mouseGestureLogic.ts` for clean separation & Node test execution.
2. **Annotative text floor clamp** (`paperSpace.ts`): `Math.max(0.18, ...)` clipped `1:25` feet text (`0.174 ft`) breaking exact `4×` ratio vs `1:100` → lowered floor to `0.01`.
3. **Paper Space ViewCube & Sheet clipping** (`AutoCadWorkbench.tsx` + `PaperSpaceView.tsx`): Gated Model-space ViewCube, `[-][Top][2D Wireframe]`, and blank-canvas pill strictly to `doc.layout === 'Model'`, and scaled the ISO A3 sheet with `h-full max-w-full` so all controls, viewport badges, and the full bottom Title Block fit cleanly with zero overlap.

## Verification Evidence
- `npx tsc --noEmit` → `PASS`
- `npx vite build` → `PASS` (`dist/assets/index-BAWm1nRT.js`, 805.15 kB, `2.06s`)
- `node --experimental-strip-types --test test/autocadP2.test.ts test/autocadP1.test.ts test/autocadP0.test.ts test/runLog.test.ts src/voice/narrate.test.mjs` → **31/31 PASS, 0 FAIL (`1.07s`)**
- Live Browser (`http://127.0.0.1:5173/`, `1440x900`):
  - **`MG` chip** beside `Q` & `OS▾` → **PASS**
  - **`CopyGuided`**: `COPYGUIDED: placed 1 aligned (90°) + wall auto-broken.` → `UNDO "COPYGUIDED" (entities -2, remaining 3)` (wall healed!) → **PASS**
  - **`Mouse Gestures`**: right-drag north opened radial wheel highlighting `L Line` → release logged `Gesture → LINE` → **PASS**
  - **`CTB / STB`**: `arch-bold.ctb` & `iso-named.stb` pen editors + live plot preview → **PASS**
  - **`Layout2` fixed**: ViewCube & model badge hidden, all toolbar buttons single-line with zero overlap, full ISO A3 sheet + viewport badges + bottom Title Block completely visible → **PASS**, **0 console errors**.



---
---

# Part 6 — P3 Signature Innovation Implementation & Live Verification Log (2026-12-29)

**Status:** **P3 Complete & Verified** — `tsc --noEmit` (`PASS`), `vite build` (`PASS`), **40/40 unit & integration tests (`PASS`)**, and **Live Browser Verification (`PASS`, 0 uncaught console errors)**.

## What Was Built
1. **Live 2D Parametric Geometric Constraint Solver & MUC Core** (`ui/src/autocad/constraintSolver.ts` + `P3Panels.tsx`)
   - Supports 10 constraints: `coincident`, `horizontal`, `vertical`, `parallel`, `perpendicular`, `equal`, `distance`, `radius`, `angle`, and `fix`.
   - Damped Levenberg-Marquardt solver with modified Gram-Schmidt `jacobianRank()` DOF calculation (`DOF = unknowns - rank`).
   - **Minimal Unsatisfiable Core (MUC)** isolation (`extractMinimalConflictCore`) mirroring `verify/constraints.py`'s `find_muc_linear()`: isolates the minimal conflicting subset without mangling input geometry on conflict.
   - Live canvas overlays: green (`fully`, DOF=0), sky blue (`under`), and dashed red (`conflict`/MUC) halos + anchor badges, plus 1-click conflict pill removal inside `ConstraintsDrawer`.
   - Upgraded **`Parametric` ribbon tab** into a compact Constraints Studio (keeping **`Home` ribbon** untouched).
2. **Dynamic / Parametric Blocks & BOM Schedule** (`ui/src/autocad/dynamicBlocks.ts`, `RightDockPanels.tsx`, `P3Panels.tsx`)
   - Lookup **Design Tables** (`Door` D1/D2/D3, `Window` W1/W2/V1, `Bed` B1/B2) and **Visibility States** (`Door`: `Open 90°` / `Closed` / `Double Swing` with live SVG geometry switching; `Window`: `Plan Glazing` / `Sliding` / `Fixed`).
   - Inline editable **`ATTRIB` tags** + `+ KEY / value` creator directly in Right Dock `Properties` (zero `window.prompt()`).
   - **`BomScheduleDialog`** (`BOM` / `SCHEDULE`): aggregates block instances, exports properly escaped CSV (`exportBomCsv`), and inserts a native vector schedule table onto the canvas in 1 atomic Undo transaction.
3. **Sandboxed JS Macro & AutoLISP-lite Console** (`ui/src/autocad/cadScript.ts` + `P3Panels.tsx`)
   - Ships 3 sample macros: `Bolt-Circle Flange (JS)` (11 entities), `Architectural Stair Run (JS)` (13 entities), and `Column Grid Frame (LISP-lite)` (9 entities).
   - **Hardened sandbox:** JS macros shadow `window`, `document`, `fetch`, `localStorage`, `globalThis`, `self`, `XMLHttpRequest`, and `WebSocket` with `MAX_OPS = 500`. AutoLISP-lite (`setq`, `repeat`, `+ - * /`, `command`) uses a pure parser/evaluator with **zero JS `eval`** and a `5000`-step guard.
   - Each run commits as **1 atomic Undo transaction**.
4. **Live XREF External Reference Underlay Manager** (`ui/src/autocad/xrefEngine.ts` + `P3Panels.tsx`)
   - Attaches `.dxf` / `.cadlab.json` drawings non-destructively beneath active entities (`pointerEvents="none"`), with Visible toggle, clamped Opacity slider (`10%–100%`), entity count, and Detach.
5. **Types, Save Format & Command Line Aliases** (`ui/src/autocad/types.ts`, `commands.ts`, `AutoCadWorkbench.tsx`)
   - Added `SketchConstraintType`, `SketchConstraint`, `CadEntity.visibilityState`, `XRefItem.entities`/`loadedAt`, and `CadDocument.constraints`; JSON save now persists `constraints` and `customBlocks`.
   - Added aliases: `csolve`, `solve`, `muc`, `cons`, `constraint`, `macro`, `script`, `lisp`, `xref`, `bom`, `schedule`, `attrib`.

## Bugs Found & Fixed During Implementation
1. **`AutoCadWorkbench.tsx` icon type error:** `ribbonActionBtn('Fix', 'point', ...)` failed `tsc --noEmit` (`CadIconName` does not include `'point'`) → switched to `'id_point'`.
2. **`cadScript.ts` sandbox hardening:** Added `globalThis`, `self`, `XMLHttpRequest`, and `WebSocket` to shadowed parameter list so scripts cannot bypass `window`/`fetch` shadowing via `globalThis.fetch`.
3. **`constraintSolver.ts` unused parameter cleanup:** Removed unused `entities` parameter from `extractMinimalConflictCore`.
4. **Cross-tab stale solve halo guard:** Stored `lastSolveState` as `{ docId, report }` so DOF/MUC halos only appear on the matching document tab.

## Verification Evidence
- `npx tsc --noEmit` → **PASS** (0 errors)
- `npx vite build` → **PASS** (`dist/assets/index-BBlVvr0o.js`, `850.31 kB`, `2.05s`)
- `node --experimental-strip-types --test test/autocadP3.test.ts test/autocadP2.test.ts test/autocadP1.test.ts test/autocadP0.test.ts test/runLog.test.ts src/voice/narrate.test.mjs` → **40/40 PASS, 0 FAIL (`2008.9ms`)**
- Live Browser (`http://127.0.0.1:5173/`, `1440×900`, `Drawing6*`):
  - **Parametric Ribbon:** All 16 controls fit cleanly at `1440×900` with zero wrapping/clipping/overlap.
  - **MUC Conflict Core:** `Horiz` + `Dist=10` + `Dist=15` → red `CONFLICT (MUC)` card (`rank 2/3`) + red dashed canvas halo isolating `distance=10` and `distance=15`; clicking `× distance=15` auto re-solved cleanly to blue `UNDER (DOF=2, rank 2/2, Width=10.00, Height=0.00)`.
  - **Macro & AutoLISP-lite:** `Bolt-Circle Flange (JS)` added `11` entities; `Column Grid Frame (LISP-lite)` added `9` entities; single `Undo` reverted `UNDO "Macro (LISP) +9" (entities -9, remaining 3)`.
  - **XREF Manager:** Opened cleanly via `xref` with `Attach DXF / JSON` button and empty state.
  - **Dynamic Blocks & BOM:** Inserted `Door`, switched `Preset` to `D3 · 1200×2100 Main` & `State` to `Double Swing` (live double-swing arcs + `MARK=D3`, `SIZE=1200×2100`, `TYPE=Teak Double`, `FIRE=60m`); `bom` showed `Door | D3 | doors | Qty 1` and `Insert Table on Canvas` placed the schedule cleanly (`final_step_182.png`).
  - **Console Errors:** **0** uncaught errors (only expected offline `127.0.0.1:8080` status / `static/twins.json` failures when Python backend is stopped).
- **Honest Notes:** Minor UX observation — `Preset` dropdown resets to `Choose Door…` after applying (header shows `Door (D3)`). Existing Windows `.exe` installer needs `npm run dist:win` to pick up the updated `ui/dist/` bundle.



---
---

# Part 7 — v7.1.0 Image Tracer & Activity Insights Visual DXF Diff Log (2026-12-29)

**Status:** **v7.1.0 Complete & Verified** — `tsc --noEmit` (`PASS`), `vite build --base=./` (`PASS`), **45/45 unit & integration tests (`PASS`)**, and **Live Browser Verification (`PASS`, 0 uncaught console errors)**.

## What Was Built
1. **Offline `Image Tracer` (`ui/src/autocad/imageTracer.ts`, `V71Panels.tsx`)**
   - Pure-TS client-side vectorization pipeline: grayscale → **plateau-midpoint Otsu auto-threshold** → invert support (dark blueprints) → **Zhang-Suen skeleton thinning** → H/V run-length wall extraction + 8-connected RDP residual contour chains → ortho-snap & collinear segment merging.
   - Live `<canvas>` preview overlaying detected cyan vector lines atop the raster image, built-in `Load Sample Plan`, calibrated width, threshold / min-segment / ortho-snap sliders, optional **faded raster underlay**, and atomic 1-step Undo commit on dedicated **`TRACED`** layer (`TRACE` / `IMAGETRACE` / `RASTER`).
   - Slim autosave guard in `localPersistence.ts` drops raster `dataUrl`s `>= 120 KB` from `localStorage` to protect web quota.
2. **Real `Activity Insights` Visual DXF Diff (`ui/src/autocad/drawingDiff.ts`, `V71Panels.tsx`)**
   - 20-entry revision snapshot ring buffer (`Save Snapshot` / `Restore` inside 1 atomic Undo transaction).
   - 4-phase geometric diff engine (`computeDrawingDiff`): exact ID match → cross-DXF geometry signature match (handles regenerated DXF IDs) → near-match shift detection (`fromCenter → toCenter` arrow vector) → unmatched `added` / `removed`.
   - Compares against **saved snapshots**, **open drawing tabs**, or **external `.dxf`/`.cadlab.json` files** (`DIFF` / `COMPARE` / `ACTIVITY` / `INSIGHTS`).
   - Live canvas overlay: **green solid = added**, **red dashed = removed**, **amber + arrow = moved/edited**, plus floating top-center **`DIFF vs <label>`** legend pill.
   - Added `Trace` (`Insert`, `Manage`), `Snapshot` (`Collaborate`), and `Diff` (`Collaborate`, `Manage`) without adding clutter to `Home`.

## Bug Found & Fixed During Testing
- **`imageTracer.ts` `computeOtsuThreshold` plateau bug:** On sharp bimodal 2-color images (e.g. `15` and `250`), between-class variance hits a flat maximum across `15..249`. Picking the first argmax (`15`) caused strict `< threshold` to turn every foreground pixel off (and inverted mode turned the whole background white, producing 47 streak lines!). Fixed to return the **midpoint of the maximal plateau** (`Math.round((bestLo + bestHi + 1) / 2)`).

## Verification Evidence
- `npx tsc --noEmit` → **PASS** (0 errors)
- `npx vite build --base=./` → **PASS** (`dist/assets/index-BgT1TUQk.js`, `880.50 kB`, `1.87s`)
- `npm test` → **45/45 PASS, 0 FAIL (`1313.18 ms`)**
- Live Browser (`http://127.0.0.1:5173/`, `1440×900`):
  - **`TRACE`**: `Load Sample Plan` traced **`9 lines · 12ms`**, cyan vectors aligned over faded PNG underlay, `TRACED` layer added, 1-step Undo (`UNDO "Image Trace" (entities -9, remaining 0)`) & Redo (`+9`) verified.
  - **`DIFF`**: Saved `Rev A` (9 ents), added circle + rect and deleted top wall → **`+2 Added`, `−1 Removed`, `~0 Moved / Edited`, `8 Unchanged`**, green solid + red dashed ghost overlay + `DIFF vs Rev A` pill rendered cleanly with zero overlap, **`Restore`** cleanly reverted to 9 entities & cleared overlay.
  - **Console Errors**: **0** uncaught errors.

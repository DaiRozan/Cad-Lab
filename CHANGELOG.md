# Changelog

All notable changes to **Cad-Lab 2026** are documented here. This project follows [Semantic Versioning](https://semver.org/).

## [7.2.0] — 2026-12-30
Community Contributor Release! Thank you to `@Song-d-s`, `@SuNeK9`, `@Sinan2114`, `@SatyaA27`, `@4onv`, and `@chiragdhunna` for shipping 6 merged pull requests.

### Added
- **DXF entity linetypes & lineweights round-trip** (`#44`, closes `#20`, by `@SatyaA27`): Preserves `Continuous`, `Dashed`, `Center`, and `Hidden` (group code `6`) plus discrete positive `AcDb::LineWeight` values (group code `370`) with clean `ByLayer` fallback.
- **Coordinate & QuickCalc unit test suites** (`#42` by `@SuNeK9` fixes `#30`; `#43` by `@Sinan2114` fixes `#28`): Extracted pure `quickCalcLogic.ts` and expanded UI tests from **45 → 73 passing tests**.

### Fixed
- **Rotate & mirror fidelity** (`#46`, fixes `#14`, by `@chiragdhunna`): Closed polylines keep `hatchPattern` fills across canvas/SVG/DXF; `leader`, `angular_dim`, `revcloud`, and `hatch` (lines, holes, angles) transform cleanly; blocks support true reflection via `mirrored` (round-tripped as negative DXF `INSERT` scale and tracked in visual diff).
- **Image Tracer corner-spur pruning** (`#45`, fixes `#5`, by `@4onv`): Prunes short skeleton dead-end spurs at junctions without shortening diagonal walls or dropping doorway returns.
- **Dead code cleanup** (`#7`, fixes `#3`, by `@Song-d-s`): Removed unused orphaned `ui/src/autocad/BottomManagers.tsx` (`-218` lines).

## [7.1.0] — 2026-12-29
### Added
- **Offline `Image Tracer`** (`TRACE` / `IMAGETRACE` / `RASTER`): client-side PNG/JPG/WebP floor-plan vectorization (Otsu plateau-midpoint threshold, invert support, Zhang-Suen skeleton thinning, H/V run extraction, RDP contour simplification, ortho-snap & collinear merging), live `<canvas>` preview, built-in `Load Sample Plan`, faded raster underlay, and 1-step Undo commit on layer `TRACED`.
- **Real `Activity Insights` Visual DXF Diff** (`DIFF` / `COMPARE` / `ACTIVITY` / `INSIGHTS`): 20-entry revision snapshot ring buffer, 4-phase geometric diff engine (ID + cross-DXF signature + move arrows), compare against snapshots/tabs/DXF/JSON files, green/red/amber live canvas overlay, floating legend pill, and 1-click Restore.
- **Open-Source Community Ecosystem & `cad-lab-core` npm package**: `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `ROADMAP.md`, `CHANGELOG.md`, structured issue/PR templates, UI GitHub Actions CI, and zero-dependency TypeScript core package.

### Fixed
- Fixed `computeOtsuThreshold()` plateau bug on bimodal 2-color images (midpoint selection prevents dropping foreground pixels).
- Added slim autosave guard in `localPersistence.ts` to skip raster data URLs `>= 120 KB` from `localStorage`.

## [7.0.0] — 2026-12-29
### Added
- **P0 — Precision Drafting Core:** 2D R-Tree multi-box spatial index (`DIAG`), atomic Delta Undo/Redo (`500` depth, `Hist` popover), 10-mode OSNAP w/ N-midpoints & AutoTrack guides (`OS▾`), drag-sweep **PowerTrim** (`Shift` = Extend), 2-entity **Fillet/Chamfer**, safeguarded **Offset**, and **Rect/Polar Array**.
- **P1 — Interop & Hatch Engine:** DXF R2000 (`AC1015`) full round-trip (bulge group `42`, real `BLOCK`/`INSERT`/`ATTRIB`, `HATCH`, `ELLIPSE`, `SPLINE`, `ARC`, `DIMENSION`), `.pat` compiler (`IMPORTPAT`), and pick-point closed-loop island hatching with exact **Area, Centroid, `Ixx`/`Iyy`**.
- **P2 — Smart UX & Printing:** `BLOCKIFY`, `CopyGuided` (auto-align & break walls), `Quad Cursor` (`Q`), right-drag `Mouse Gestures` (`MG`), editable `CTB/STB` plot style tables, `Layout1`/`Layout2` Paper Space `MVIEW` viewports, Annotative Scale, and multi-sheet `Publish All`.
- **P3 — Parametric Studio, Dynamic Blocks, Macros & XREF:** Live 2D Constraint Solver + **Minimal Unsatisfiable Core (MUC)** conflict isolation; Design Table presets, Visibility States (`Open`/`Closed`/`Double Swing`), inline `ATTRIB` editor & **BOM CSV/Table**; **sandboxed JS Macro & zero-`eval` AutoLISP-lite console**; and live faded **XREF** underlays.

### Fixed
- Synced version strings across `desktop/`, `ui/`, `install.ps1`, `install.cmd`, and `README.md` (`ISS-17`), and fixed `ui/package.json` `test` script.

## [6.3.0] — 2026-12-29
- Resolved 10 live-test issues across desktop dialogs (replacing `window.prompt()`), DXF handling, and API endpoints.

## [6.2.0] — 2026-12-27
- Local autosave & crash recovery, multi-provider `AI Key` modal, and double-click inline prompt editing.

## [6.1.0] — 2026-12-27
- In-app SHA-256 GitHub Release auto-updater and top-right `Update` button.

## [6.0.0] — 2026-12-27
- Blank-canvas drafting (`Drawing1`), Dynamic Input HUD, direct-distance entry, chained `LINE`, and marquee Window/Crossing selection.

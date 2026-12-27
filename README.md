<div align="center">

# Cad-Lab 2026

**Offline Windows Desktop CAD Workstation + AI CAD Studio**

Blank-canvas 2D/3D drafting with AutoCAD-style workflow, Dynamic Input HUD, live 2D + 3D split viewports, Hatch & Gradient, Dimension Style Manager, DXF R2000 import/export, and AI-assisted parametric design — by **Nissh Maurya (`Niss54`)**.

[![Version](https://img.shields.io/badge/version-6.0.0-2563eb)](https://github.com/Niss54/Cad-Lab/releases)
[![Live Web App](https://img.shields.io/badge/web-cad--lab--gamma.vercel.app-0ea5e9)](https://cad-lab-gamma.vercel.app)
[![Platform](https://img.shields.io/badge/platform-Windows%20x64%20%7C%20Web-1f2937)](#install)
[![License](https://img.shields.io/badge/license-MIT-4ade80)](LICENSE)

[Live Web App](https://cad-lab-gamma.vercel.app) · [Download Windows `.exe` (89.9 MB)](https://github.com/Niss54/Cad-Lab/releases/download/v6.0.0/Cad-Lab.2026.Setup.6.0.0.exe) · [Install](#install) · [Screenshots](#screenshots) · [Features](#features) · [Commands & Shortcuts](#commands--shortcuts) · [Honest Limits](#honest-limits)

</div>

---

## Screenshots

### Blank Default Canvas (`Drawing1`) — Ready to Draft From Scratch
Red **X** / green **Y** origin axes, dark architectural grid, live units selector (`ft | m | mm`), searchable Tool Palettes (`Model | AEC | Elec | Mech`), Properties, 10 Layers (incl. `Defpoints`), and QuickCalc (`√` + `→ Cmd`).

![Cad-Lab 2026 Blank Canvas](docs/screenshots/v6-blank-canvas.png)

### Custom Drafting + Brick Hatch + Marquee Crossing Selection
Chained `LINE` with direct-distance entry (`6` + Enter = exact `6.00 ft`), `RECT` filled with real `BRICK` hatch, `CIRCLE`, and live green dashed right-to-left **CROSSING** selection box.

![Custom Drafting with Brick Hatch and Crossing Select](docs/screenshots/v6-crossing-select.png)

### Live `2V` Split Viewports — Synchronized 2D Top + 3D Iso
Every edit and selection updates **simultaneously** in 2D SVG drafting (left) and 3D WebGL extrusion (right).

![Live 2V Split Viewports with Custom Diagram](docs/screenshots/v6-live-2v-split.png)

### Built-in Example Templates (`Design Ctr → Templates`)
| `30'-0" × 20'-0"` 2BHK (8 Red Columns, Exact Math) | `30'-0" × 20'-0"` 3D Extruded View |
| :---: | :---: |
| ![30x20 2D Floor Plan](docs/screenshots/v4-plan-30x20-2d.png) | ![30x20 3D Columns View](docs/screenshots/v4-plan-30x20-3d.png) |

| `36'-0" × 24'-0"` 3BHK + Stairs + Balcony (`2V` Split) | `Plot - Model` White A4 Blueprint Preview |
| :---: | :---: |
| ![36x24 Plan in 2V Split](docs/screenshots/v5-plan-36x24-2v.png) | ![Plot Preview A4 Sheet](docs/screenshots/v4-plot-preview.png) |

### Interactive CAD Dialogs & Web Studio
| Hatch & Gradient Manager (9 Distinct Patterns + Gradient) | Dimension Style Manager (Live Vector Preview) |
| :---: | :---: |
| ![Hatch and Gradient Manager](docs/screenshots/v5-hatch-gradient.png) | ![Dimension Style Manager](docs/screenshots/v5-dimstyle-manager.png) |

![Cad-Lab Web AI Studio Landing](docs/screenshots/web-3d-studio.png)

---

## Install

### Option 1: One-Line Windows Install (PowerShell — Fast IPv4) — Recommended
Downloads the latest Windows installer directly using `curl.exe -4` (avoids PowerShell IPv6 hangs & slow progress bars), verifies SHA-256, and launches the setup wizard:

```powershell
curl.exe -4 -fsSL https://raw.githubusercontent.com/Niss54/Cad-Lab/main/install.ps1 -o "$env:TEMP\cadlab.ps1"; & "$env:TEMP\cadlab.ps1"
```

### Option 2: Windows CMD (Fast IPv4, Live Progress Bar)
```bat
curl.exe -4 -fSL https://raw.githubusercontent.com/Niss54/Cad-Lab/main/install.cmd -o install.cmd && install.cmd
```

### Option 3: Run From Source (Web + Desktop)
```bash
git clone https://github.com/Niss54/Cad-Lab.git
cd Cad-Lab

# Run Web UI locally (http://127.0.0.1:5173)
cd ui
npm install
npm run dev

# Build Offline Windows Desktop App (.exe installer -> desktop/release/)
npx vite build --base=./
cd ../desktop
npm install
npm run dist:win
```

### Option 4: Run Optional Python API Locally
```bash
pip install -r requirements-cloud.txt
uvicorn api.app:app --host 127.0.0.1 --port 8080
```

> **Live Web App:** Try Cad-Lab directly in your browser at **https://cad-lab-gamma.vercel.app** (API: `https://cad-lab-api.onrender.com`).

---

## Features

### Real-AutoCAD Blank-Canvas Drafting Engine
- **Blank Default Canvas (`Drawing1`):** Opens clean with red `X` / green `Y` UCS origin axes, snap grid, and quick-start pills (`Line`, `Rect`, `Circle`, `Examples`).
- **Dynamic Input HUD:** Live floating cursor readout (`L 7.40 ft  ∠ 0.0°`, `W × H`, `R ... ft`) while drawing.
- **Direct Distance Entry & Chained `LINE`:** Keep clicking to chain continuous lines; type a number (e.g. `12`) + `Enter` to draw exact length along the cursor angle; `C` closes loops; `Space` finishes or repeats the last command; right-click or `Esc` ends.
- **Window & Crossing Marquee Selection:** Drag left-to-right for **blue Window** selection (fully inside) or right-to-left for **green dashed Crossing** selection (touching).
- **OSNAP Markers:** Live `ENDPOINT` (square), `MIDPOINT` (triangle), `CENTER` (circle), and `QUADRANT` snapping (`F3`), plus **Ortho** (`F8`) and **Polar** tracking.
- **Live Rubber-Band Previews:** `Line`, `Polyline`, `Spline`, `Rect`, `RevCloud`, `Circle`, `Ellipse`, `Polygon`, `Arc`, `DimLinear`, `DimAligned`, `DimAngular` (3-point angle in degrees), `Leader`, `Measure Distance`, and `Measure Area`.

### Panels, Dialogs & Tools
- **Searchable Tool Palettes:** `Model | AEC | Elec | Mech` tabs, collapsible `Blocks` (19 architectural/furniture/symbol vector blocks incl. `Stairs`, `NorthArrow`, `Level`, `Section`, `Detail`), `Hatches`, `Dimensions`, `Draw`, `Modify`, `Others`.
- **Hatch & Gradient Manager:** `SOLID`, `ANGLE`, `ANSI31`, `ANSI32`, `ANSI33`, `ANSI34`, `CONCRETE`, `BRICK`, `STEEL` + **2-color Linear Gradient**, live color, angle, and scale preview.
- **Dimension Style Manager:** `Standard`, `Architectural`, `Engineering`, `ISO-25`, `Metric (mm)` with live vector preview, `Set Current`, `New...`, color/precision/height/suffix editing.
- **Insert Block Dialog:** Live block preview, on-screen click placement or exact `X / Y / Scale / Rotation°`.
- **Design Center:** Switch between **Example Templates** (`30'×20' 2BHK`, `36'×24' 3BHK + Stairs + Balcony`, `15×10m Metric 3BHK`), `Blocks`, and `Open Drawings`.
- **Right Dock:** `Properties` (Color, Layer, Linetype, Lineweight, Thickness, Visual Style, live View bounds), searchable **10-Layer Manager** (`0`, `Defpoints`, `Walls`, `Doors`, `Windows`, `Furniture`, `Dimensions`, `Hatch`, `Text`, `Centerline`), and **`QuickCalc`** (`MC/MR/M+/M-/MS`, `√`, `ft ↔ m / mm / in`, `→ Cmd` inject).
- **Live Multi-Viewport Split:** Single (`1`), Vertical Split (`2V`), Horizontal Split (`2H`) — synchronized 2D Top + 3D Iso WebGL views with `Realistic`, `Conceptual`, `Shaded`, `Shaded with Edges`, and `Wireframe` styles.
- **File I/O & Plot:** Native Electron Open/Save/Save As (`.cadlab.json` + **DXF R2000 `AC1015`**), PDF plotting, Vector SVG export, and live A4/A3/A2/A1 `Plot - Model` preview.
- **Clipboard & Audit:** `Ctrl+C` / `Ctrl+V` entity cloning, `Match Properties` (`MA`), `Group`, `Check` (zero-length/duplicate/lock audit), `List`, `ID Point`, `Area`, `Dist`, and `AI 3BHK 36x24` prompt generator.

### Native Performance & Cad-Lab Platform Modules
Bundled inside the desktop app (when built locally) and exposed in the Web Workspace tabs:
- **Rust (`native/cad_fast_rs`):** High-speed binary STL/mesh parsing & duplicate geometry hashing (`cad_fast_rs.exe`).
- **C++ (`native/cad_sidecar_cpp`):** Native geometry sidecar service (`cad_sidecar.exe`).
- **Python Platform (`api/`, `perf/`, `collab/`, `interop/`, `verify/`, `grammar/`):** FastAPI backend, Salsa-style incremental DAG cache (`perf/dag.py`), collaboration, multi-CAD interoperability routing, formal checks, and parametric `CadQuery` compilation.
- **AI Web Studio (`ui/src/stitch/`):** Prompt-driven 2D/3D floor-plan generator with Google OAuth 2.0, inline double-click editing, and legal pages (`/terms`, `/privacy`, `/acceptable-use`).

---

## Commands & Shortcuts

| Command / Key | Action | Command / Key | Action |
| :--- | :--- | :--- | :--- |
| `L` | Chained `LINE` | `M` / `CO` / `RO` / `SC` | Move / Copy / Rotate / Scale |
| `PL` / `SPL` | Polyline / Spline | `TR` / `EX` / `F` / `CHA` | Trim / Extend / Fillet / Chamfer |
| `REC` / `C` / `A` / `EL` / `POL` | Rect / Circle / Arc / Ellipse / Polygon | `MA` / `GRP` / `O` / `AR` | MatchProp / Group / Offset / Array |
| `DLI` / `DAL` / `DAN` | Linear / Aligned / Angular Dim | `H` / `HG` / `DST` / `DC` | Hatch / Hatch Dialog / DimStyle / Design Center |
| `RC` / `LE` / `TB` / `T` | RevCloud / Leader / Table / Text | `I` / `PLOT` / `DXF` / `3D` | Insert Block / Plot / DXF Export / Toggle 3D |
| `CHECK` / `LIST` / `ID` / `DIST` / `AREA` | Drawing audit & measurement | `AI 3BHK 36x24` | Generate parametric floor plan |
| `12` + `Enter` | Direct-distance length along cursor | `10,5` / `@5,0` / `@5<45` | Absolute / relative / polar coordinates |
| `F3` / `F8` | Toggle OSNAP / Ortho | `Ctrl+Z` / `Ctrl+Y` / `Ctrl+S` | Undo / Redo / Save |
| `Ctrl+C` / `Ctrl+V` / `Del` | Copy / Paste / Erase | `Space` / `Esc` / Right-click | Finish or repeat / Cancel / End chain |

---

## Repository Structure

```text
Cad-Lab/
├── ui/src/autocad/         # AutoCAD-style workstation (v6.0.0)
│   ├── AutoCadWorkbench.tsx
│   ├── LeftToolPalettes.tsx
│   ├── RightDockPanels.tsx
│   ├── CadDialogs.tsx      # Hatch & Gradient, DimStyle, Insert, Design Center
│   ├── CadViewport3D.tsx   # Live Three.js WebGL 3D extrusion
│   ├── QuickCalc.tsx       # Safe recursive calculator + unit converter
│   ├── blocks.ts           # 19 architectural/furniture/symbol vector blocks
│   ├── geometry.ts         # Exact math, snapping, trimming, templates
│   ├── dxfIO.ts            # DXF R2000 (AC1015) & SVG blueprint exporter
│   └── commands.ts         # Command aliases & coordinate parser
├── ui/src/stitch/          # AI CAD Studio, 3D Hero, Google OAuth, Legal pages
├── desktop/                # Electron 35 + electron-builder Windows installer
├── native/                 # Rust (cad_fast_rs) & C++ (cad_sidecar_cpp) engines
├── api/ perf/ collab/ interop/ verify/  # Python FastAPI backend & engineering gates
├── docs/screenshots/       # Verified app screenshots
├── install.ps1             # One-line PowerShell installer
└── install.cmd             # Windows CMD launcher
```

---

## Honest Limits

- **No native `.dwg`:** `.dwg` is proprietary to Autodesk. Cad-Lab reads/writes **AutoCAD DXF R2000 (`AC1015`)** and **`.cadlab.json`**.
- **Unsigned Windows installer:** Built without a paid code-signing certificate; Windows SmartScreen may show *"More info → Run anyway"* on first launch.
- **No ACIS/Parasolid booleans or PlaneGCS solver yet:** 3D view extrudes 2D geometry for visualization; full commercial solid booleans and parametric sketch constraint solving are outside the current desktop JS core.
- **Web vs Desktop:** Google OAuth & cloud replay run on the hosted web app; the desktop `.exe` launches straight into the offline CAD workstation with zero login required.

---

## Author

Built & maintained by **Nissh Maurya ([`Niss54`](https://github.com/Niss54))** — [Cad-Lab Repository](https://github.com/Niss54/Cad-Lab) · [MIT License](LICENSE).

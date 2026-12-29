# `cad-lab-core`

Zero-dependency TypeScript 2D CAD engine extracted from **[Cad-Lab 2026](https://github.com/Niss54/Cad-Lab)** — try the live app at **[cad-lab-gamma.vercel.app](https://cad-lab-gamma.vercel.app)**.

## Features

- **2D R-Tree Spatial Index** (`CadSpatialIndex`) — multi-box STR bulk load + dynamic insert/remove.
- **Delta Undo / Redo Transactions** (`commitEntityTransaction`, `undoTransaction`, `redoTransaction`) — compact diffs (`500+` depth).
- **10-Mode OSNAP Engine** (`findSnapPro`) — Endpoint, N-Midpoint, Center, Quadrant, Intersection, Perpendicular, Tangent, Nearest, Extension, Grid.
- **Modify Tools** — PowerTrim sweep (`Shift` = Extend), 2-entity Fillet/Chamfer, safeguarded Offset, Rect/Polar Array.
- **DXF R2000 (`AC1015`) Round-Trip + SVG** (`exportDocToDxf`, `importDxfFull`, `exportDocToSvg`) — bulge (`42`), `BLOCK`/`INSERT`/`ATTRIB`, `HATCH`, `ELLIPSE`, `SPLINE`, `ARC`, `DIMENSION`.
- **`.pat` Hatch Compiler & Island Hatch** (`parsePatText`, `createHatchAtPoint`) — closed-loop room + island hatching with exact **Area, Centroid, `Ixx`/`Iyy`**.
- **2D Parametric Constraint Solver + MUC Core** (`solveSketchConstraints`) — damped Levenberg-Marquardt, QR-rank DOF, and Minimal Unsatisfiable Core conflict isolation.
- **Smart Drafting & Print** — `runBlockify`, `computeGuidedPlacement` (`CopyGuided`), CTB/STB plot styles, Paper Space viewports & annotative scale, Dynamic Blocks & BOM CSV, sandboxed JS/AutoLISP-lite macros (`runJsMacro`, `runLispLite`).
- **Image Tracer & Visual DXF Diff** — `traceBitmapToEntities` (plateau-midpoint Otsu + Zhang-Suen skeleton thinning + RDP) and `computeDrawingDiff`.

## Install

```bash
npm install cad-lab-core
```

## Quick Start

```ts
import {
  CadSpatialIndex,
  createDocument,
  exportDocToDxf,
  solveSketchConstraints,
  computeDrawingDiff,
} from 'cad-lab-core'

const doc = createDocument('Demo', false)
doc.entities = [
  {
    id: 'l1',
    type: 'line',
    layerId: '0',
    color: 'ByLayer',
    linetype: 'ByLayer',
    lineweight: 0,
    transparency: 0,
    material: 'ByLayer',
    thickness: 0,
    x: 0, y: 0, x2: 10, y2: 2,
  },
]

const index = new CadSpatialIndex()
index.bulkLoad(doc.entities)

const solved = solveSketchConstraints(doc.entities, [
  { id: 'fx', type: 'fix', a: 'l1', fixPoint: { x: 0, y: 0 } },
  { id: 'hz', type: 'horizontal', a: 'l1' },
  { id: 'len', type: 'distance', a: 'l1', value: 12 },
])
console.log(solved.status, solved.dof, solved.residual) // 'fully' 0 ~0

const dxf = exportDocToDxf({ ...doc, entities: solved.updatedEntities })
const diff = computeDrawingDiff(doc.entities, solved.updatedEntities)
console.log(diff.summary)
```

## Links

- **Live Web App:** https://cad-lab-gamma.vercel.app
- **GitHub Repository:** https://github.com/Niss54/Cad-Lab
- **Desktop Installer (Windows `.exe`):** https://github.com/Niss54/Cad-Lab/releases/latest
- **Contributing:** https://github.com/Niss54/Cad-Lab/blob/main/CONTRIBUTING.md

## License

MIT © 2026 Nissh Maurya (`Niss54`)

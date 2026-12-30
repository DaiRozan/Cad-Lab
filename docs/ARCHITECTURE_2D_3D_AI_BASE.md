# Cad-Lab 2D / 3D / AI Prompt Design Base Architecture

This document defines the pure, zero-UI foundational modules that sit underneath Cad-Lab's **3D Modeling** (`#47`–`#58`) and **Prompt-to-2D / Prompt-to-3D AI Design** (`#59`–`#70`) roadmaps.

All modules in `ui/src/autocad/` below are pure `ES2023` TypeScript (no DOM, React, or Three.js dependencies) and are also exported from the **`cad-lab-core`** npm package.

## Layer Map

```text
User Prompt / LLM JSON
        │
        ▼
ui/src/ai/designPipeline.ts          (Orchestrator + post-processor hook registry)
        │
        ├─▶ ui/src/autocad/promptEngine.ts   (Intent classifier, local IR builder, doc context serializer)
        │           │
        │           ▼
        ├─▶ ui/src/autocad/designIR.ts       (Unified Prompt↔2D↔3D IR + strict validator + dual compilers)
        │           │
        │           ├──▶ compileDesignIRTo2D(ir) ──▶ CadEntity[] (walls, slabs, Door/Window ATTRIBs, dims, solid3d)
        │           │
        │           └──▶ compileDesignIRTo3D(ir) ──┐
        │                                          ▼
        └──────────────────────────────▶ ui/src/autocad/solid3d.ts  (Headless 3D mesh & scene graph kernel)
                                                   │
                                                   ├──▶ CadViewport3D.tsx (live Three.js viewport)
                                                   └──▶ cad-lab-core      (Node/CLI headless consumers)
```

## Module Responsibilities & Contributor Extension Points

### 1. `ui/src/autocad/types.ts` (`Solid3DSpec`)
Optional `solid3d?: Solid3DSpec` field on `CadEntity` holds primitive kind (`box | cylinder | sphere | cone | wedge`), base elevation `z`, dimensions (`width`, `depth`, `height`, `radius`, `radiusTop`, `segments`), and CSG `operation` (`solid | union | subtract | intersect`).

### 2. `ui/src/autocad/solid3d.ts`
- **Pure mesh builders:** `buildBoxMesh`, `buildCylinderMesh` (supports cones via `radiusTop = 0`), `buildSphereMesh`, `buildWedgeMesh`, `buildExtrudedPolygonMesh` (ear-clipping triangulation), `buildRevolveProfileMesh`, `buildSweepPathMesh`.
- **Analytics:** `computeMeshBBox3D`, `computeMeshSurfaceArea`, `computeMeshVolume`, `computeFaceNormals`, `validateManifoldMesh`.
- **Unit & material helpers:** `convertLengthUnit`, `resolveDefaultEntityHeight`, `getBaseMaterialParams`.
- **Scene compiler:** `compileDocToScene3D(doc, selectedIds?)` outputs `Scene3DReport` (nodes, bounds, center, span, totalVolume, totalSurfaceArea, skippedEntityIds).
- **Hooks for contributors:**
  - `#53` (PBR Materials): call `registerMaterialPreset(name, preset)`.
  - `#51` / `#55` / `#82` (CSG / wall cutouts / 3D annotations): call `registerSolidNodeBuilder(entityType, fn)`.
  - `#54` (BBox HUD): consume `compileDocToScene3D(doc, selectedIds).bounds` / `.span`.
  - `#56` (Revolve & Sweep): wrap `buildRevolveProfileMesh` / `buildSweepPathMesh`.

### 3. `ui/src/autocad/designIR.ts`
- **Validator:** `validateDesignIR(raw)` validates/clamps AI or user JSON into a safe `DesignIR` (with warnings or error list — ready for `#61` auto-repair retry).
- **Dual compilers:** `compileDesignIRTo2D(ir)` and `compileDesignIRTo3D(ir)` keep 2D plans and 3D views synchronized from one structure.
- **Metrics:** `computeDesignIRMetrics(ir)` reports gross/room area, counts, and total 3D solid volume.

### 4. `ui/src/autocad/promptEngine.ts`
- **Classifier:** `classifyDesignPrompt(prompt, fallbackUnits)` detects `2d-plan`, `3d-solid`, or `hybrid`, parses `ft`/`m`/`mm` units, dimensions (`30x20`, `10x6x4`, `r=2 h=8`), material hints, and BHK counts.
- **Offline compiler:** `compilePromptToDesignIR(prompt, fallbackUnits)` generates valid `DesignIR` with zero API keys.
- **Context serializer:** `summarizeDocForAi(doc, maxEntities?)` builds a token-budgeted summary for multi-turn editing (`#59`) and hybrid sketch+prompt flows (`#67`).

### 5. `ui/src/ai/designPipeline.ts`
- **Immutable orchestration:** `runPromptDesignPipeline(request)` NEVER mutates `request.doc`. Always returns `{ proposedEntities, designIR, scene3d, warnings, source, usedFallback, latencyMs }`.
- **Stage hook registry:** `registerPipelinePostProcessor(name, fn)` lets `#61` (validator retry), `#63` (room-adjacency solver), `#64` (auto-furniture), `#65` (auto-annotate), and `#70` (Accept/Reject visual diff card) compose cleanly without bloating `AutoCadWorkbench.tsx`.

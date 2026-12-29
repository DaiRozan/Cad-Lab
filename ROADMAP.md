# Cad-Lab 2026 Roadmap

Ideas are grouped by readiness. Comment on existing issues or open a Feature Request to help shape priorities.

## Shipped (`v7.1.0`)
- [x] **P0 Core:** 2D R-Tree, Delta Undo/Redo (`500` depth), 10-mode OSNAP, PowerTrim, 2-entity Fillet/Chamfer, Offset, Array
- [x] **P1 Interop:** Full DXF R2000 bulge/`BLOCK`/`INSERT`/`ATTRIB`/`HATCH`/`ELLIPSE`/`DIMENSION`, `.pat` compiler, island hatch + Green's moments/MOI
- [x] **P2 UX & Print:** `BLOCKIFY`, `CopyGuided`, `Quad Cursor`, `Mouse Gestures`, CTB/STB plot styles, Paper Space `MVIEW`, Annotative Scale, Batch Publish
- [x] **P3 Signature:** 2D Parametric Constraint Solver + MUC Core, Dynamic Blocks + BOM CSV/Table, Sandboxed JS/LISP-lite console, live XREF manager
- [x] **v7.1:** Offline `Image Tracer` (PNG/JPG → vector walls) + `Activity Insights` Visual DXF Diff overlay
- [x] **OSS Ecosystem:** `CONTRIBUTING.md`, CI workflow, templates, and `cad-lab-core` npm library

## Next Up (Open for Community PRs!)
- [ ] **Expanded Properties Panel (`ISS-20`):** Editable `Transparency`, `LT Scale`, and `Material` inputs in `RightDockPanels.tsx`.
- [ ] **Explicit `SCALE` Factor Input (`ISS-21`):** Replace `dist/3` heuristic with typed numeric factor support in Command Line + Modify bar.
- [ ] **Clean Dead Code & Orphaned Modules (`ISS-18`):** Audit & remove unused `BottomManagers.tsx`.
- [ ] **Custom `.pat` Hatch Library Pack:** Community-contributed CC0/MIT architectural & civil `.pat` patterns (insulation, gravel, tile, herringbone).
- [ ] **DXF Round-Trip Regression Fixture Suite:** Real-world test drawings verified against `ezdxf` in CI.
- [ ] **Electron Desktop Release Workflow:** GitHub Actions matrix to build unsigned/signed installers on tags automatically.

## Longer-Term Research
- [ ] **Optional `.dwg` Read-Only Import:** Evaluate isolated CLI conversion (`LibreDWG` license compatibility check required before bundling).
- [ ] **Desktop 3D B-Rep Bridge:** Wire `cad_sidecar_cpp` / OpenCascade booleans & fillets directly into `CadViewport3D.tsx`.
- [ ] **Internationalization (i18n):** Multi-language UI packs (English, Hindi/Hinglish, Spanish, German, Chinese).
- [ ] **Plugin SDK:** Declarative extension manifest built on top of `cad-lab-core` + `cadScript.ts`.

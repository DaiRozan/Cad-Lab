# Organic Open-Source Growth & Launch Playbook

> **Policy:** Organic, high-signal developer outreach only — zero fake stars, zero spam, zero botted engagement.

---

## 1. Why Developers Star, Fork & Contribute

1. **Instant "Aha!" in 5 seconds:** Clear one-liner, live web link (no signup barrier), screenshots of real drafting features, and `npm install cad-lab-core`.
2. **Real utility before community asks:** Solving genuine pain points (DXF R2000 bulge/hatch/blocks, 2D constraint solver + MUC conflict isolation, offline PNG→vector floor-plan tracing) makes engineers bookmark (`Star`) and reuse (`npm` / `Fork`).
3. **Low-friction first PR:** Working `npm test` in <2s, green CI badge, `CONTRIBUTING.md`, and 5–8 genuinely scoped `good first issue` tickets indexed by `goodfirstissue.dev` & GitHub Explore.
4. **Honest limits & fast maintainer replies:** Acknowledging unsigned `.exe` / no native `.dwg` builds trust on Hacker News and Reddit immediately.

---

## 2. Common Open-Source Limitations (Plan Around Them)

- **Unsigned Windows binaries:** SmartScreen warns users until you obtain an EV/OV cert or sign via SignPath.io (free OSS code signing program!).
- **Maintainer bandwidth:** Keep automated CI (`cad-ci.yml`, `ui-ci.yml`) strict so reviewing PRs stays fast.
- **License boundaries:** Keep MIT-clean code; do not bundle GPL tools (like `LibreDWG`) directly into MIT binaries without explicit legal/license separation.

---

## 3. Ready-to-Post Launch Drafts (Review & Post Yourself)

### A. Show HN (Hacker News)
- **Title:** `Show HN: Cad-Lab 2026 – Offline AutoCAD-style 2D/3D CAD + zero-dep TS engine`
- **URL:** `https://github.com/Niss54/Cad-Lab`
- **Body:**
  > I built Cad-Lab 2026, an MIT-licensed offline Windows CAD workstation (Electron + React + Three.js) and a live web studio (`https://cad-lab-gamma.vercel.app`), plus extracted its zero-dependency TypeScript geometry engine as `cad-lab-core` on npm.
  >
  > Technical bits I'm proud of:
  > - Multi-box 2D R-Tree spatial index (`spatialIndex.ts`) + atomic delta Undo/Redo (`500` depth)
  > - 10-mode OSNAP with AutoTrack guides, drag-sweep PowerTrim, and 2-entity Fillet/Chamfer
  > - Full DXF R2000 (`AC1015`) round-trip (bulge group `42`, `BLOCK`/`INSERT`/`ATTRIB`, `HATCH`, `ELLIPSE`, `DIMENSION`) + `.pat` compiler + island hatching with Green's theorem Area/Centroid/`Ixx`/`Iyy`
  > - Live 2D Levenberg-Marquardt constraint solver with QR-rank DOF & Minimal Unsatisfiable Core (MUC) conflict isolation
  > - Offline Image Tracer (plateau-midpoint Otsu + Zhang-Suen skeleton thinning + ortho-snap merging) and 4-phase visual DXF diff
  >
  > Honest limits: no proprietary `.dwg` reader yet (DXF R2000 + `.cadlab.json`), desktop `.exe` is unsigned (SmartScreen prompt), and 3D view extrudes 2D shapes rather than full OCCT solid booleans inside the JS core. Happy to answer questions on the solver, R-Tree, or DXF edge cases!

### B. Reddit (`r/opensource`, `r/CAD`, `r/typescript`, `r/electronjs`)
- Post **once per relevant subreddit**, tailored to that audience (e.g., `r/typescript` → focus on `cad-lab-core` zero-dep TS engine; `r/CAD` → focus on DXF round-trip, MUC solver, and Image Tracer; `r/opensource` → invite contributors to `good first issue`s). Always disclose you are the author.

### C. Awesome Lists & Directories (Submit Small Clean PRs)
- `awesome-cad` / open-source CAD directories
- `awesome-typescript` (for `cad-lab-core` if accepted)
- `goodfirstissue.dev` / `up-for-grabs.net` (automatically index repos with active `good first issue` labels!)
- **SignPath.io Foundation:** Apply for free OSS Windows code signing to eliminate SmartScreen warnings!

### D. Dev.to / X / LinkedIn Build-in-Public Series
Write 3 short technical deep-dives linking to the repo & npm package:
1. *"How I built a Minimal Unsatisfiable Core (MUC) 2D parametric constraint solver in pure TypeScript"*
2. *"Why naive Otsu thresholding breaks on 2-color floor plans (and the 4-line fix)"*
3. *"DXF R2000 bulge math & island hatching with Green's theorem in the browser"*

# Contributing to Cad-Lab 2026

Thank you for your interest in contributing to **Cad-Lab 2026**! Whether you are fixing a typo, adding a `.pat` hatch pattern, improving DXF R2000 compatibility, writing tests, or building new CAD tools, your contributions are welcome.

- **Live Web App:** https://cad-lab-gamma.vercel.app
- **npm Core Library:** `cad-lab-core` (zero-DOM TypeScript CAD engine)
- **Releases:** https://github.com/Niss54/Cad-Lab/releases
- **Issues & Good First Issues:** https://github.com/Niss54/Cad-Lab/issues

---

## Code of Conduct

This project follows the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md). By participating, you agree to uphold a respectful, welcoming environment.

---

## Repository Map

```text
Cad-Lab/
├── ui/src/autocad/      # AutoCAD-style 2D/3D CAD workstation (React 19 + TS + Three.js)
├── ui/test/             # Node unit tests (P0–P3 + v7.1 Image Tracer & Diff)
├── packages/cad-core/   # Zero-dependency npm package built from pure ui/src/autocad/*.ts
├── desktop/             # Electron 35 + electron-builder Windows installer
├── native/              # Optional Rust (cad_fast_rs) & C++ (cad_sidecar_cpp) engines
├── api/ perf/ collab/   # Optional Python FastAPI platform, DAG cache, collab hub
├── verify/ grammar/     # Deterministic OpenCascade/constraint checks & grammar compiler
└── docs/                # Architecture notes, issue audit, launch & screenshot docs
```

---

## Local Development Setup

### Prerequisites
- **Node.js `22+`** (required for `--experimental-strip-types` test runner) and **npm**
- **Git**
- *(Optional)* **Python `3.12+`** if working on `api/`, `verify/`, `perf/`, `collab/`, or `interop/`

### 1. Fork & Clone
```bash
git clone https://github.com/<your-username>/Cad-Lab.git
cd Cad-Lab
```

### 2. Run the Web CAD Workstation
```bash
cd ui
npm install
npm run dev
# Opens at http://127.0.0.1:5173
```

### 3. Build & Run All Checks Before Opening a PR
```bash
cd ui
npx tsc --noEmit
npx vite build --base=./
npm test
```

### 4. Build the `cad-lab-core` npm Package (if editing pure CAD engines)
```bash
cd packages/cad-core
npm run build
```

### 5. Build the Offline Windows Desktop App (Optional)
```bash
cd desktop
npm install
npm run dist:win
```

### 6. Run Python Verification Tests (if editing Python modules)
```bash
pip install pytest
python -m pytest --noconftest tests/test_verify.py tests/test_interop.py tests/test_perf.py tests/test_collab.py tests/test_native.py -v
```

---

## How to Pick a Task

1. Look for issues labeled [`good first issue`](https://github.com/Niss54/Cad-Lab/labels/good%20first%20issue) or [`help wanted`](https://github.com/Niss54/Cad-Lab/labels/help%20wanted).
2. Comment on the issue so others know you are working on it.
3. For large features or architecture changes, open a Discussion or Issue first to align on design.

---

## Coding Guidelines

- **TypeScript strict mode:** No `any` or unsafe casts; handle `undefined` explicitly.
- **Keep pure math separate from React JSX:** Put geometry, solver, DXF, hatch, and diff logic in `.ts` files under `ui/src/autocad/` so Node tests (`jiti`) and `cad-lab-core` can consume them directly.
- **No `window.prompt()` / `window.alert()`:** Electron blocks native prompts; always use React modal dialogs with `role="dialog"`.
- **Keep the `Home` ribbon uncluttered:** Place specialized tools in `Insert`, `Parametric`, `Manage`, `Collaborate`, or `Express Tools`.
- **Clean-room engineering only:** Do not paste or reverse-engineer proprietary CAD binaries or copyrighted `.pat` files.
- **Keep commits focused:** One logical change per PR using Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).

---

## Pull Request Checklist

- [ ] Linked to a related Issue (e.g., `Fixes #12`).
- [ ] `npx tsc --noEmit`, `npx vite build --base=./`, and `npm test` pass cleanly.
- [ ] New pure CAD features include unit tests in `ui/test/`.
- [ ] UI changes include a screenshot (or short description) at `1440×900`.
- [ ] No secrets, `.env` files, or build outputs (`dist/`, `release/`, `node_modules/`) committed.

Thank you for helping make open-source CAD faster, smarter, and accessible to everyone!

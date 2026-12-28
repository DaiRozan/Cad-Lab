# Cad-Lab 2026 — Full Project Issues Audit (`v6.2.0`)

**Date:** 2026-12-27  
**Audited Scope:** `ui/src/`, `ui/api/auth/`, `desktop/`, `api/`, `perf/`, `collab/`, `interop/`, `verify/`, `grammar/`, `checks/`, `agents/`, `search/`, `scripts/`, `vercel.json`, `ui/vercel.json`, `install.cmd`, `install.ps1`, `README.md`, `LICENSE`.

> **Automated Baseline Checks Passed:**
> - `ui/`: `npx tsc --noEmit` → `EXIT 0` (0 TypeScript errors)
> - `desktop/*.cjs`: `node --check` → `EXIT 0` (`main.cjs`, `preload.cjs`, `updater.cjs`)
> - `ui/api/auth/*.js`: `node --check` → `EXIT 0` (5/5 functions)
> - Python codebase: `ast.parse` on **192 `.py` files** → **0 syntax errors**

---

## Summary Table

| ID | Severity | Area | Short Summary | Status |
| :--- | :--- | :--- | :--- | :--- |
| ISS-01 | **CRITICAL** | Desktop / Electron | `window.prompt()` breaks `Text`, `Leader`, `AI`, `+ New Layer`, and `DimStyle → New...` inside Electron `.exe` | Open |
| ISS-02 | **CRITICAL** | Security / XSS | `dangerouslySetInnerHTML` renders unsanitized `color`/numeric SVG attributes in `Plot - Model` preview | Open |
| ISS-03 | **HIGH** | Desktop / Security | Electron `ai:request` IPC proxies arbitrary `http://` / `https://` URLs (local SSRF surface if renderer is compromised) | Open |
| ISS-04 | **HIGH** | CAD Rendering | `Hatch & Gradient` `Angle`, `Scale`, and `color2` are stored on entity but ignored on the main 2D canvas | Open |
| ISS-05 | **HIGH** | CAD Transforms | `rotateEntity` converts `rect` to `polyline`, dropping hatch fill; `rotate`/`mirror` miss `leader`, `angular_dim`, `revcloud` | Open |
| ISS-06 | **HIGH** | CAD Layers | Deleting a layer leaves entities with orphaned `layerId`, silently hiding them from canvas | Open |
| ISS-07 | **HIGH** | Legal / License | GitHub repo is **PUBLIC + MIT License**, which contradicts `LegalPage.tsx` anti-cloning / anti-reverse-engineering clauses | Open |
| ISS-08 | **HIGH** | Web / 3D Viewer | Switching to `Design` in headless/low-WebGL environments triggers `getMaxAnisotropy` crash in `Viewer3D.tsx` | Open |
| ISS-09 | **MEDIUM** | DXF Interop | `exportDocToDxf` omits `ellipse`, `polygon`, `leader`, `table`, `revcloud`, `angular_dim`, and hatch fills | Open |
| ISS-10 | **MEDIUM** | DXF Interop | `importDxfText` only parses `LINE`, `CIRCLE`, `TEXT`, `LWPOLYLINE` (skips `ARC`, `POINT`, `DIMENSION`, `MTEXT`, `INSERT`, `HATCH`) | Open |
| ISS-11 | **MEDIUM** | Dev Network / Config | Hardcoded dead venue IP `http://169.233.72.176:8080` in `ui/src/backend.ts` + scripts causes timeouts in dev mode | Open |
| ISS-12 | **MEDIUM** | Static Assets | Missing `ui/public/static/twins.json` causes 404/aborted network request on every load | Open |
| ISS-13 | **MEDIUM** | Security / Headers | Root `vercel.json` lacks security headers (`X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`) present in `ui/vercel.json` | Open |
| ISS-14 | **MEDIUM** | React / Console | Missing `key` prop in `VIEWS.map()` inside `ui/src/App.tsx:938` triggers React console warning on every render | Open |
| ISS-15 | **MEDIUM** | Desktop Packaging | Unsigned Windows installer + no custom `.ico` icon (`signAndEditExecutable: false`) triggers SmartScreen warning & default Electron icon | Open |
| ISS-16 | **MEDIUM** | Desktop / Native | Bundled `cad_fast_rs.exe` and `cad_sidecar.exe` are checked for existence only — never invoked by `AutoCadWorkbench.tsx` | Open |
| ISS-17 | **LOW** | Version Drift | Version `6.2.0` is duplicated across 4 files; `README.md` still shows `v6.0.0` badge & `.exe` link; `ui/package.json` still says `caliper-ui` `0.1.0` | Open |
| ISS-18 | **LOW** | Dead Code | `ui/src/autocad/BottomManagers.tsx` is unused/orphaned after v4.0.0 layout migration | Open |
| ISS-19 | **LOW** | Upstream Branding | `api/main.py:62` still has `title="Caliper"`, `scripts/talk_agent.py:43` references `caliper-olive.vercel.app` | Open |
| ISS-20 | **LOW** | UX / Properties | `Properties` panel lacks editable `Transparency`, `Linetype scale` (hardcoded `1.0000`), and `Material` (`ByLayer`) | Open |
| ISS-21 | **LOW** | UX / Scale & Auth | `SCALE` tool uses hardcoded `dist/3` factor; `GOOGLE_CLIENT_SECRET` rotation reminder + Test Users list | Open |

---

## Detailed Issues

### ISS-01 — `window.prompt()` Silently Breaks Core Tools in Electron Desktop App
- **Severity:** CRITICAL
- **Category:** Desktop / Functionality Bug
- **Files:**
  - `ui/src/autocad/AutoCadWorkbench.tsx:626` (`Text` tool)
  - `ui/src/autocad/AutoCadWorkbench.tsx:722` (`Leader` tool)
  - `ui/src/autocad/AutoCadWorkbench.tsx:818` (`AI` quick button)
  - `ui/src/autocad/CadDialogs.tsx:259` (`Dimension Style Manager → New...`)
  - `ui/src/autocad/RightDockPanels.tsx:191` (`Layers → + New Layer`)
- **Kya issue aa rha hai:** Electron `.exe` app ke andar `Text`, `Leader`, `AI`, `+ New Layer`, aur `DimStyle → New...` buttons click karne par input dialog nahi khulta / feature silently fail ho jaata hai.
- **Kaise aa rha hai:** Electron security model native `window.prompt()` ko support nahi karta (Chromium Electron builds mein `window.prompt()` disabled hota hai aur `null` / unsupported error deta hai). Web browser mein chal jaata hai, isliye web testing mein chhup gaya.
- **Kaise sahi kra jaaega:** Ek reusable in-app React `<InputDialog />` component (modal/popover with auto-focused `<input>`, `OK`/`Cancel`, `Enter`/`Esc`) bana kar in paanchon `window.prompt()` calls ko replace karna hoga.

---

### ISS-02 — Potential SVG XSS via `dangerouslySetInnerHTML` in Plot Preview
- **Severity:** CRITICAL
- **Category:** Security
- **Files:**
  - `ui/src/autocad/AutoCadWorkbench.tsx:1715`
  - `ui/src/autocad/dxfIO.ts:115-205`
- **Kya issue aa rha hai:** `Plot - Model` modal `exportDocToSvg(doc)` ke raw HTML/SVG string ko `dangerouslySetInnerHTML` ke through inject karta hai.
- **Kaise aa rha hai:** Text content `escXml()` se escape hota hai, lekin `e.color` (`resolveColor`), `e.x`/`y`/`w`/`h`/`r`, aur `blockName` SVG attributes mein directly interpolate hote hain. Agar koi user untrusted `.cadlab.json` ya `.dxf` file open kare jisme `"color": "\" onload=\"alert(1)"` jaisa payload ho, to Plot modal khulte hi script inject ho sakti hai.
- **Kaise sahi kra jaaega:** `dxfIO.ts` mein `escXml` ko har string attribute par lagao, `resolveColor()` ko strict regex `/^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})$/` se validate karo, numeric values ko `Number.isFinite(n) ? n : 0` se sanitize karo — aur best fix: SVG string ko `<img src="data:image/svg+xml;charset=utf-8,..." />` ya Blob URL ke andar render karo (browser SVG-in-`<img>` mein scripts execute nahi karta).

---

### ISS-03 — Unrestricted `ai:request` Proxy in Electron Main Process
- **Severity:** HIGH
- **Category:** Desktop / Security
- **Files:**
  - `desktop/main.cjs:168-198`
- **Kya issue aa rha hai:** Electron `ai:request` IPC handler renderer se aane wale kisi bhi `http://` ya `https://` URL ko forward kar deta hai (response size limit bhi nahi hai).
- **Kaise aa rha hai:** `target.protocol !== 'https:' && target.protocol !== 'http:'` check sirf protocol restrict karta hai — agar kisi bug/XSS se renderer compromise ho jaye to woh local network services (`127.0.0.1`, `169.254.169.254` metadata, etc.) ko probe kar sakta hai ya giant response memory mein load kar sakta hai.
- **Kaise sahi kra jaaega:**
  1. Cloud metadata IPs (`169.254.*`) aur private RFC1918 ranges (except explicit localhost ports like Ollama `11434`, LM Studio `1234`) block karo.
  2. Response body ko cap karo (e.g., max `2 MB`).
  3. Only `/chat/completions` aur `/models` path suffixes allow karo.

---

### ISS-04 — Hatch `Angle`, `Scale`, and `Gradient End Color` Ignored on Main Canvas
- **Severity:** HIGH
- **Category:** CAD Rendering Bug
- **Files:**
  - `ui/src/autocad/AutoCadWorkbench.tsx:1400-1435` (static `<pattern>` defs)
  - `ui/src/autocad/AutoCadWorkbench.tsx:1728` (saves `hatchAngle`, `hatchScale`, `hatchColor`, `hatchColor2`)
- **Kya issue aa rha hai:** `Hatch and Gradient` dialog mein user `Angle`, `Scale`, `Color`, aur `End Color` customize karta hai, lekin OK click karne par main 2D canvas par hamesha default fixed angle (`45°`), fixed scale (`1.0`), aur default cyan-blue colors hi dikhte hain.
- **Kaise aa rha hai:** Main `<svg>` ke `<defs>` mein static global patterns (`id="hatch-ansi31"`, `id="hatch-gradient"`) define hain; entity render loop `e.hatchAngle`, `e.hatchScale`, `e.hatchColor`, aur `e.hatchColor2` ko read karke per-entity `<pattern>` / `<linearGradient>` generate nahi karta.
- **Kaise sahi kra jaaega:** Har hatched entity ke `e.id` ke saath dynamic `<pattern id="hp-${e.id}" patternTransform="rotate(${e.hatchAngle})" ...>` / `<linearGradient id="hg-${e.id}">` render karo (dxf/svg export mein bhi sync karo).

---

### ISS-05 — `rotateEntity` Drops Hatches & `rotate`/`mirror` Skip New Entity Types
- **Severity:** HIGH
- **Category:** CAD Geometry Bug
- **Files:**
  - `ui/src/autocad/geometry.ts:328-402`
- **Kya issue aa rha hai:**
  - Hatched `rect` ko rotate karne par uska hatch gayab ho jaata hai.
  - `leader`, `angular_dim`, aur `revcloud` ko rotate/mirror karne par woh toot ya misalign ho jaate hain.
  - `mirrorEntity` kisi `block` (jaise `Door`, `Sofa`) ki orientation/rotation flip nahi karta.
- **Kaise aa rha hai:**
  - `rotateEntity` line 340 `rect` ko `polyline` mein convert kar deta hai, aur canvas sirf `rect` par `hatchPattern` fill lagata hai.
  - `rotateEntity` / `mirrorEntity` sirf `line`/`dimension`/`rect`/`points` handle karte hain — `leader`, `angular_dim` (`x3`/`y3`), aur `revcloud` missed hain.
- **Kaise sahi kra jaaega:**
  - `polyline` rendering par bhi `hatchPattern` fill support add karo (closed polylines).
  - `rotateEntity` aur `mirrorEntity` mein `leader` (`x,y,x2,y2`), `angular_dim` (`x,y,x2,y2,x3,y3`), `revcloud` (bounding corner transform), aur `block` angle reflection implement karo.

---

### ISS-06 — Deleting a Layer Leaves Orphaned Hidden Entities
- **Severity:** HIGH
- **Category:** CAD Data Integrity Bug
- **Files:**
  - `ui/src/autocad/AutoCadWorkbench.tsx` (`onDeleteLayer` handler inside `<RightDockPanels />`)
- **Kya issue aa rha hai:** Agar user kisi layer ko delete kare jis par objects draw hain, to woh objects silently canvas se gayab ho jaate hain (na dikhte hain, na select hote hain, phir bhi `doc.entities` aur `CHECK` count mein ginte rehte hain).
- **Kaise aa rha hai:** `onDeleteLayer` sirf `d.layers.filter(...)` karta hai; us layer ke `e.layerId` ko layer `'0'` par reassign (ya delete warning) nahi karta.
- **Kaise sahi kra jaaega:** Real AutoCAD ki tarah ya to **non-empty layer delete block** karke warning log karo (`Cannot delete layer with N objects`), ya optional **move entities to layer `0`** karo (`entities.map(e => e.layerId === layerId ? { ...e, layerId: '0' } : e)`).

---

### ISS-07 — Public `MIT` License Contradicts `LegalPage.tsx` Anti-Cloning Terms
- **Severity:** HIGH
- **Category:** Legal / IP Consistency
- **Files:**
  - `LICENSE` (`MIT License, Copyright (c) 2026 niss`)
  - `ui/src/stitch/LegalPage.tsx:40-82, 267-283`
  - GitHub Repo Visibility: `PUBLIC` (`Niss54/Cad-Lab`)
- **Kya issue aa rha hai:** Website `/terms` aur `/acceptable-use` pages strictly prohibit cloning, reverse engineering, aur UI extraction — lekin GitHub repo **PUBLIC** hai aur root `LICENSE` **MIT** hai (jo legally kisi ko bhi copy, modify, aur sell karne ki permission deta hai!).
- **Kaise aa rha hai:** Repo pehle MIT open-source setup hua tha aur baad mein hosted website ke liye proprietary-style Terms likhe gaye bina license/visibility align kiye.
- **Kaise sahi kra jaaega:** Decision lo: (a) Agar proprietary product rakhna hai to repo ko **Private** karo (releases public alag repo mein rakh sakte ho) aur proprietary license add karo; (b) Agar open-source rakhna hai to `LegalPage.tsx` mein clearly clarify karo ki Terms sirf **hosted service/trademark** par apply hote hain, jabki open-source repo MIT licensed hai.

---

### ISS-08 — `Viewer3D.tsx` `getMaxAnisotropy` Crash in Low-WebGL / Headless Contexts
- **Severity:** HIGH
- **Category:** Web 3D Runtime Error
- **Files:**
  - `ui/src/components/Viewer3D.tsx` (triggered when switching top-nav to `Design` view)
- **Kya issue aa rha hai:** Browser verification (v6.2.0) mein jab `CAD` se `Design` route par switch hua, `@react-three/drei` `<CanvasImpl>` ne `TypeError: Cannot read properties of undefined (reading 'getMaxAnisotropy')` throw kiya.
- **Kaise aa rha hai:** Headless ya WebGL-context-lost GPU environment mein Three.js renderer `capabilities` initialize hone se pehle ya lost context ke saath `Environment`/texture anisotropy read karta hai, aur `<Canvas>` ke around WebGL context error boundary/fallback missing ya late trigger hota hai.
- **Kaise sahi kra jaaega:** `Viewer3D.tsx` mein `webglcontextlost` listener + `SceneBoundary` wrap add karo aur WebGL support check (`gl.getContext()`) ke baad hi texture anisotropy properties set karo.

---

### ISS-09 — `exportDocToDxf` Skips Several v4–v6 Entity Types
- **Severity:** MEDIUM
- **Category:** DXF Interoperability
- **Files:**
  - `ui/src/autocad/dxfIO.ts:58-92`
- **Kya issue aa rha hai:** Exported `.dxf` file AutoCAD/LibreCAD mein kholne par `ellipse`, `polygon`, `leader`, `table`, `revcloud`, `angular_dim`, aur hatch patterns missing rehte hain.
- **Kaise aa rha hai:** `exportDocToDxf` sirf `line`, `rect`, `polyline`/`spline`/`hatch`, `circle`, `arc`, `text`, `point`, `dimension`, aur `block` (text placeholder) serialize karta hai.
- **Kaise sahi kra jaaega:** DXF R2000 entities add karo: `ELLIPSE` (code 10/11/40), `LWPOLYLINE` for `polygon`/`revcloud`, `LEADER`+`TEXT` for `leader`, `ANGULAR` rays+`TEXT`, aur `HATCH` boundary entities (plus real `BLOCK`/`INSERT` definitions).

---

### ISS-10 — `importDxfText` Only Parses 4 Basic DXF Entity Types
- **Severity:** MEDIUM
- **Category:** DXF Interoperability
- **Files:**
  - `ui/src/autocad/dxfIO.ts:245-275`
- **Kya issue aa rha hai:** Bahar ke AutoCAD/LibreCAD `.dxf` files import karne par arcs, points, ellipses, splines, mtext, dimensions, blocks, aur hatches gayab ho jaate hain.
- **Kaise aa rha hai:** Importer loop mein sirf `LINE`, `CIRCLE`, `TEXT`, aur `LWPOLYLINE` branches likhe gaye hain.
- **Kaise sahi kra jaaega:** `ARC`, `POINT`, `MTEXT`, `ELLIPSE`, `SPLINE`, `INSERT`, aur `DIMENSION` parsing add karo (ya Rust/C++ native parser / Python `ezdxf` sidecar hook karo desktop/cloud par!).

---

### ISS-11 — Hardcoded Dead Venue IP `169.233.72.176:8080`
- **Severity:** MEDIUM
- **Category:** Configuration / Console Errors
- **Files:**
  - `ui/src/backend.ts:5`
  - `scripts/export_static.py:7, 123`
  - `scripts/talk_agent.py:43`
- **Kya issue aa rha hai:** Local dev mode (`http://127.0.0.1:5173`) mein har page load par `GET http://169.233.72.176:8080/status` aur `/voice/status` timeout (`ERR_CONNECTION_TIMED_OUT`) hote hain.
- **Kaise aa rha hai:** Purane hackathon venue GX10 server ka IP `import.meta.env.DEV` fallback ke roop mein hardcoded reh gaya hai.
- **Kaise sahi kra jaaega:** Dev fallback ko `http://127.0.0.1:8080` ya `window.location.origin` (or Vite proxy + `VITE_API_URL` env variable) par switch karo, aur `scripts/` mein env variable read karo.

---

### ISS-12 — Missing `ui/public/static/twins.json`
- **Severity:** MEDIUM
- **Category:** Missing Static Asset
- **Files:**
  - `ui/public/static/` (missing `twins.json`)
- **Kya issue aa rha hai:** Browser dev session mein `GET http://127.0.0.1:5173/static/twins.json` fail hota hai jab local API band hoti hai.
- **Kaise aa rha hai:** Static build script (`node scripts/build_static_data.mjs`) sirf Vercel `buildCommand` mein chalti hai; local repo checkout mein `ui/public/static/twins.json` generated/present nahi hai.
- **Kaise sahi kra jaaega:** `ui/package.json` ke `"dev"` script mein `predev` hook add karo (`node scripts/build_static_data.mjs && vite`) ya graceful empty fallback return karo jab replay file na ho.

---

### ISS-13 — Root `vercel.json` Missing Security Headers & Diverges From `ui/vercel.json`
- **Severity:** MEDIUM
- **Category:** Deployment / Security Config
- **Files:**
  - `vercel.json` (root multi-service config)
  - `ui/vercel.json` (standalone frontend config)
- **Kya issue aa rha hai:** Root `vercel.json` mein `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, aur `Permissions-Policy` headers missing hain. Do alag `vercel.json` configs hone se confusion/drift ka risk hai.
- **Kaise sahi kra jaaega:** Same security headers root `vercel.json` mein bhi add karo (ya document karo ki sirf `ui/vercel.json` active production config hai).

---

### ISS-14 — Missing React `key` Prop in `VIEWS.map()`
- **Severity:** MEDIUM
- **Category:** React Warning / Reconciliation
- **Files:**
  - `ui/src/App.tsx:938-948`
- **Kya issue aa rha hai:** Har page load par console mein React error aata hai: `Each child in a list should have a unique "key" prop... Check the render method of App.`
- **Kaise aa rha hai:** `{VIEWS.map((v) => tab(...))}` ek helper function call karta hai bina `key={v.id}` ke return element par.
- **Kaise sahi kra jaaega:** `tab(...)` helper mein `key` parameter pass karo ya `<Fragment key={v.id}>{tab(...)}</Fragment>` wrap karo.

---

### ISS-15 — Unsigned Windows Installer & Missing App Icon
- **Severity:** MEDIUM
- **Category:** Desktop Packaging / Trust
- **Files:**
  - `desktop/package.json` (`"signAndEditExecutable": false`, no `icon`)
- **Kya issue aa rha hai:** Installer default Electron atom icon dikhata hai aur pehli baar run karne par Windows SmartScreen `"Unknown publisher"` warning aati hai.
- **Kaise aa rha hai:** Code-signing certificate aur custom `build/icon.ico` configure nahi hai; `signAndEditExecutable: false` Windows `winCodeSign` symlink error avoid karne ke liye set hai.
- **Kaise sahi kra jaaega:** Custom `desktop/build/icon.ico` add karke `signExecutable: false` use karo (sirf signing skip hogi, icon aur app metadata apply rahenge!). Production public distribution ke liye EV/OV code-signing certificate ya Azure Trusted Signing use karo.

---

### ISS-16 — Bundled `cad_fast_rs.exe` and `cad_sidecar.exe` Are Not Wired Into Workbench
- **Severity:** MEDIUM
- **Category:** Desktop Architecture / Performance
- **Files:**
  - `desktop/main.cjs:118-123` (`cad:native-info`)
  - `ui/src/autocad/AutoCadWorkbench.tsx` (shows green `Rust + C++ Native` badge)
- **Kya issue aa rha hai:** Green `Rust + C++ Native` badge dikhta hai, par 2D/3D workbench actually dono binaries ko kabhi execute nahi karta (wo sirf Python `perf/native.py` ke through CLI se call hote hain).
- **Kaise sahi kra jaaega:** Ya to badge ko honestly `"Native Binaries Bundled"` label karo, ya Electron IPC (`cad:parse-stl`, `cad:hash-mesh`) add karke real STL/mesh import & duplicate check ko `cad_fast_rs.exe` / `cad_sidecar.exe` se run karo.

---

### ISS-17 — Version Drift Across 5 Files (`README.md`, `ui/package.json`, Scripts)
- **Severity:** LOW
- **Category:** Release Maintenance
- **Files:**
  - `README.md:9, 14, 146` (still references **`v6.0.0`** badge & `v6.0.0` `.exe` link!)
  - `ui/package.json:2, 4` (`"name": "caliper-ui"`, `"version": "0.1.0"`)
  - `desktop/package.json:4`, `desktop/preload.cjs:5`, `ui/src/autocad/UpdateButton.tsx:27`, `install.ps1:13`, `install.cmd:5` (5 separate `'6.2.0'` strings)
- **Kya issue aa rha hai:** README users ko `v6.0.0` `.exe` download link dikha raha hai jabki latest release `v6.2.0` hai, aur future bumps par koi ek file miss ho jaane ka high chance hai.
- **Kaise sahi kra jaaega:** Ek tiny `scripts/bump_version.mjs <ver>` helper banao jo saari files ek saath sync kare, aur `README.md` link ko `https://github.com/Niss54/Cad-Lab/releases/latest` par point karo.

---

### ISS-18 — Dead / Orphaned Component `BottomManagers.tsx`
- **Severity:** LOW
- **Category:** Code Hygiene
- **Files:**
  - `ui/src/autocad/BottomManagers.tsx` (0 imports anywhere in `ui/src/`)
- **Kya issue aa rha hai:** v4.0.0 layout migration ke baad ye purana 5-panel dock component codebase mein unused pada hai.
- **Kaise sahi kra jaaega:** Ya to workspace switcher mein `"Classic 5-Dock"` option se wire karo, ya safely delete kar do.

---

### ISS-19 — Leftover Upstream `Caliper` Branding Strings
- **Severity:** LOW
- **Category:** Branding Consistency
- **Files:**
  - `api/main.py:62` (`app = FastAPI(title="Caliper", ...)`)
  - `ui/package.json:2` (`"name": "caliper-ui"`)
  - `scripts/talk_agent.py:43` (`"caliper-olive.vercel.app"`)
- **Kya issue aa rha hai:** FastAPI Swagger UI (`/docs`) mein title `"Caliper"` dikhta hai aur `talk_agent.py` purana URL allowlist karta hai.
- **Kaise sahi kra jaaega:** In strings ko `"Cad-Lab"` / `"cad-lab-gamma.vercel.app"` se update karo.

---

### ISS-20 — Non-Editable Fields in `Properties` Panel
- **Severity:** LOW
- **Category:** CAD UX Completeness
- **Files:**
  - `ui/src/autocad/RightDockPanels.tsx`
- **Kya issue aa rha hai:** `LT Scale` (`1.0000`) aur `Material` (`ByLayer`) read-only static text hain, aur `Transparency` slider absent hai.
- **Kaise sahi kra jaaega:** `CadEntity` mein `ltScale?: number` add karo aur `Transparency` (`0–90%`) + `LT Scale` + `Material` dropdowns ko editable wire karo.

---

### ISS-21 — `SCALE` Factor UX & Google OAuth Secret Rotation
- **Severity:** LOW
- **Category:** UX & Ops Security
- **Files:**
  - `ui/src/autocad/AutoCadWorkbench.tsx` (`scale` tool uses `dist / 3`)
  - Vercel Env / Google Cloud OAuth Client (`GOOGLE_CLIENT_SECRET`)
- **Kya issue aa rha hai:**
  - `SCALE` drag factor `dist / 3` intuitively unclear hota hai (user ko exact factor e.g. `1.5` prompt/input nahi milta unless typing direct distance).
  - `GOOGLE_CLIENT_SECRET` pehle screenshot mein share hua tha — security hygiene ke liye rotate karna baki hai (aur Google Auth Platform → Audience → Test users mein test emails verify karein).
- **Kaise sahi kra jaaega:** `SCALE` mein dynamic HUD factor (`×1.50`) + Command Line numeric factor input (`s` -> select -> `1.5` + Enter) add karo; Google Cloud Console mein secret rotate karke Vercel env update karo.

---

## Recommended Fix Priority Waves

1. **Wave 1 (Critical Desktop & Security — Must Fix First):** `ISS-01` (replace `window.prompt`), `ISS-02` (SVG XSS hardening), `ISS-03` (`ai:request` SSRF/size guard).
2. **Wave 2 (Core CAD Correctness):** `ISS-04` (live Hatch angle/scale/color2), `ISS-05` (`rotate`/`mirror` preserving hatches & new entity types), `ISS-06` (safe layer delete), `ISS-08` (`Viewer3D` WebGL context guard).
3. **Wave 3 (Interop, Config & Packaging):** `ISS-09`/`ISS-10` (DXF import/export expansion), `ISS-11`/`ISS-12` (remove dead venue IP + `twins.json` dev hook), `ISS-13` (`vercel.json` headers), `ISS-14` (React `key`), `ISS-15` (custom `.ico` + `signExecutable: false`), `ISS-16` (wire or relabel native binaries).
4. **Wave 4 (Legal, Cleanup & Polish):** `ISS-07` (align `LICENSE` vs `LegalPage.tsx`), `ISS-17` (sync `README.md` + version bump script), `ISS-18`–`ISS-21`.

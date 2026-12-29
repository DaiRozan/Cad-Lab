# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :---: |
| `7.x` (latest) | Yes |
| `6.x` | No — please upgrade to `7.1.0+` |
| `< 6.0` | No |

---

## Reporting a Vulnerability

**Please do NOT open a public GitHub issue for security vulnerabilities.**

Use GitHub's **Private Vulnerability Reporting** under the repository **Security** tab:
https://github.com/Niss54/Cad-Lab/security/advisories/new

Include:
1. Affected component (`ui/src/autocad/cadScript.ts`, `desktop/main.cjs`, `desktop/updater.cjs`, `api/`, etc.).
2. Minimal reproduction steps or proof of concept.
3. Expected vs actual security impact.

Maintainers aim to acknowledge valid reports within **72 hours** and coordinate a fix before public disclosure.

---

## Security Architecture Notes

- **Macro & AutoLISP-lite Sandbox (`cadScript.ts`):** User JS macros shadow `window`, `document`, `fetch`, `localStorage`, `globalThis`, `self`, `XMLHttpRequest`, and `WebSocket` and enforce `MAX_OPS = 500`. AutoLISP-lite runs a pure parser/evaluator with zero JS `eval`. *(Treat untrusted third-party JS scripts cautiously: in-browser JS execution is defense-in-depth, not a kernel VM.)*
- **Electron Desktop (`desktop/main.cjs`):** Runs with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`. All GitHub Release auto-updates verify **HTTPS allowlisted hosts** and **SHA-256 checksums**.
- **AI Provider Keys:** API keys entered inside the `AI Key` modal stay strictly local in the user's browser/app storage and are never sent to Cad-Lab servers.
- **Unsigned Windows Installer:** Releases are currently built without a paid code-signing certificate; always verify the published SHA-256 hash before launching downloaded `.exe` binaries.

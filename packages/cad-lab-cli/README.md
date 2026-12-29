# `cad-lab`

One-command Windows installer for **[Cad-Lab 2026](https://github.com/Niss54/Cad-Lab)** — offline AutoCAD-style 2D/3D CAD workstation.

## Install Cad-Lab 2026 on Windows

Run this single command in **PowerShell**, **CMD**, or **Git Bash**:

```bash
npx cad-lab
```

Or install globally:

```bash
npm install -g cad-lab
cad-lab
```

### What It Does
1. Checks the latest GitHub Release from `Niss54/Cad-Lab` (IPv4-first HTTPS, strict host allowlist).
2. Downloads `Cad-Lab.2026.Setup.<version>.exe` into `%TEMP%` with a live progress bar.
3. **Verifies SHA-256** against the GitHub Release digest (discards the file if tampered/corrupted).
4. Launches the Windows NSIS setup wizard.

### Options
```bash
npx cad-lab --silent      # Unattended silent install (/S)
npx cad-lab --no-launch   # Download & verify only (save to %TEMP%)
npx cad-lab --dry-run     # Check latest version & SHA-256 without downloading
npx cad-lab --info        # Show latest release, web URL & npm core info
npx cad-lab --help        # Show help
```

> **Note:** Unsigned Windows build — if SmartScreen appears on first run, click *"More info" → "Run anyway"*. On macOS/Linux, use the live web app at **[cad-lab-gamma.vercel.app](https://cad-lab-gamma.vercel.app)** or install the cross-platform TypeScript engine with `npm install cad-lab-core`.

## Links
- **Live Web App:** https://cad-lab-gamma.vercel.app
- **Core TS Engine:** https://www.npmjs.com/package/cad-lab-core
- **GitHub & Releases:** https://github.com/Niss54/Cad-Lab

## License
MIT © 2026 Nissh Maurya (`Niss54`)

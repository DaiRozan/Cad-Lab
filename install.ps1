# Cad-Lab 2026 — One-Command Windows Installer (PowerShell)
# Usage:
#   irm https://raw.githubusercontent.com/Niss54/Cad-Lab/main/install.ps1 | iex
#
# What it does:
#   1. Tries to download the pre-built Windows NSIS installer from the latest GitHub Release (v6.0.0).
#   2. If no release asset is published yet, clones https://github.com/Niss54/Cad-Lab.git,
#      installs ui/ + desktop/ dependencies, builds the desktop UI, and builds the local installer.

$ErrorActionPreference = 'Stop'
$Repo = 'Niss54/Cad-Lab'
$Version = '6.1.0'
$AssetName = "Cad-Lab.2026.Setup.$Version.exe"
$LocalBuiltName = "Cad-Lab 2026 Setup $Version.exe"
$ReleaseUrl = "https://github.com/$Repo/releases/download/v$Version/$AssetName"
$TempExe = Join-Path $env:TEMP "Cad-Lab-2026-Setup-$Version.exe"

Write-Host ""
Write-Host "=== Cad-Lab 2026 Installer (v$Version) ===" -ForegroundColor Cyan

# Attempt 1: Download official GitHub Release installer
try {
  Write-Host "Checking GitHub Release asset..." -ForegroundColor Gray
  $head = Invoke-WebRequest -Uri $ReleaseUrl -Method Head -UseBasicParsing -ErrorAction Stop
  if ($head.StatusCode -eq 200) {
    Write-Host "Downloading $AssetName ..." -ForegroundColor Green
    Invoke-WebRequest -Uri $ReleaseUrl -OutFile $TempExe -UseBasicParsing
    Write-Host "Launching installer: $TempExe" -ForegroundColor Green
    Start-Process -FilePath $TempExe
    Write-Host "Note: Unsigned build - if SmartScreen appears, click 'More info' -> 'Run anyway'." -ForegroundColor Yellow
    return
  }
} catch {
  Write-Host "No pre-built release binary found yet. Falling back to source build..." -ForegroundColor Yellow
}

# Attempt 2: Clone & build locally (requires git + Node.js >= 20)
foreach ($cmd in @('git', 'node', 'npm')) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
    throw "Required tool '$cmd' is missing. Install Git and Node.js 20+ and re-run this script."
  }
}

$InstallDir = Join-Path $env:USERPROFILE 'Cad-Lab'
if (Test-Path (Join-Path $InstallDir '.git')) {
  Write-Host "Updating existing repo at $InstallDir ..." -ForegroundColor Gray
  git -C $InstallDir pull origin main
} else {
  Write-Host "Cloning $Repo into $InstallDir ..." -ForegroundColor Green
  git clone "https://github.com/$Repo.git" $InstallDir
}

Write-Host "Installing UI dependencies & building production bundle (--base=./)..." -ForegroundColor Cyan
Push-Location (Join-Path $InstallDir 'ui')
npm install --no-audit --no-fund
npx vite build --base=./
Pop-Location

Write-Host "Installing Electron desktop dependencies & building Windows app..." -ForegroundColor Cyan
Push-Location (Join-Path $InstallDir 'desktop')
npm install --no-audit --no-fund
npm run dist:win
$ExePath = Join-Path $InstallDir "desktop\release\$LocalBuiltName"
Pop-Location

if (Test-Path $ExePath) {
  Write-Host "Built installer: $ExePath" -ForegroundColor Green
  Start-Process -FilePath $ExePath
} else {
  Write-Host "Build completed. Check $InstallDir\desktop\release\" -ForegroundColor Yellow
}

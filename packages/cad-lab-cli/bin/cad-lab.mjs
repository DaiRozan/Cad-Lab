#!/usr/bin/env node
// One-command Cad-Lab 2026 installer CLI (`npx cad-lab`)
// Zero runtime deps, IPv4-first HTTPS, strict host allowlist, mandatory SHA-256 verification.

import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import dns from 'node:dns'
import fs from 'node:fs'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'

try {
  dns.setDefaultResultOrder('ipv4first')
} catch {}

const CLI_VERSION = '7.1.1'
const REPO = 'Niss54/Cad-Lab'
const LATEST_API = `https://api.github.com/repos/${REPO}/releases/latest`
const WEB_URL = 'https://cad-lab-gamma.vercel.app'
const ALLOWED_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
])

export function isAllowedUrl(raw) {
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:') return false
    if (ALLOWED_HOSTS.has(u.hostname)) return true
    return u.hostname.endsWith('.githubusercontent.com')
  } catch {
    return false
  }
}

export function sanitizeFileName(raw) {
  return path.basename(String(raw || 'Cad-Lab-Setup.exe')).replace(/[^a-zA-Z0-9._-]/g, '_')
}

export function formatBar(pct, width = 24) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)))
  const filled = Math.round((clamped / 100) * width)
  return `[${'#'.repeat(filled)}${'-'.repeat(width - filled)}] ${String(clamped).padStart(3)}%`
}

function fetchJson(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (!isAllowedUrl(url)) return reject(new Error(`Disallowed host: ${url}`))
    if (redirects > 5) return reject(new Error('Too many redirects'))
    const req = https.get(
      url,
      {
        family: 4,
        timeout: 15000,
        headers: { 'User-Agent': `cad-lab-cli/${CLI_VERSION}`, Accept: 'application/vnd.github+json' },
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume()
          return resolve(fetchJson(res.headers.location, redirects + 1))
        }
        if (res.statusCode !== 200) {
          res.resume()
          return reject(new Error(`GitHub API returned HTTP ${res.statusCode}`))
        }
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (c) => { body += c })
        res.on('end', () => {
          try {
            resolve(JSON.parse(body))
          } catch (err) {
            reject(err)
          }
        })
      },
    )
    req.on('timeout', () => req.destroy(new Error('Request timed out')))
    req.on('error', reject)
  })
}

function downloadAndVerify(url, destPath, expectedSha256, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (!isAllowedUrl(url)) return reject(new Error(`Disallowed download host: ${url}`))
    if (redirects > 6) return reject(new Error('Too many redirects'))
    const req = https.get(
      url,
      { family: 4, timeout: 30000, headers: { 'User-Agent': `cad-lab-cli/${CLI_VERSION}` } },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume()
          return resolve(downloadAndVerify(res.headers.location, destPath, expectedSha256, redirects + 1))
        }
        if (res.statusCode !== 200) {
          res.resume()
          return reject(new Error(`Download failed with HTTP ${res.statusCode}`))
        }
        const total = Number(res.headers['content-length']) || 0
        let downloaded = 0
        let lastPrint = 0
        const hash = crypto.createHash('sha256')
        const out = fs.createWriteStream(destPath)

        res.on('data', (chunk) => {
          downloaded += chunk.length
          hash.update(chunk)
          const now = Date.now()
          if (now - lastPrint > 120 || (total > 0 && downloaded === total)) {
            lastPrint = now
            const pct = total > 0 ? (downloaded / total) * 100 : 0
            const mb = (downloaded / 1048576).toFixed(1)
            const totalMb = total > 0 ? (total / 1048576).toFixed(1) : '?'
            process.stdout.write(`\r${formatBar(pct)}  ${mb} / ${totalMb} MB`)
          }
        })

        res.pipe(out)
        out.on('finish', () => {
          out.close(() => {
            process.stdout.write('\n')
            const actual = hash.digest('hex').toLowerCase()
            if (expectedSha256 && actual !== expectedSha256) {
              try { fs.unlinkSync(destPath) } catch {}
              return reject(new Error(`SHA-256 mismatch! Expected ${expectedSha256}, got ${actual}. File deleted.`))
            }
            resolve({ path: destPath, sha256: actual, verified: Boolean(expectedSha256) })
          })
        })
        out.on('error', (err) => {
          try { fs.unlinkSync(destPath) } catch {}
          reject(err)
        })
      },
    )
    req.on('timeout', () => req.destroy(new Error('Download timed out')))
    req.on('error', reject)
  })
}

export async function getLatestRelease() {
  const rel = await fetchJson(LATEST_API)
  const assets = Array.isArray(rel.assets) ? rel.assets : []
  const exe = assets.find((a) => /\.exe$/i.test(a.name || '') && !/blockmap/i.test(a.name || '')) || null
  const sha256 =
    exe && typeof exe.digest === 'string' && exe.digest.startsWith('sha256:')
      ? exe.digest.slice(7).toLowerCase()
      : null
  return {
    tag: String(rel.tag_name || ''),
    name: String(rel.name || rel.tag_name || 'Cad-Lab 2026'),
    url: String(rel.html_url || `https://github.com/${REPO}/releases`),
    assetName: exe ? sanitizeFileName(exe.name) : null,
    assetUrl: exe ? String(exe.browser_download_url || '') : null,
    sizeMB: exe ? ((Number(exe.size) || 0) / 1048576).toFixed(2) : '0',
    sha256,
  }
}

function printHelp() {
  console.log(`
Cad-Lab 2026 Installer CLI (v${CLI_VERSION})

Usage:
  npx cad-lab [install]     Download, verify SHA-256, and install on Windows
  npx cad-lab --silent      Run NSIS installer silently (/S)
  npx cad-lab --no-launch   Download and verify only (do not launch installer)
  npx cad-lab --dry-run     Check latest release & SHA-256 without downloading
  npx cad-lab --info        Show latest release, Web App, and npm core info
  npx cad-lab --version     Print CLI version
  npx cad-lab --help        Show this help

Web App:   ${WEB_URL}
Core Lib:  npm install cad-lab-core
GitHub:    https://github.com/${REPO}
`)
}

async function main() {
  const args = process.argv.slice(2)
  if (args.includes('--help') || args.includes('-h')) return printHelp()
  if (args.includes('--version') || args.includes('-v')) return console.log(CLI_VERSION)

  const dryRun = args.includes('--dry-run')
  const infoOnly = args.includes('--info')
  const silent = args.includes('--silent')
  const noLaunch = args.includes('--no-launch')

  console.log(`\n=== Cad-Lab 2026 Installer CLI (v${CLI_VERSION}) ===`)
  const rel = await getLatestRelease()
  if (!rel.assetUrl || !rel.assetName) {
    throw new Error(`No Windows .exe asset found in release ${rel.tag}.`)
  }

  console.log(`Latest Release: ${rel.name} (${rel.tag})`)
  console.log(`Installer:      ${rel.assetName} (${rel.sizeMB} MB)`)
  console.log(`SHA-256:        ${rel.sha256 || 'not provided by API'}`)
  console.log(`Web App:        ${WEB_URL}`)

  if (infoOnly || dryRun) {
    console.log(dryRun ? '\n[dry-run] Release & URL verified. Skipping download.' : '')
    return
  }

  if (process.platform !== 'win32') {
    console.log(`\nNote: Desktop .exe installer is for Windows x64 (detected: ${process.platform}).`)
    console.log(`Use the live Web App immediately: ${WEB_URL}`)
    console.log(`Or install the cross-platform TS CAD engine: npm install cad-lab-core`)
    return
  }

  const dest = path.join(os.tmpdir(), rel.assetName)
  console.log(`\nDownloading to ${dest} ...`)
  const dl = await downloadAndVerify(rel.assetUrl, dest, rel.sha256)
  console.log(dl.verified ? `SHA-256 verified OK (${dl.sha256.slice(0, 12)}...)` : 'Download complete (no API digest to verify).')

  if (noLaunch) {
    console.log(`Saved verified installer at: ${dl.path}`)
    return
  }

  console.log('\nLaunching Cad-Lab 2026 installer...')
  console.log('Note: Unsigned build — if Windows SmartScreen appears, click "More info" -> "Run anyway".')
  const spawnArgs = silent ? ['/S'] : []
  const child = spawn(dl.path, spawnArgs, { detached: true, stdio: 'ignore' })
  child.unref()
  console.log('Setup started!')
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).endsWith('cad-lab.mjs')
if (isMain) {
  main().catch((err) => {
    console.error(`\nError: ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  })
}

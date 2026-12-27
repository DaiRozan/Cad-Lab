const crypto = require('node:crypto')
const dns = require('node:dns')
const fs = require('node:fs')
const https = require('node:https')
const path = require('node:path')
const { spawn } = require('node:child_process')

// Prevent IPv6 Happy-Eyeballs stalls on Windows networks when contacting GitHub API
try { dns.setDefaultResultOrder('ipv4first') } catch {}

const REPO = 'Niss54/Cad-Lab'
const LATEST_API = `https://api.github.com/repos/${REPO}/releases/latest`
const ALLOWED_HOSTS = new Set(['github.com', 'api.github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com'])

function isAllowedUrl(raw) {
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:') return false
    if (ALLOWED_HOSTS.has(u.hostname)) return true
    return u.hostname.endsWith('.githubusercontent.com')
  } catch {
    return false
  }
}

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0)
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1
    if ((pa[i] || 0) < (pb[i] || 0)) return -1
  }
  return 0
}

function httpsGetJson(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (!isAllowedUrl(url)) return reject(new Error('Disallowed update host'))
    if (redirects > 5) return reject(new Error('Too many redirects'))
    const req = https.get(
      url,
      { family: 4, headers: { 'User-Agent': 'Cad-Lab-2026-Updater', Accept: 'application/vnd.github+json' }, timeout: 15000 },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume()
          return resolve(httpsGetJson(res.headers.location, redirects + 1))
        }
        if (res.statusCode !== 200) {
          res.resume()
          return reject(new Error(`GitHub API returned HTTP ${res.statusCode}`))
        }
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          data += chunk
        })
        res.on('end', () => {
          try {
            resolve(JSON.parse(data))
          } catch (err) {
            reject(err)
          }
        })
      },
    )
    req.on('timeout', () => {
      req.destroy(new Error('Update check timed out'))
    })
    req.on('error', reject)
  })
}

async function checkForUpdate(currentVersion) {
  const rel = await httpsGetJson(LATEST_API)
  const latestVersion = String(rel.tag_name || '').replace(/^v/i, '') || currentVersion
  const assets = Array.isArray(rel.assets) ? rel.assets : []
  const exe =
    assets.find((a) => /\.exe$/i.test(a.name) && !/blockmap/i.test(a.name)) || null
  const sha256 =
    exe && typeof exe.digest === 'string' && exe.digest.startsWith('sha256:')
      ? exe.digest.slice(7).toLowerCase()
      : null
  return {
    currentVersion,
    latestVersion,
    hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
    releaseName: rel.name || `v${latestVersion}`,
    releaseNotes: rel.body || '',
    publishedAt: rel.published_at || null,
    htmlUrl: rel.html_url || `https://github.com/${REPO}/releases`,
    assetName: exe ? exe.name : null,
    assetUrl: exe ? exe.browser_download_url : null,
    assetSize: exe ? Number(exe.size) || 0 : 0,
    sha256,
  }
}

function downloadFileWithProgress(url, destPath, expectedSha256, onProgress, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (!isAllowedUrl(url)) return reject(new Error('Disallowed download host'))
    if (redirects > 6) return reject(new Error('Too many redirects'))
    const req = https.get(
      url,
      { family: 4, headers: { 'User-Agent': 'Cad-Lab-2026-Updater' }, timeout: 30000 },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume()
          return resolve(downloadFileWithProgress(res.headers.location, destPath, expectedSha256, onProgress, redirects + 1))
        }
        if (res.statusCode !== 200) {
          res.resume()
          return reject(new Error(`Download failed with HTTP ${res.statusCode}`))
        }
        const total = Number(res.headers['content-length']) || 0
        let downloaded = 0
        let lastEmit = 0
        const hash = crypto.createHash('sha256')
        const out = fs.createWriteStream(destPath)
        res.on('data', (chunk) => {
          downloaded += chunk.length
          hash.update(chunk)
          const now = Date.now()
          if (now - lastEmit > 120 || downloaded === total) {
            lastEmit = now
            onProgress({
              phase: 'downloading',
              percent: total > 0 ? Math.min(99, Math.round((downloaded / total) * 100)) : 0,
              downloadedMB: Number((downloaded / 1048576).toFixed(1)),
              totalMB: Number((total / 1048576).toFixed(1)),
            })
          }
        })
        res.pipe(out)
        out.on('finish', () => {
          out.close(() => {
            const actual = hash.digest('hex').toLowerCase()
            if (expectedSha256 && actual !== expectedSha256) {
              try { fs.unlinkSync(destPath) } catch {}
              return reject(new Error('SHA-256 verification failed — download discarded.'))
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
    req.on('timeout', () => {
      req.destroy(new Error('Download timed out'))
    })
    req.on('error', reject)
  })
}

async function downloadAndLaunchInstaller({ info, tempDir, onProgress, onQuit }) {
  if (!info || !info.assetUrl || !info.assetName) {
    throw new Error('No installer asset attached to this release.')
  }
  const safeName = path.basename(String(info.assetName)).replace(/[^a-zA-Z0-9._-]/g, '_')
  const destPath = path.join(tempDir, safeName)
  onProgress({ phase: 'downloading', percent: 0, downloadedMB: 0, totalMB: Number(((info.assetSize || 0) / 1048576).toFixed(1)) })
  const res = await downloadFileWithProgress(info.assetUrl, destPath, info.sha256, onProgress)
  onProgress({ phase: 'installing', percent: 100, downloadedMB: Number(((info.assetSize || 0) / 1048576).toFixed(1)), totalMB: Number(((info.assetSize || 0) / 1048576).toFixed(1)), verified: res.verified })
  // Launch NSIS in-place upgrade silently over existing install directory and relaunch
  const child = spawn(res.path, ['/S', '--force-run'], { detached: true, stdio: 'ignore' })
  child.unref()
  setTimeout(() => {
    onQuit()
  }, 1100)
  return { ok: true, path: res.path, verified: res.verified }
}

module.exports = { checkForUpdate, downloadAndLaunchInstaller, compareSemver, isAllowedUrl }

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatBar, isAllowedUrl, sanitizeFileName } from './bin/cad-lab.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const bin = path.join(__dirname, 'bin', 'cad-lab.mjs')

// Security & helper assertions
assert.equal(isAllowedUrl('https://api.github.com/repos/Niss54/Cad-Lab/releases/latest'), true)
assert.equal(isAllowedUrl('https://objects.githubusercontent.com/file.exe'), true)
assert.equal(isAllowedUrl('http://github.com/file.exe'), false)
assert.equal(isAllowedUrl('https://evil.example.com/file.exe'), false)
assert.equal(sanitizeFileName('../../evil/Cad-Lab.exe'), 'Cad-Lab.exe')
assert.equal(formatBar(50, 10), '[#####-----]  50%')

// CLI flag smoke checks
const ver = execFileSync(process.execPath, [bin, '--version'], { encoding: 'utf8' }).trim()
assert.equal(ver, '7.1.1')

const help = execFileSync(process.execPath, [bin, '--help'], { encoding: 'utf8' })
assert.match(help, /npx cad-lab/)
assert.match(help, /cad-lab-gamma\.vercel\.app/)

console.log('cad-lab CLI tests PASS')

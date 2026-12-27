import crypto from 'node:crypto'

export const OAUTH_COOKIE = 'cadlab_oauth'
export const SESSION_COOKIE = 'cadlab_session'

const ALLOWED_ORIGINS = new Set([
  'https://cad-lab-gamma.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
])

export function getEnv() {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim()
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim()
  const sessionSecret = (process.env.SESSION_SECRET || '').trim()
  return {
    clientId,
    clientSecret,
    sessionSecret,
    configured: Boolean(clientId && clientSecret && sessionSecret),
  }
}

export function resolveOrigin(request) {
  const reqUrl = new URL(request.url)
  const configured = (process.env.APP_URL || '').trim().replace(/\/$/, '')
  if (configured) return configured
  if (ALLOWED_ORIGINS.has(reqUrl.origin)) return reqUrl.origin
  const prodHost = (process.env.VERCEL_PROJECT_PRODUCTION_URL || '').trim()
  if (prodHost) return `https://${prodHost}`
  return 'https://cad-lab-gamma.vercel.app'
}

export function isSecureOrigin(origin) {
  return origin.startsWith('https://')
}

export function parseCookies(request) {
  const header = request.headers.get('cookie') || ''
  const out = {}
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const k = part.slice(0, idx).trim()
    const v = part.slice(idx + 1).trim()
    if (k) out[k] = decodeURIComponent(v)
  }
  return out
}

export function buildCookie(name, value, { maxAge, secure, path = '/' }) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${path}`,
    `Max-Age=${maxAge}`,
    'HttpOnly',
    'SameSite=Lax',
  ]
  if (secure) parts.push('Secure')
  return parts.join('; ')
}

export function clearCookie(name, secure) {
  return buildCookie(name, '', { maxAge: 0, secure })
}

export function signToken(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url')
  return `${body}.${sig}`
}

export function verifyToken(token, secret) {
  if (!token || !secret) return null
  const dot = token.indexOf('.')
  if (dot <= 0) return null
  const body = token.slice(0, dot)
  const sig = token.slice(dot + 1)
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url')
  const a = Buffer.from(sig, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    if (typeof data?.exp === 'number' && Date.now() > data.exp) return null
    return data
  } catch {
    return null
  }
}

export function safeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const ba = Buffer.from(a, 'utf8')
  const bb = Buffer.from(b, 'utf8')
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb)
}

export function randomB64Url(bytes = 24) {
  return crypto.randomBytes(bytes).toString('base64url')
}

export function sha256B64Url(input) {
  return crypto.createHash('sha256').update(input).digest('base64url')
}

export function redirect(location, cookies = []) {
  const headers = new Headers({
    Location: location,
    'Cache-Control': 'no-store',
  })
  for (const c of cookies) headers.append('Set-Cookie', c)
  return new Response(null, { status: 302, headers })
}

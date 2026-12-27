import { SESSION_COOKIE, clearCookie, isSecureOrigin, resolveOrigin } from './_lib.js'

export async function POST(request) {
  const origin = resolveOrigin(request)
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json',
  })
  headers.append('Set-Cookie', clearCookie(SESSION_COOKIE, isSecureOrigin(origin)))
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers })
}

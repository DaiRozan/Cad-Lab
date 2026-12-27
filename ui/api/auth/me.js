import { SESSION_COOKIE, getEnv, parseCookies, verifyToken } from './_lib.js'

export async function GET(request) {
  const { sessionSecret, configured } = getEnv()
  const headers = { 'Cache-Control': 'no-store' }

  if (!sessionSecret) {
    return Response.json({ configured: false, authenticated: false, user: null }, { headers })
  }

  const cookies = parseCookies(request)
  const payload = verifyToken(cookies[SESSION_COOKIE], sessionSecret)
  const user = payload?.user && payload.user.email ? payload.user : null

  return Response.json(
    {
      configured,
      authenticated: Boolean(user),
      user,
    },
    { headers },
  )
}

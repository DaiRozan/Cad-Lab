import {
  OAUTH_COOKIE,
  SESSION_COOKIE,
  buildCookie,
  clearCookie,
  getEnv,
  isSecureOrigin,
  parseCookies,
  redirect,
  resolveOrigin,
  safeEqualStr,
  signToken,
  verifyToken,
} from './_lib.js'

const VALID_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com'])

export async function GET(request) {
  const origin = resolveOrigin(request)
  const secure = isSecureOrigin(origin)
  const clearOauth = clearCookie(OAUTH_COOKIE, secure)
  const { clientId, clientSecret, sessionSecret, configured } = getEnv()

  if (!configured) {
    return redirect(`${origin}/?auth_error=google_not_configured`, [clearOauth])
  }

  const url = new URL(request.url)
  const errParam = url.searchParams.get('error')
  if (errParam) {
    return redirect(`${origin}/?auth_error=google_denied`, [clearOauth])
  }

  const code = url.searchParams.get('code') || ''
  const state = url.searchParams.get('state') || ''
  const cookies = parseCookies(request)
  const oauth = verifyToken(cookies[OAUTH_COOKIE], sessionSecret)

  if (!code || !state || !oauth || !safeEqualStr(state, oauth.state)) {
    return redirect(`${origin}/?auth_error=invalid_state`, [clearOauth])
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${origin}/api/auth/callback`,
        grant_type: 'authorization_code',
        code_verifier: oauth.codeVerifier,
      }),
      signal: AbortSignal.timeout(8000),
    })

    if (!tokenRes.ok) {
      return redirect(`${origin}/?auth_error=token_exchange_failed`, [clearOauth])
    }

    const tokens = await tokenRes.json()
    const idToken = tokens?.id_token
    if (!idToken) {
      return redirect(`${origin}/?auth_error=missing_id_token`, [clearOauth])
    }

    const infoRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, {
      signal: AbortSignal.timeout(8000),
    })
    if (!infoRes.ok) {
      return redirect(`${origin}/?auth_error=invalid_id_token`, [clearOauth])
    }

    const claims = await infoRes.json()
    const nowSec = Math.floor(Date.now() / 1000)
    if (
      claims.aud !== clientId ||
      !VALID_ISSUERS.has(claims.iss) ||
      claims.email_verified !== 'true' ||
      !claims.email ||
      Number(claims.exp || 0) < nowSec
    ) {
      return redirect(`${origin}/?auth_error=invalid_claims`, [clearOauth])
    }

    const user = {
      name: String(claims.name || claims.given_name || String(claims.email).split('@')[0]),
      email: String(claims.email),
      picture: typeof claims.picture === 'string' ? claims.picture : undefined,
      provider: 'google',
    }

    const sessionCookie = buildCookie(
      SESSION_COOKIE,
      signToken({ user, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 }, sessionSecret),
      { maxAge: 7 * 24 * 60 * 60, secure },
    )

    return redirect(`${origin}/?auth=success`, [clearOauth, sessionCookie])
  } catch {
    return redirect(`${origin}/?auth_error=oauth_error`, [clearOauth])
  }
}

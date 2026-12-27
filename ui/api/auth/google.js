import {
  OAUTH_COOKIE,
  buildCookie,
  getEnv,
  isSecureOrigin,
  randomB64Url,
  redirect,
  resolveOrigin,
  sha256B64Url,
  signToken,
} from './_lib.js'

export async function GET(request) {
  const origin = resolveOrigin(request)
  const { clientId, sessionSecret, configured } = getEnv()

  if (!configured) {
    return redirect(`${origin}/?auth_error=google_not_configured`)
  }

  const state = randomB64Url(24)
  const codeVerifier = randomB64Url(32)
  const codeChallenge = sha256B64Url(codeVerifier)

  const oauthCookie = buildCookie(
    OAUTH_COOKIE,
    signToken({ state, codeVerifier, exp: Date.now() + 10 * 60 * 1000 }, sessionSecret),
    { maxAge: 600, secure: isSecureOrigin(origin) },
  )

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  authUrl.searchParams.set('client_id', clientId)
  authUrl.searchParams.set('redirect_uri', `${origin}/api/auth/callback`)
  authUrl.searchParams.set('response_type', 'code')
  authUrl.searchParams.set('scope', 'openid email profile')
  authUrl.searchParams.set('state', state)
  authUrl.searchParams.set('code_challenge', codeChallenge)
  authUrl.searchParams.set('code_challenge_method', 'S256')
  authUrl.searchParams.set('prompt', 'select_account')

  return redirect(authUrl.toString(), [oauthCookie])
}

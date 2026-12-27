// GET /api/gx10 (a Vercel Function inside the `ui` service): checks GET /status on the FastAPI backend
// via the Vercel Service binding (API_SERVICE_URL), falling back to VITE_API_URL when pointing at a remote GX10 tunnel.
export async function GET() {
  const headers = { 'Cache-Control': 'no-store' }
  const base = (process.env.API_SERVICE_URL || process.env.VITE_API_URL || '').replace(/\/$/, '')
  if (!base) return Response.json({ online: false, why: 'API_SERVICE_URL / VITE_API_URL is not set' }, { headers })
  try {
    const target = new URL('/status', `${base}/`)
    const res = await fetch(target, { signal: AbortSignal.timeout(3500), cache: 'no-store' })
    if (!res.ok) return Response.json({ online: false, why: `the tunnel answered ${res.status}` }, { headers })
    const status = await res.json()
    if (!status || typeof status !== 'object' || !('live_run' in status)) {
      return Response.json({ online: false, why: 'the tunnel answered something other than /status' }, { headers })
    }
    return Response.json({ online: true, status }, { headers })
  } catch (err) {
    return Response.json({ online: false, why: err?.name === 'TimeoutError' ? 'no answer in 3.5 s' : 'unreachable' }, { headers })
  }
}

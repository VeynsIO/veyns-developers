import { createRemoteJWKSet, jwtVerify } from 'jose'

const page = await Bun.file(new URL('./index.html', import.meta.url)).text()
const script = await Bun.file(new URL('./signin.js', import.meta.url)).text()
const buttons = await Bun.file(new URL('./veyns-buttons.css', import.meta.url)).text()
const seconds = () => Math.floor(Date.now() / 1000)

function random() {
  return crypto.getRandomValues(new Uint8Array(32))
    .toBase64({ alphabet: 'base64url', omitPadding: true })
}

export function configuration({ APP_ORIGIN: origin, VEYNS_ISSUER: issuerBase, VEYNS_CLIENT_ID: clientId }) {
  for (const value of [origin, issuerBase]) {
    if (!value?.startsWith('https://') || new URL(value).origin !== value) {
      throw new Error('Set APP_ORIGIN and VEYNS_ISSUER to exact HTTPS origins without trailing slashes.')
    }
  }
  if (!clientId || !/^[a-zA-Z0-9_-]{3,64}$/.test(clientId)) throw new Error('Set VEYNS_CLIENT_ID.')
  return { origin, issuerBase, clientId, redirectUri: origin + '/auth/callback' }
}

// Only the operator chooses the issuer. Never use a URL from the token or request.
export async function discoverKeys(issuerBase, request = fetch) {
  const response = await request(issuerBase + '/.well-known/openid-configuration', {
    redirect: 'error', signal: AbortSignal.timeout(10000)
  })
  if (!response.ok) throw new Error('Discovery failed.')
  const metadata = await response.json()
  if (metadata.issuer !== issuerBase || metadata.jwks_uri !== issuerBase + '/jwks.json' ||
      !Array.isArray(metadata.id_token_signing_alg_values_supported) ||
      !metadata.id_token_signing_alg_values_supported.includes('ES256')) {
    throw new Error('Unexpected regional discovery document.')
  }
  return createRemoteJWKSet(new URL(metadata.jwks_uri))
}

async function verifyLogin(token, keys, config, attempt) {
  const { payload: p, protectedHeader } = await jwtVerify(token, keys, {
    issuer: config.issuerBase, audience: config.clientId, algorithms: ['ES256'],
    requiredClaims: ['sub', 'exp', 'iat', 'auth_time', 'jti', 'nonce', 'amr']
  })
  const now = seconds()
  if (typeof protectedHeader.kid !== 'string' || !protectedHeader.kid ||
      typeof p.sub !== 'string' || !p.sub || typeof p.jti !== 'string' || !p.jti ||
      p.aud !== config.clientId || p.nonce !== attempt.nonce ||
      p.veyns_intent !== 'login' || p.veyns_presence !== true ||
      !Array.isArray(p.amr) || !p.amr.includes('veyns:browser') ||
      ![p.iat, p.exp, p.auth_time].every(Number.isSafeInteger) ||
      p.exp <= p.iat || p.exp > p.iat + 300 || p.iat > now + 30 ||
      p.auth_time < now - 300 || p.auth_time < attempt.started - 30 || p.auth_time > now + 30 ||
      p.auth_time > p.iat + 30) {
    throw new Error('Invalid sign-in.')
  }
  return { issuer: p.iss, subject: p.sub }
}

async function readToken(request) {
  const type = request.headers.get('content-type')?.split(';')[0].trim()
  if (type !== 'application/json' || !request.body) throw new Error('Expected JSON.')
  // Limit streamed requests too, even when the caller omits Content-Length.
  const bytes = new Uint8Array(16 * 1024)
  let length = 0
  for await (const chunk of request.body) {
    if (length + chunk.length > bytes.length) throw new Error('Request too large.')
    bytes.set(chunk, length)
    length += chunk.length
  }
  const { id_token } = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)))
  if (typeof id_token !== 'string') throw new Error('Expected an ID token.')
  return id_token
}

function summary(user) {
  return { issuer: user.issuer, method: 'veyns:browser', account: '…' + user.subject.slice(-4) }
}

export function createApp(config, keys, port = 3000) {
  const records = new Map()
  const host = new URL(config.origin).host
  const policy = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; style-src 'self'; img-src data:; " +
    "script-src 'self' https://id.veyns.io/veyns.js; connect-src 'self' " + config.issuerBase
  const server = Bun.serve({ hostname: '127.0.0.1', port, fetch: handleRequest })
  const cleanup = setInterval(() => {
    const now = seconds()
    for (const [id, record] of records) if (record.expires <= now) records.delete(id)
  }, 60000)
  return {
    port: server.port,
    stop() {
      clearInterval(cleanup)
      return server.stop(true)
    }
  }

  async function handleRequest(request) {
    const headers = new Headers({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': policy
    })
    const json = (status, data = {}) => Response.json(data, { status, headers })
    if (request.headers.get('host') !== host ||
        (request.method === 'POST' && request.headers.get('origin') !== config.origin)) return json(403)

    const route = request.method + ' ' + new URL(request.url).pathname
    if (route === 'GET /' || route === 'GET /auth/callback') {
      headers.set('Content-Type', 'text/html; charset=utf-8')
      return new Response(page, { headers })
    }
    if (route === 'GET /veyns-buttons.css') {
      headers.set('Content-Type', 'text/css; charset=utf-8')
      return new Response(buttons, { headers })
    }
    if (route === 'GET /signin.js') {
      headers.set('Content-Type', 'text/javascript; charset=utf-8')
      return new Response(script, { headers })
    }

    const handle = request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-signin=([\w-]{43})(?:;|$)/)?.[1]
    const entry = records.get(handle)
    const current = entry?.expires > seconds() ? entry : null
    function replace(value, ttl) {
      records.delete(handle)
      const id = value ? random() : ''
      if (value) records.set(id, { ...value, expires: seconds() + ttl })
      headers.set('Set-Cookie', '__Host-signin=' + id +
        '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + ttl)
    }

    if (route === 'GET /session/veyns') {
      const { clientId, issuerBase, redirectUri } = config
      return json(200, { clientId, issuerBase, redirectUri, session: current?.user ? summary(current.user) : null })
    }
    if (route === 'POST /session/logout') {
      replace(null, 0)
      return json(200)
    }
    if (route === 'POST /session/veyns/challenge') {
      if (current?.user) return json(409)
      if (records.size >= 10000) return json(503)
      const nonce = random()
      replace({ nonce, started: seconds() }, 300)
      return json(200, { nonce })
    }
    if (route !== 'POST /session/veyns') return json(404)
    if (!current?.nonce || current.used) return json(401)
    // Reserve before any await. A failed attempt also consumes the nonce.
    current.used = true
    try {
      const user = await verifyLogin(await readToken(request), keys, config, current)
      if (records.get(handle) !== current || current.expires <= seconds()) return json(401)
      replace({ user }, 900)
      return json(200, { session: summary(user) })
    } catch {
      records.delete(handle)
      return json(401)
    }
  }
}

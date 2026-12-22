import { afterEach, expect, test } from 'bun:test'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { configuration, createApp, discoverKeys } from './server.mjs'

const env = {
  APP_ORIGIN: 'https://app.example.com',
  VEYNS_CLIENT_ID: 'example_app',
  VEYNS_ISSUER: 'https://regional.example.com'
}
const config = configuration(env)
const { privateKey, publicKey } = await generateKeyPair('ES256')
const keys = createLocalJWKSet({ keys: [{ ...await exportJWK(publicKey), kid: 'example', alg: 'ES256' }] })

function token(nonce, changes = {}, key = privateKey) {
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({
    iss: config.issuerBase, aud: config.clientId, sub: 'example-subject', jti: 'example-id',
    iat: now, exp: now + 300, auth_time: now, nonce, veyns_presence: true,
    veyns_intent: 'login', amr: ['veyns:browser'], ...changes
  }).setProtectedHeader({ alg: 'ES256', kid: 'example' }).sign(key)
}

const session = '/session/veyns'
const apps = []
afterEach(async () => {
  for (const app of apps.splice(0)) await app.stop()
})

function start() {
  const app = createApp(config, keys, 0)
  apps.push(app)
  return async (path, {
    cookie, body, origin = config.origin, host = new URL(config.origin).host,
    type = 'application/json', raw
  } = {}) => {
    const headers = new Headers({ host, 'content-type': type })
    if (origin) headers.set('origin', origin)
    if (cookie) headers.set('cookie', cookie)
    const payload = raw ?? JSON.stringify(body)
    const res = await fetch(`http://127.0.0.1:${app.port}${path}`, {
      method: payload === undefined ? 'GET' : 'POST', headers, body: payload
    })
    const setCookie = res.headers.get('set-cookie')
    return { status: res.status, headers: res.headers, text: await res.text(),
      setCookie, cookie: setCookie?.split(';')[0] }
  }
}

async function challenge(call, cookie) {
  const res = await call(session + '/challenge', { cookie, body: {} })
  expect(res.status).toBe(200)
  expect(res.setCookie).toMatch(/^__Host-signin=[\w-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=300$/)
  const { nonce } = JSON.parse(res.text)
  expect(nonce).toMatch(/^[\w-]{43}$/)
  return { cookie: res.cookie, nonce }
}

test('origin, issuer and discovery keys stay bound to the operator configuration', async () => {
  for (const bad of ['http://local.test', 'https://example.com/path', 'https://user@example.com']) {
    expect(() => configuration({ ...env, APP_ORIGIN: bad })).toThrow()
    expect(() => configuration({ ...env, VEYNS_ISSUER: bad })).toThrow()
  }
  const valid = { issuer: config.issuerBase, jwks_uri: config.issuerBase + '/jwks.json',
    id_token_signing_alg_values_supported: ['ES256'] }
  function discover(change) {
    return discoverKeys(config.issuerBase, async (url, options) => {
      expect(url).toBe(config.issuerBase + '/.well-known/openid-configuration')
      expect(options.redirect).toBe('error')
      return Response.json({ ...valid, ...change })
    })
  }
  expect(typeof await discover({})).toBe('function')
  for (const change of [{ issuer: config.origin }, { jwks_uri: config.origin + '/jwks.json' },
    { id_token_signing_alg_values_supported: [] }, { id_token_signing_alg_values_supported: 'ES256' }]) {
    await expect(discover(change)).rejects.toThrow('Unexpected regional discovery document.')
  }
})

test('home and same-tab callback use the same code and protect the configured origin', async () => {
  const call = start()
  const page = await call('/')
  expect(page.status).toBe(200)
  expect(page.headers.get('cache-control')).toBe('no-store')
  expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
  expect(page.headers.get('referrer-policy')).toBe('no-referrer')
  expect(page.headers.get('x-content-type-options')).toBe('nosniff')
  expect((await call('/auth/callback?error=access_denied&state=test')).text).toBe(page.text)
  expect(page.text).toContain('https://id.veyns.io/veyns.js')
  expect(page.text).toContain('class="veyns-button" disabled>Sign in with Veyns')
  expect(page.text).toContain('href="/veyns-buttons.css"')
  expect(page.headers.get('content-security-policy')).toContain("style-src 'self'; img-src data:;")
  const style = await call('/veyns-buttons.css')
  expect(style.headers.get('content-type')).toContain('text/css')
  expect(style.text).toContain('button.veyns-button[hidden]')
  expect(style.text).toContain('button.veyns-button:focus-visible')
  expect(style.text).toContain('data:image/svg+xml;base64,')
  expect(JSON.parse((await call(session)).text).redirectUri).toBe(config.origin + '/auth/callback')
  expect((await call('/', { host: 'other.example.com' })).status).toBe(403)
  expect((await call('/server.mjs')).status).toBe(404)
  for (const path of [session, session + '/challenge', '/session/logout']) {
    for (const origin of [null, 'https://another.example.com']) {
      expect((await call(path, { body: {}, origin })).status).toBe(403)
    }
  }
})

test('only one simultaneous completion succeeds, the session handle rotates, and logout revokes it', async () => {
  const call = start()
  const { cookie, nonce } = await challenge(call)
  const body = { id_token: await token(nonce) }
  const finish = () => call(session, { cookie, body })
  const results = await Promise.all([finish(), finish()])
  expect(results.map(r => r.status).sort()).toEqual([200, 401])
  const signedIn = results.find(r => r.status === 200)
  expect(signedIn.cookie).not.toBe(cookie)
  expect(signedIn.setCookie).toEndWith('Secure; HttpOnly; SameSite=Lax; Max-Age=900')
  expect((await finish()).status).toBe(401)
  const current = async cookie => JSON.parse((await call(session, { cookie })).text).session
  expect(await current(signedIn.cookie)).toEqual(
    { issuer: config.issuerBase, method: 'veyns:browser', account: '…ject' })
  expect(await current(cookie)).toBeNull()
  expect((await call(session + '/challenge', { cookie: signedIn.cookie, body: {} })).status).toBe(409)
  const logout = await call('/session/logout', { cookie: signedIn.cookie, body: {} })
  expect(logout.status).toBe(200)
  expect(logout.setCookie).toEndWith('Max-Age=0')
  expect(await current(signedIn.cookie)).toBeNull()
})

test('retry replaces the prior attempt and another browser cannot finish it', async () => {
  const call = start()
  const first = await challenge(call)
  const next = await challenge(call, first.cookie)
  expect(next.nonce).not.toBe(first.nonce)
  expect((await call(session, { cookie: first.cookie, body: { id_token: await token(first.nonce) } })).status).toBe(401)
  const other = await challenge(call)
  const body = { id_token: await token(next.nonce) }
  expect((await call(session, { cookie: other.cookie, body })).status).toBe(401)
  expect((await call(session, { cookie: next.cookie, body })).status).toBe(200)
})

test('wrong signatures, claims, intent, method, time or nonce fail closed and consume the attempt', async () => {
  const call = start()
  const other = await generateKeyPair('ES256')
  const now = Math.floor(Date.now() / 1000)
  for (const change of [null, { iss: config.origin }, { aud: 'other' }, { aud: [config.clientId] },
    { sub: '' }, { exp: now - 1 }, { iat: now + 90 }, { auth_time: now - 360 },
    { veyns_intent: 'presence' }, { veyns_intent: 'action' }, { veyns_presence: false },
    { amr: ['veyns:palm'] }, { nonce: 'other' }]) {
    const { cookie, nonce } = await challenge(call)
    const id_token = change ? await token(nonce, change) : await token(nonce, {}, other.privateKey)
    const res = await call(session, { cookie, body: { id_token } })
    expect(res.status, JSON.stringify(change)).toBe(401)
    expect(res.setCookie).toBeNull()
    expect((await call(session, { cookie, body: { id_token: await token(nonce) } })).status).toBe(401)
  }
})

test('invalid or oversized requests consume the challenge without creating a session', async () => {
  const call = start()
  for (const invalid of [{ raw: '{' }, { type: 'text/plain' }, { oversized: true }]) {
    const { cookie, nonce } = await challenge(call)
    const body = { id_token: await token(nonce) }
    const raw = invalid.oversized ? JSON.stringify(body).padEnd(16385) : invalid.raw
    const res = await call(session, { cookie, body, type: invalid.type, raw })
    expect(res.status).toBe(401)
    expect(res.setCookie).toBeNull()
    expect((await call(session, { cookie, body })).status).toBe(401)
  }
})

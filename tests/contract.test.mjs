import { expect, test } from 'bun:test'

const root = new URL('../', import.meta.url)
const file = path => Bun.file(new URL(path, root))
const direct = await file('direct-palm/openapi.json').json()
const identity = await file('identity/openapi.json').json()

function operations(doc) {
  return Object.entries(doc.paths).flatMap(([path, route]) =>
    Object.keys(route).filter(field => field !== 'parameters')
      .map(method => method.toUpperCase() + ' ' + path)
  ).sort()
}

test('Every internal reference resolves in its own public API document', () => {
  for (const doc of [identity, direct]) {
    expect(doc.openapi).toBe('3.1.0')
    const visit = item => {
      if (item === null || typeof item !== 'object') return
      if (item.$ref) {
        expect(item.$ref).toStartWith('#/')
        const target = item.$ref.slice(2).split('/').reduce((value, part) =>
          value?.[part.replaceAll('~1', '/').replaceAll('~0', '~')], doc)
        expect(target, item.$ref).toBeTruthy()
      }
      Object.values(item).forEach(visit)
    }
    visit(doc)
  }
})

test('Identity exposes only the partner sign-in and approval operations', () => {
  expect(identity.info.version).toBe('1.0.0')
  expect(identity.servers[0].url).toBe('https://{issuerHost}')
  expect(operations(identity)).toStrictEqual([
    'GET /.well-known/openid-configuration',
    'GET /authorize',
    'GET /jwks.json',
    'GET /logout',
    'GET /userinfo',
    'GET /v1/approvals/{request_id}',
    'POST /revoke',
    'POST /token',
    'POST /v1/actions/consume',
    'POST /v1/approvals',
    'POST /v1/approvals/{request_id}/ack',
    'POST /v1/approvals/{request_id}/cancel',
    'POST /v1/authorize/prepare'
  ].sort())
})

test('Direct Palm exposes the four scoped POST operations for the assigned origin', async () => {
  const guide = await file('direct-palm/README.md').text()
  expect(direct.info.version).toBe('3.0.0')
  expect(direct.servers[0].url).toBe('/')
  expect(operations(direct)).toStrictEqual([
    'POST /api/tee/templates/enroll/unique',
    'POST /api/tee/templates/enrollments/{clientEnrollmentId}/recover',
    'POST /api/tee/templates/enrollments/{clientEnrollmentId}/ack',
    'POST /api/v2/authenticate'
  ].sort())
  const consent = direct.components.parameters.BiometricConsent
  expect(consent.in).toBe('header')
  expect(consent.name).toBe('X-Veyns-Biometric-Consent')
  expect(consent.required).toBe(true)
  expect(consent.schema.type).toBe('string')
  expect(consent.schema.minLength).toBeGreaterThan(0)
  for (const [path, { post }] of Object.entries(direct.paths)) {
    expect(guide).toContain(path)
    expect(post['x-required-scopes']).toStrictEqual([path.endsWith('/authenticate') ? 'authenticate' : 'enroll'])
    expect(post.security).toStrictEqual([{ BearerToken: [] }])
    expect(post.parameters.filter(p => p.$ref === '#/components/parameters/BiometricConsent')).toHaveLength(1)
    expect(post.responses[403].$ref).toBe('#/components/responses/Forbidden')
  }
})

test('Guides have valid local paths and use public Veyns destinations', async () => {
  const guides = new Bun.Glob('**/*.md')
  for await (const path of guides.scan({ cwd: Bun.fileURLToPath(root), dot: true })) {
    if (path.split(/[\\/]/).some(part => part === '.git' || part === 'node_modules')) continue
    const guide = await file(path).text()
    for (const [, target] of guide.matchAll(/\]\(([^)]+)\)/g)) {
      const url = new URL(target, new URL(path, root))
      expect(target, path).not.toContain('#')
      if (url.protocol === 'file:') {
        expect(url.href, path).toStartWith(root.href)
        expect(await Bun.file(url).exists(), target).toBe(true)
      } else if (url.protocol === 'mailto:') {
        expect(target).toBe('mailto:info@veyns.io')
      } else {
        expect(['https://id.veyns.io', 'https://veyns.io'], target).toContain(url.origin)
        expect(url.username + url.password + url.search, target).toBe('')
      }
    }
  }
})

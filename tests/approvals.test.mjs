import { expect, test } from 'bun:test'
import { acknowledge, exampleApproval, record } from '../identity/approvals.mjs'
import { documentApproval } from '../identity/action.mjs'

const api = await Bun.file(new URL('../identity/openapi.json', import.meta.url)).json()

for (const channel of ['browser', 'scanner']) {
  test(channel + ' waits for a verified decision and records one grant before acknowledging', () => {
    const { operation, body, approved, now } = exampleApproval(channel)
    expect(record(operation, null, now)).toBe('uncertain')
    if (channel === 'scanner') {
      expect(documentApproval(operation.session, operation.grant)).toStrictEqual(body)
      for (const status of ['pending', 'verifying']) {
        expect(record(operation, { status }, now)).toBe('waiting')
      }
    }
    expect(acknowledge(operation, { status: 200, body: { acknowledged: true } })).toBe('waiting')
    expect(operation.receipt).toBeUndefined()
    expect(operation.access).toBeUndefined()
    expect(record(operation, approved, now)).toBe('committed')
    const { access, receipt } = operation
    expect(access).toStrictEqual({ subject: operation.session.sub, document: operation.grant.document })
    expect(record(operation, approved, now)).toBe('committed')
    expect(operation.access).toBe(access)
    const response = { acknowledged: true }
    if (channel === 'scanner') {
      expect(receipt.path).toBe('/v1/approvals/' + approved.request_id + '/ack')
      expect(receipt.body).toStrictEqual({ decision_id: approved.decision_id, operation_id: operation.grant.id })
      response.request_id = approved.request_id
      response.decision_id = approved.decision_id
      for (const field of ['request_id', 'decision_id']) {
        expect(acknowledge(operation, { status: 200, body: { ...response, [field]: 'other' } })).toBe('reconcile')
      }
    } else {
      expect(receipt.path).toBe('/v1/actions/consume')
      const schema = api.paths[receipt.path].post.requestBody.content['application/json'].schema
      expect(receipt.body.jti).toMatch(new RegExp(schema.properties.jti.pattern))
      expect(receipt.body).toStrictEqual({
        jti: approved.verified.jti, action_digest: operation.digest, operation_id: operation.grant.id
      })
    }
    const saved = structuredClone(receipt)
    expect(acknowledge(operation, null)).toBe('retry')
    expect(operation.receipt).toStrictEqual(saved)
    for (const reply of [{ status: 409, body: response }, { status: 200, body: {} }]) {
      expect(acknowledge(operation, reply)).toBe('reconcile')
      expect(operation.state).toBe('committed')
    }
    expect(acknowledge(operation, { status: 200, body: response })).toBe('acknowledged')
    expect(record(operation, approved, now)).toBe('acknowledged')
    expect(operation.access).toBe(access)
  })

  test(channel + ' stops on refusal, expiry or cancellation, including a late approval', () => {
    for (const status of ['cancelled', 'denied', 'expired', 'failed', 'unrecognized']) {
      const { operation, approved, now } = exampleApproval(channel)
      record(operation, { ...approved, status }, now)
      record(operation, approved, now)
      expect(operation.access).toBeUndefined()
      expect(operation.receipt).toBeUndefined()
    }
  })

  test(channel + ' requires verified claims bound to the saved action, subject and channel', () => {
    const different = {
      iss: 'https://elsewhere.example.org', aud: 'other', sub: 'other', jti: '',
      veyns_action: { digest: 'different' }, veyns_presence: false, veyns_intent: 'login',
      amr: [channel === 'browser' ? 'veyns:palm' : 'veyns:browser'],
      exp: 1, iat: 2_000_000_000, auth_time: 1,
      ...(channel === 'browser' ? { nonce: 'other' } : { request_id: 'other', request_nonce: 'other' })
    }
    for (const [key, value] of Object.entries(different)) {
      const { operation, approved, now } = exampleApproval(channel)
      approved.verified[key] = value
      expect(record(operation, approved, now), key).toBe('refused')
      expect(operation.access).toBeUndefined()
    }
    for (const edit of [
      ({ approved }) => { delete approved.verified },
      ({ operation }) => { operation.eligible = false },
      ({ operation }) => { operation.eligible = 'false' },
      ({ operation }) => { delete operation.deadline },
      ({ operation }) => { operation.grant.document = 'different' },
      ({ operation }) => { operation.digest = 'other' },
      ({ operation, now }) => { operation.deadline = now }
    ]) {
      const sample = exampleApproval(channel)
      edit(sample)
      expect(record(sample.operation, sample.approved, sample.now)).toBe('refused')
      expect(sample.operation.receipt).toBeUndefined()
    }
  })
}

test('Scanner requires the original request, challenge, deadline, digest and decision ID', () => {
  for (const change of [
    { request_id: 'other' }, { challenge: 'other' }, { expires_at: 1 },
    { action: { digest: 'other' } }, { required_method: 'browser' }, { decision_id: 'other' }
  ]) {
    const { operation, approved, now } = exampleApproval('scanner')
    expect(record(operation, { ...approved, ...change }, now)).toBe('refused')
    expect(operation.access).toBeUndefined()
  }
  const { operation, approved, now } = exampleApproval('scanner')
  operation.request.action.digest = 'other'
  expect(record(operation, approved, now)).toBe('refused')
  expect(operation.receipt).toBeUndefined()
})

test('A browser action can never replace a scanner decision or vice versa', () => {
  for (const [from, to] of [['browser', 'scanner'], ['scanner', 'browser']]) {
    const { operation, now } = exampleApproval(to)
    expect(record(operation, exampleApproval(from).approved, now)).toBe('refused')
    expect(operation.access).toBeUndefined()
    expect(operation.receipt).toBeUndefined()
  }
})

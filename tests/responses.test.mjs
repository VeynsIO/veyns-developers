import { expect, test } from 'bun:test'
import Ajv2020 from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'

const identity = await Bun.file(new URL('../identity/openapi.json', import.meta.url)).json()
const direct = await Bun.file(new URL('../direct-palm/openapi.json', import.meta.url)).json()

// Synthetic examples check response structure. Signature and receipt
// verification belong to the application and capture client respectively.
const ajv = new Ajv2020({ strict: false, allErrors: true })
addFormats(ajv)

function response(api, path, status, method = 'post') {
  const reply = api.paths[path][method].responses[status]
  const schema = reply.content['application/json'].schema
  return ajv.compile({ components: api.components, ...schema })
}

function valid(check, body) {
  const accepted = check(body)
  expect(accepted, ajv.errorsText(check.errors)).toBe(true)
}

function missing(check, body, fields) {
  for (const field of fields) {
    const copy = { ...body }
    delete copy[field]
    expect(check(copy), 'Missing ' + field).toBe(false)
  }
}

test('Prepared authorization requires an absolute URI', () => {
  const prepare = response(identity, '/v1/authorize/prepare', 201)
  const prepared = { authorization_url: 'https://id.example.org/authorize?request_uri=synthetic', expires_in: 300 }
  valid(prepare, prepared)
  expect(prepare({})).toBe(false)
  expect(prepare({ expires_in: 300 })).toBe(false)
  expect(prepare({ ...prepared, expires_in: 0 })).toBe(false)
  for (const authorization_url of [null, '', 'invalid', '/authorize']) {
    expect(prepare({ authorization_url })).toBe(false)
  }
})

const request = {
  request_id: 'req_demo_001', status: 'pending', challenge: 'synthetic_challenge',
  required_method: 'palm', expires_at: 1999999999
}
const action = { statement: 'Allow access to document 42', details: { document: '42' }, digest: 'a'.repeat(43) }
const approved = { ...request, status: 'approved', action }
const decision = { decision: 'synthetic.payload.signature', decision_id: 'dec_demo_1' }

const create = response(identity, '/v1/approvals', 201)
const read = response(identity, '/v1/approvals/{request_id}', 200, 'get')

test('An existing approval can be replayed after a decision and read after acknowledgment', () => {
  const first = {
    ...request, action, kind: 'approval', application: 'Document access',
    requesting: 'https://app.example.org', created_at: request.expires_at - 120
  }
  const approval_url = 'https://id.example.org/approve'
  valid(create, { ...first, approval_url })
  const result = { ...first, status: 'approved', ...decision }
  valid(create, { ...result, approval_url })
  valid(read, { ...result, acknowledged: true })
  const cancel = response(identity, '/v1/approvals/{request_id}/cancel', 200)
  valid(cancel, { ...first, status: 'cancelled' })
})

for (const [name, check] of [['Approval creation', create], ['Approval status', read]]) {
  test(name + ' requires the action even before a decision', () => {
    for (const status of ['pending', 'verifying', 'denied', 'cancelled', 'expired', 'failed']) {
      valid(check, { ...request, status, action })
    }
    expect(check(request)).toBe(false)
    expect(check({ ...request, status: 'unknown', action })).toBe(false)
    expect(check({ ...request, action: { statement: action.statement } })).toBe(false)
    expect(check({ ...request, action: { digest: action.digest } })).toBe(false)
    expect(check({ ...request, action: { ...action, digest: '' } })).toBe(false)
  })

  test(name + ' requires both the signed decision and its identifier on approval', () => {
    valid(check, { ...approved, ...decision })
    valid(check, { ...approved, ...decision, acknowledged: true })
    expect(check(approved)).toBe(false)
    expect(check({ ...approved, decision: '', decision_id: '' })).toBe(false)
    missing(check, { ...approved, ...decision }, ['decision', 'decision_id'])
    for (const field of ['request_id', 'challenge', 'decision', 'decision_id']) {
      for (const value of ['', ' ', null]) {
        expect(check({ ...approved, ...decision, [field]: value }), field).toBe(false)
      }
    }
  })
}

test('Browser receipts and palm decisions have different acknowledgments', () => {
  const consume = response(identity, '/v1/actions/consume', 200)
  const ack = response(identity, '/v1/approvals/{request_id}/ack', 200)
  const flag = { acknowledged: true }
  const confirmed = { ...flag, request_id: request.request_id, decision_id: decision.decision_id }
  valid(consume, flag)
  expect(consume({})).toBe(false)
  expect(consume({ acknowledged: false })).toBe(false)
  valid(ack, confirmed)
  expect(ack(flag)).toBe(false)
  expect(ack({ ...flag, decision_id: '', request_id: '' })).toBe(false)
  missing(ack, confirmed, ['acknowledged', 'decision_id', 'request_id'])
  expect(ack({ ...confirmed, acknowledged: false })).toBe(false)
  for (const field of ['decision_id', 'request_id']) expect(ack({ ...confirmed, [field]: ' ' })).toBe(false)
})

const palmId = 'u_' + 'a'.repeat(30)

test('Rejected consent cannot represent a successful response', () => {
  const { schema } = direct.components.responses.Forbidden.content['application/json']
  const forbidden = ajv.compile({ components: direct.components, ...schema })
  const rejection = { success: false, code: 'BIOMETRIC_CONSENT_REQUIRED' }
  valid(forbidden, rejection)
  expect(forbidden({ ...rejection, success: true })).toBe(false)
})

test('Only a successful match requires a valid top-level palmId', () => {
  const match = response(direct, '/api/v2/authenticate', 200)
  valid(match, { success: true, palmId })
  valid(match, { success: false })
  valid(match, { success: false, palmId: null })
  expect(match({ success: false, palmId })).toBe(false)
  for (const matchedHand of ['LEFT', 'RIGHT']) valid(match, { success: true, palmId, matchedHand })
  expect(match({ palmId })).toBe(false)
  expect(match({ success: true })).toBe(false)
  expect(match({ success: true, palmId: null })).toBe(false)
  expect(match({ success: true, palmId: 'invalid' })).toBe(false)
  expect(match({ success: true, userId: palmId, user: { palmId } })).toBe(false)
  expect(match({ success: true, palmId, matchedHand: 'OTHER' })).toBe(false)
})

test('Authentication errors and requests for another capture cannot report a match', () => {
  for (const status of [400, 409, 422, 428]) {
    const error = response(direct, '/api/v2/authenticate', status)
    const body = status === 428 ? { code: 'BIOMETRIC_STEP_UP_REQUIRED', handsRequired: 2 } : {}
    valid(error, { ...body, success: false })
    expect(error({ ...body, success: true, palmId })).toBe(false)
  }
})

const dual = {
  success: true, palmId, userId: palmId, clientEnrollmentId: 'demo_enrollment_001',
  dualHandRequired: true, dualHandComplete: true, enrolledHands: ['LEFT', 'RIGHT']
}
const enrollmentReceipt = {
  version: 1, keyAlgorithm: 'RSA-OAEP-256-MGF1-SHA1', contentAlgorithm: 'AES-256-GCM',
  encryptedKey: btoa('K'.repeat(256)), iv: btoa('I'.repeat(12)), ciphertext: btoa('C'.repeat(32))
}
const receiptDigest = '0'.repeat(64)
const enrollment = '/api/tee/templates/enrollments/{clientEnrollmentId}'
const enroll = response(direct, '/api/tee/templates/enroll/unique', 200)
const recover = response(direct, enrollment + '/recover', 200)

for (const [name, check, replayed] of [['Enrollment', enroll, false], ['Recovery', recover, true]]) {
  const body = { ...dual, replayed, receiptDigest, enrollmentReceipt }
  test(name + ' includes the complete delivery envelope and digest', () => {
    valid(check, body)
    expect(check(replayed ? { ...dual, replayed } : dual)).toBe(false)
    missing(check, body, ['success', 'palmId', 'userId', 'clientEnrollmentId', 'receiptDigest', 'enrollmentReceipt'])
    expect(check({ ...body, enrollmentReceipt: null })).toBe(false)
    expect(check({ ...body, enrollmentReceipt: {} })).toBe(false)
    for (const field of Object.keys(enrollmentReceipt)) {
      const envelope = { ...enrollmentReceipt }
      delete envelope[field]
      expect(check({ ...body, enrollmentReceipt: envelope }), 'Missing ' + field).toBe(false)
    }
    for (const change of [{ version: 2 }, { keyAlgorithm: '' }, { contentAlgorithm: '' },
      { encryptedKey: '' }, { iv: 'YQ==' }, { ciphertext: '***' }]) {
      expect(check({ ...body, enrollmentReceipt: { ...enrollmentReceipt, ...change } })).toBe(false)
    }
    for (const value of [null, '', receiptDigest.slice(1), 'z'.repeat(64)]) {
      expect(check({ ...body, receiptDigest: value })).toBe(false)
    }
  })

  test(name + ' requires exactly one left and one right hand', () => {
    valid(check, { ...body, enrolledHands: ['RIGHT', 'LEFT'] })
    missing(check, body, ['dualHandRequired', 'dualHandComplete', 'enrolledHands'])
    expect(check({ ...body, dualHandRequired: false })).toBe(false)
    expect(check({ ...body, dualHandComplete: false })).toBe(false)
    for (const enrolledHands of [[], ['LEFT'], ['LEFT', 'LEFT'], ['LEFT', 'OTHER'], ['LEFT', 'RIGHT', 'RIGHT']]) {
      expect(check({ ...body, enrolledHands }), enrolledHands.join(',')).toBe(false)
    }
  })
}

test('Recovery distinguishes processing, receipt replay and acknowledgment', () => {
  const processing = response(direct, enrollment + '/recover', 202)
  const ack = response(direct, enrollment + '/ack', 200)
  const pending = { clientEnrollmentId: dual.clientEnrollmentId, success: false, state: 'PROCESSING', retryable: true }
  const complete = { ...dual, receiptDigest, enrollmentReceipt, replayed: true }
  valid(processing, pending)
  valid(recover, complete)
  valid(enroll, complete)
  missing(recover, complete, ['replayed'])
  expect(recover(pending)).toBe(false)
  expect(recover({ ...complete, replayed: false })).toBe(false)
  valid(ack, { success: true, state: 'ACKED' })
  expect(ack({ success: true })).toBe(false)
  expect(ack({ success: false, state: 'ACKED' })).toBe(false)
  expect(ack(pending)).toBe(false)
})

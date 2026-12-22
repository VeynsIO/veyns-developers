// Offline exercise for a single document grant. No requests or real tokens.
import { actionDigest, documentApproval } from './action.mjs'

// Each call creates a separate scenario. The application chooses the channel
// and loads the original account, document and operation ID from its own records.
export function exampleApproval(channel) {
  if (!['browser', 'scanner'].includes(channel)) throw new TypeError('Unknown channel')
  const session = { iss: 'https://issuer.example.org', sub: 'example-subject' }
  const grant = { id: 'document-access-1001', document: '2837' }
  const body = documentApproval(session, grant)
  const digest = actionDigest(body.action)
  const created = 1_800_000_000
  const operation = {
    channel, session, clientId: 'document_app', grant, digest, created,
    deadline: created + body.expires_in, eligible: true, state: 'waiting'
  }

  // The issuer supplies the scanner challenge. The application prepares a
  // fresh nonce before a browser approval. These values are synthetic.
  const scanner = channel === 'scanner'
  if (scanner) {
    operation.request = {
      request_id: 'approval-example-1001', challenge: 'synthetic-request-challenge',
      expires_at: operation.deadline, action: { ...body.action, digest }
    }
  } else {
    operation.nonce = 'synthetic-browser-nonce'
  }

  // Simulate the output of a trusted backend verifier. A real adapter must
  // verify the signed token before passing claims to the application.
  const claims = {
    iss: session.iss, aud: operation.clientId, sub: session.sub,
    iat: created + 5, auth_time: created + 5, exp: created + 305,
    jti: 'syntheticDecision00001', veyns_intent: 'action', veyns_presence: true,
    veyns_action: { digest }, amr: [scanner ? 'veyns:palm' : 'veyns:browser'],
    ...(scanner
      ? { request_id: operation.request.request_id, request_nonce: operation.request.challenge }
      : { nonce: operation.nonce })
  }
  const approved = scanner
    ? { status: 'approved', ...structuredClone(operation.request),
        required_method: 'palm', decision_id: claims.jti, verified: claims }
    : { status: 'approved', verified: claims }
  return { operation, body, approved, now: created + 6 }
}

function matches(op, result, now) {
  const c = result.verified
  if (!c || !op.session.iss || !op.clientId || !op.session.sub
      || c.iss !== op.session.iss || c.aud !== op.clientId || c.sub !== op.session.sub
      || c.veyns_intent !== 'action' || c.veyns_presence !== true
      || !Array.isArray(c.amr) || typeof c.jti !== 'string' || !c.jti
      || ![op.created, op.deadline, now, c.iat, c.exp, c.auth_time].every(Number.isSafeInteger)
      || c.auth_time < op.created || c.auth_time > c.iat || c.iat > now
      || c.exp <= now || now - c.auth_time >= 300 || now >= op.deadline) return false

  const expected = actionDigest(documentApproval(op.session, op.grant).action)
  if (op.digest !== expected || c.veyns_action?.digest !== expected) return false
  if (op.channel === 'browser') {
    return c.amr.includes('veyns:browser') && !!op.nonce && c.nonce === op.nonce
      && /^[A-Za-z0-9_-]{22}$/.test(c.jti)
  }
  const original = op.request
  return op.channel === 'scanner' && !!original?.request_id && !!original.challenge
    && c.amr.includes('veyns:palm')
    && result.required_method === 'palm' && result.decision_id === c.jti
    && result.request_id === original.request_id && c.request_id === original.request_id
    && result.challenge === original.challenge && c.request_nonce === original.challenge
    && result.expires_at === original.expires_at && now < original.expires_at
    && original.action?.digest === expected && result.action?.digest === expected
}

// Input comes from the backend adapter, never from caller-supplied JSON.
// The browser adapter maps the SDK outcome to an internal status. The scanner
// adapter reads status on the backend and verifies the decision on approval.
export function record(op, result, now) {
  if (op.state !== 'waiting') return op.state
  if (!result) return 'uncertain'
  if (['pending', 'verifying'].includes(result.status)) return 'waiting'
  if (['denied', 'cancelled', 'expired', 'failed'].includes(result.status)) {
    op.state = result.status
    return op.state
  }
  if (result.status !== 'approved' || !matches(op, result, now) || op.eligible !== true) {
    op.state = 'refused'
    return op.state
  }

  // One in-memory record stands in for a database transaction. Store the
  // grant and the exact acknowledgment together before any delivery attempt.
  const operation_id = op.grant.id
  const id = result.verified.jti
  op.receipt = op.channel === 'browser'
    ? { path: '/v1/actions/consume', body: { jti: id, action_digest: op.digest, operation_id } }
    : { path: '/v1/approvals/' + encodeURIComponent(op.request.request_id) + '/ack',
        body: { decision_id: id, operation_id } }
  op.access = { subject: op.session.sub, document: op.grant.document }
  op.state = 'committed'
  return op.state
}

// The backend sends the saved receipt with the same client credential. Only
// retry delivery after a lost response. Never call the grant step again.
export function acknowledge(op, reply) {
  if (op.state !== 'committed') return op.state
  if (!reply) return 'retry'
  if (reply.status !== 200 || reply.body?.acknowledged !== true) return 'reconcile'
  if (op.channel === 'scanner' && (reply.body.request_id !== op.request.request_id
      || reply.body.decision_id !== op.receipt.body.decision_id)) return 'reconcile'
  op.state = 'acknowledged'
  return op.state
}

if (import.meta.main) {
  console.log('Simulation only. Each scenario starts with a fresh operation.')
  for (const channel of ['browser', 'scanner']) {
    const { operation, approved, now } = exampleApproval(channel)
    console.log(channel, 'lost reply', record(operation, null, now))
    console.log(channel, 'verified approval', record(operation, approved, now))
    const savedGrant = operation.access
    record(operation, approved, now)
    console.log(channel, 'duplicate delivery kept the original grant', operation.access === savedGrant)
    console.log(channel, 'lost acknowledgment', acknowledge(operation, null), 'POST', operation.receipt.path)
    const body = { acknowledged: true }
    if (channel === 'scanner') {
      body.request_id = approved.request_id
      body.decision_id = approved.decision_id
    }
    console.log(channel, 'retry', acknowledge(operation, { status: 200, body }))
  }
  for (const status of ['cancelled', 'denied', 'expired']) {
    const { operation, now } = exampleApproval('scanner')
    console.log(record(operation, { status }, now), 'access granted', !!operation.access)
  }
}

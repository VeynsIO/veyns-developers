import { expect, test } from 'bun:test'
import { documentApproval, actionDigest } from '../identity/action.mjs'
import { exampleTicket, confirmDelivery, admit } from '../direct-palm/admission.mjs'

test('A retry uses the same operation and canonical action', () => {
  const operation = { id: 'document-access-1001', document: '2837' }
  const session = { sub: 'example-subject' }
  const body = documentApproval(session, operation)
  expect(body.subject).toBe(session.sub)
  expect(body.idempotency_key).toBe(operation.id)
  expect(documentApproval(session, operation)).toStrictEqual(body)
  expect(actionDigest(body.action)).toBe('tfrJb3j8dw9_yepgAGGnLeMxj5kg6WawjViIR9jY-e0')
  expect(actionDigest({ statement: 'Grant access' })).toBe('w0PIcoainHE8Rtm3ZFaYaPH4sm3WVASQHzTfM9eX2bw')
})

test('Action digest preserves array order, Unicode and recursively sorted keys', () => {
  const statement = 'عرض الوثيقة'
  const foo = [true, 0, { doc: 'É' }]
  const bar = { 2: 'A', 10: 'B' }
  const expected = 'MCMPMRqg_3x7cvgrAkuPKKvpSbdn3XMKI12feNR0_Fk'
  expect(actionDigest({ statement, details: { foo, bar } })).toBe(expected)
  expect(actionDigest({ statement, details: { bar, foo } })).toBe(expected)
  expect(actionDigest({ statement, details: { bar, foo: [...foo].reverse() } })).not.toBe(expected)
  expect(() => actionDigest({ statement, details: { foo: Infinity } })).toThrow(TypeError)
})

const ack = { status: 200, body: { success: true, state: 'ACKED' } }
function fixture() {
  const ticket = exampleTicket()
  const { station, attempt, origin, palmId } = ticket
  return {
    ticket,
    request: { origin, station, attempt },
    action: { origin, station, stationActive: true, state: 'PENDING', expiresAt: 30 },
    match: { status: 200, body: { success: true, palmId } }
  }
}

test('Only the expected ACK can activate a pending ticket', () => {
  const { ticket, request, action, match } = fixture()
  for (const field of ['station', 'attempt', 'origin']) {
    expect(confirmDelivery(ticket, { ...request, [field]: 'other' }, ack)).toBe(false)
  }
  for (const reply of [match, { status: 503, body: ack.body },
    { status: 202, body: { success: false, state: 'PROCESSING' } }]) {
    expect(confirmDelivery(ticket, request, reply)).toBe(false)
  }
  expect(admit(ticket, action, match, 2)).toBe(false)
  expect(ticket.used).toBe(false)
  expect(confirmDelivery(ticket, request, ack)).toBe(true)
  expect(admit(ticket, action, match, 3)).toBe(false)
  expect(ticket.status).toBe('ACTIVE')
})

test('A match cannot be used for a different station, population or person', () => {
  const { ticket, request, action, match } = fixture()
  confirmDelivery(ticket, request, ack)
  for (const edit of [{ origin: 'https://other.example.org' }, { station: 'gate-2' },
    { stationActive: false }, { expiresAt: 2 }]) {
    expect(admit(ticket, { ...action, ...edit }, match, 2)).toBe(false)
  }
  for (const response of [{ status: 503, body: match.body },
    { status: 200, body: { success: false, palmId: ticket.palmId } },
    { status: 200, body: { success: true, palmId: 'u_000000000000000000000000000000' } }]) {
    expect(admit(ticket, { ...action }, response, 2)).toBe(false)
  }
  ticket.eligible = false
  expect(admit(ticket, action, match, 2)).toBe(false)
  expect(ticket.used).toBe(false)
})

test('Entry is consumed once even after a repeated receipt or new action', () => {
  const { ticket, request, action, match } = fixture()
  confirmDelivery(ticket, request, ack)
  expect(admit(ticket, action, match, 2)).toBe(true)
  expect(admit(ticket, action, match, 2)).toBe(false)
  confirmDelivery(ticket, request, ack)
  expect(admit(ticket, { ...action, state: 'PENDING' }, match, 3)).toBe(false)
})

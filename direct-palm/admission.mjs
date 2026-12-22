// Offline example of local ticket policy after a dual-hand enrollment.
// The terminal and service adapters are outside this example. They supply
// verified receipts and responses from the configured HTTPS server only.
// Never accept these fields as proof from a browser or an untrusted reader.

export function exampleTicket() {
  return {
    origin: 'https://palm.example.org',
    attempt: 'enrollment-01',
    station: 'gate-1',
    palmId: 'u_012345678901234567890123456789',
    status: 'PENDING',
    eligible: true,
    used: false
  }
}

// The trusted backend associates the reply with its original request.
// The ACK response itself contains only success and state.
export function confirmDelivery(ticket, request, response) {
  if (ticket.status !== 'PENDING' || request.origin !== ticket.origin
      || request.station !== ticket.station || request.attempt !== ticket.attempt
      || response.status !== 200 || response.body?.success !== true
      || response.body.state !== 'ACKED') return false
  ticket.status = 'ACTIVE'
  return true
}

// Each call represents a single completed lookup for a fresh pending action.
// In production check eligibility and consume the action and ticket together
// in a durable database transaction, including concurrent requests.
export function admit(ticket, action, response, now) {
  if (action.state !== 'PENDING' || !Number.isFinite(action.expiresAt)
      || !Number.isFinite(now) || action.expiresAt <= now) return false
  action.state = 'DENIED'
  if (action.stationActive !== true || action.station !== ticket.station
      || action.origin !== ticket.origin || ticket.status !== 'ACTIVE'
      || ticket.eligible !== true || ticket.used !== false
      || response.status !== 200 || response.body?.success !== true
      || typeof ticket.palmId !== 'string' || !/^u_[0-9a-f]{30}$/.test(ticket.palmId)
      || response.body.palmId !== ticket.palmId) return false
  action.state = 'ADMITTED'
  ticket.used = true
  return true
}

if (import.meta.main) {
  console.log('Simulated ticket admission. No reader or Palm Server is connected.')
  const ticket = exampleTicket()
  const request = { origin: ticket.origin, station: ticket.station, attempt: ticket.attempt }
  const action = () => ({
    origin: ticket.origin, station: ticket.station, stationActive: true,
    state: 'PENDING', expiresAt: 30
  })
  const syntheticMatch = () => ({ status: 200, body: { success: true, palmId: ticket.palmId } })
  console.log('Before acknowledgment', admit(ticket, action(), syntheticMatch(), 1))
  confirmDelivery(ticket, request, { status: 200, body: { success: true, state: 'ACKED' } })
  console.log('First entry', admit(ticket, action(), syntheticMatch(), 2))
  console.log('Repeated entry', admit(ticket, action(), syntheticMatch(), 3))
}

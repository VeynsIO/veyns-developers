// Offline backend example. No network requests, tokens or real account records.

// Input comes from the stored JSON action. Keep key order deterministic at
// every depth, including numeric-looking keys. Array order remains significant.
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value !== null && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ':' + canonical(value[key])
    ).join(',') + '}'
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean'
    || Number.isFinite(value)) return JSON.stringify(value)
  throw new TypeError('Expected a JSON value')
}

// Use only after reading back the saved operation. Verifying a digest alone
// does not authenticate a decision. See the verification steps in README.md.
export function actionDigest({ statement, details }) {
  return new Bun.CryptoHasher('sha256')
    .update(canonical({ statement, details: details ?? null }))
    .digest('base64url')
}

export function documentApproval(session, operation) {
  // Both arguments represent records from the backend, never browser input.
  return {
    subject: session.sub,
    idempotency_key: operation.id,
    expires_in: 120,
    action: {
      statement: 'Allow access to document ' + operation.document,
      details: { document: operation.document }
    }
  }
}

if (import.meta.main) {
  const example = documentApproval(
    { sub: 'example-subject' },
    { id: 'document-access-1001', document: '2837' }
  )
  console.log('Synthetic POST /v1/approvals body')
  console.log(JSON.stringify(example, null, 2))
  console.log('Expected action digest', actionDigest(example.action))
}

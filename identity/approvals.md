# Action approvals

The [example](approvals.mjs) grants access to a document once, even if the application receives the same approval twice. Run it from the repository root with Bun 1.5.0.

```sh
bun identity/action.mjs
bun identity/approvals.mjs
```

The first command prints a sample request and its digest. The second simulates browser and palm decisions in memory. It uses synthetic claims in place of a token verifier. In a live application only the backend verifier can populate `verified`. Never accept that field from a client.

## Prepare the operation

On the backend, load the user and document from trusted records. Check access rights and save the action, operation ID, issuer, client ID, subject and deadline. Choose the approval method before sending the request.

### Browser

Show the action before the [Approve with Veyns button](https://id.veyns.io/docs/buttons). Keep the action and expected result on your backend.

1. Bind a fresh nonce to the browser session. Call `veyns.approve(action, { clientId, issuerBase, nonce, method: 'browser' })` from a click handler.
2. Send `tokens.id_token` to the backend. Verify the token, require `veyns:browser` in `amr` and consume the original nonce once.
3. If the popup closes, check the saved outcome before retrying. Use a fresh nonce for a new attempt. Same-tab return is available for sign-in only.

### Palm

The application needs palm access. The user needs current consent and an enrolled scanner. Keep the palm requirement if the reader is unavailable.

1. Send the [request body](action.mjs) to `POST /v1/approvals` with the backend credential. Save the request ID, challenge, action digest and expiry. If the response is lost, retry with the same body and idempotency key.
2. Poll `GET /v1/approvals/{request_id}` every two to three seconds while the status is `pending` or `verifying`. Only `approved` carries a decision to verify.
3. Verify the signed decision. Require `veyns:palm` in `amr`. Compare `request_id`, `request_nonce` and `jti` with the saved request ID, challenge and returned decision ID.
4. To cancel, send an empty JSON object to `POST /v1/approvals/{request_id}/cancel`. Closing the window leaves the request active. If cancellation overlaps approval, read the request again before acting.

## Verify and apply the decision

1. Verify the signature with a JOSE library, the registered algorithm and the trusted issuer's keys. Check issuer, audience, subject, issue time, expiry, authentication freshness and the method-specific claims above.
2. Require `veyns_intent=action` and `veyns_presence=true`. Recompute `veyns_action.digest` from the saved action. For palm approval, also compare it with the digest in the original response.
3. Recheck the document permissions and operation deadline. Reject cancelled, denied, expired or unverifiable decisions.
4. Grant access and record the acknowledgment in one transaction. Enforce unique operation and receipt IDs across workers. On duplicate delivery, return the recorded outcome.

If an external service times out, query it with the original operation ID before acknowledging or retrying the operation.

## Acknowledge the outcome

After recording the result, send the appropriate acknowledgment with the backend credential.

| Method | POST endpoint | Fields |
|---|---|---|
| Browser | `/v1/actions/consume` | `jti`, `action_digest`, `operation_id` |
| Palm | `/v1/approvals/{request_id}/ack` | `decision_id`, `operation_id` |

Require HTTP 200 with `acknowledged: true` and matching identifiers. Retry a lost acknowledgment with the original operation ID and payload. Resolve conflicts against the saved outcome without repeating the grant.

Keep credentials and private approval URLs out of client code and logs. See the [approval protocol](https://id.veyns.io/developer-approvals.md) and [OpenAPI specification](openapi.json) for the complete verification rules.

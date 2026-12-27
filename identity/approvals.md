# Action approvals

The [example](approvals.mjs) grants access to a document once, even if the application receives the same approval twice. Run it from the repository root with Bun 1.5.0.

```sh
bun identity/action.mjs
bun identity/approvals.mjs
```

The first command prints a sample request and its digest. The second simulates browser and palm decisions in memory. It uses synthetic claims in place of a token verifier. In a live application only the backend verifier can populate `verified`. Never accept that field from a client.

## Prepare the operation

On the backend, load the user and document from trusted records. Check permissions and choose the approval method. Save the issuer, client ID, subject, operation ID, deadline and exact action before sending it.

Show the terms in `statement` and save their exact values in `details`. For an invoice, show the payee, destination, amount and currency in both approval methods. Include those values, a stable payee ID, the invoice ID and its revision in `details`. If a term changes, request a new approval.

### Browser

Show the action beside the [Approve with Veyns button](https://id.veyns.io/docs/buttons).

1. Bind a fresh nonce to the browser session. Call `veyns.approve(action, { clientId, issuerBase, nonce, method: 'browser' })` from a click handler.
2. Send `tokens.id_token` to the backend. Verify the token, require `veyns:browser` in `amr` and consume the original nonce once.
3. If the popup closes, check the saved outcome before retrying. Use a fresh nonce for a new attempt. Same-tab return is available for sign-in only.

If you prepare authorization directly, require HTTP 201 with a nonempty `authorization_url` from `POST /v1/authorize/prepare`. Before navigating, check the origin against `veyns_web_origin` in the trusted issuer’s discovery document. If the field is absent, use the issuer origin. Require the exact path `/authorize`. Reject URLs containing a username or password.

### Palm

The application needs palm access. The user needs current consent and an enrolled scanner. Keep the palm requirement if the reader is unavailable.

1. Send the [saved request body](action.mjs) to `POST /v1/approvals` with the backend credential. On HTTP 201, save `request_id`, `challenge`, `action.digest` and `expires_at`. Check the returned statement and digest against the saved action.
2. If the creation reply is lost, resend the same body with the original idempotency key. HTTP 201 returns the request in its current state, which can already be `approved`. Changing the subject, action or expiry under the same key returns HTTP 409.
3. Poll `GET /v1/approvals/{request_id}` every two to three seconds while the status is `pending` or `verifying`. Stop without granting access on `denied`, `cancelled`, `expired` or `failed`. Treat an unknown status or incomplete reply as unresolved.
4. On `approved`, require a signed `decision` JWT and a nonempty `decision_id`, including on a creation retry. Verify the JWT and require `veyns:palm` in `amr`. Match `request_id` to the saved request, `request_nonce` to the challenge and `jti` to `decision_id`.
5. To cancel, send an empty JSON object to `POST /v1/approvals/{request_id}/cancel`. Closing the window leaves the request active. If cancellation overlaps approval, read the request again and reconcile the outcome.

Set `expires_in` between 30 and 300 seconds. The default is 300 seconds. A signed decision expires five minutes after the scan. The issuer retains the request for seven days. An `approved` record can outlive the signed decision.

Coordinate polling across workers. Leave room for cancellations and acknowledgments. On HTTP 429 or 503, increase the delay and vary it across workers. When you rotate the backend secret, update every worker. The old secret stops working immediately.

## Verify and apply the decision

1. Verify the signature with a JOSE library, the registered algorithm and the trusted issuer's keys. Check issuer, audience, subject, issue time, expiry, authentication freshness and the method-specific claims above.
2. Require `veyns_intent=action` and `veyns_presence=true`. [Recompute the digest](action.mjs) from the saved statement and details. Match it to the signed `veyns_action.digest`. For palm approval, also compare it with `action.digest` on creation and each read.
3. Recheck permissions and the operation deadline. Stop if any check fails. If the operation already has an outcome, return that result.
4. In one transaction, grant access, record the outcome and save the pending acknowledgment. Enforce unique operation and receipt IDs across workers.

If an external service times out, query it with the original operation ID before acknowledging or retrying the operation.

## Acknowledge the outcome

Send the saved acknowledgment with the same application's backend credential. Both endpoints require HTTP 200 and `acknowledged: true` for success.

| Method | POST endpoint | Request fields | Response checks |
|---|---|---|---|
| Browser | `/v1/actions/consume` | `jti`, `action_digest`, `operation_id` | Associate the confirmation with the stored operation. The reply contains only the confirmation flag. |
| Palm | `/v1/approvals/{request_id}/ack` | `decision_id`, `operation_id` | Match `request_id` and `decision_id` to the saved request and verified decision. |

Send the first browser acknowledgment before the token expires. If either reply is lost, resend only the acknowledgment with the original operation ID and payload. If the server reports a conflict or an unknown receipt, or the palm reply has missing or mismatched IDs, reconcile the response with the saved outcome. Never grant access again to resolve an acknowledgment error.

Keep the backend credential on the server. Exclude credentials and private approval URLs from logs. See the [approval protocol](https://id.veyns.io/developer-approvals.md) and [OpenAPI specification](openapi.json) for the complete verification rules.

# Direct Palm

Your native app captures a palm with a licensed reader. Your backend sends the capture to the assigned Palm Server and maps the returned `palmId` to a local account. Your application controls access.

## Configure the integration

1. [Request the reader SDK](https://veyns.io/contact/hardware-api). Confirm the reader model, operating system, CPU architecture, license and enrollment profile.
2. Ask the operator for the HTTPS origin, trusted certificate chain and an API token with the `enroll` and `authenticate` scopes. The [four API operations](openapi.json) require an identity installation with payments disabled and direct identification enabled in `auth_only` mode.
3. Keep the token on your backend and the recovery key on the originating capture client. Credentials on one deployment share a gallery. Use separate deployments when customers require isolated galleries.
4. Explain how you use and retain biometric data, how users can withdraw consent and which alternatives they have. If the site enforces signed consent, obtain a fresh `X-Veyns-Biometric-Consent` assertion from the trusted issuer for every request, including retries. The assertion covers the method, path, exact body and bearer credential.

## Enroll both hands

Authenticate the terminal and validate the user or ticket. Bind the enrollment to those records and the server origin. Before sending, the capture client saves the `clientEnrollmentId`, exact request and recovery key. Forward the original JSON bytes unchanged over HTTPS.

| Step | POST path | Handling |
|---|---|---|
| Enroll | `/api/tee/templates/enroll/unique` | Return the full response to the originating client. Keep the account link inactive. |
| Recover a lost response | `/api/tee/templates/enrollments/{clientEnrollmentId}/recover` | Use the same attempt, terminal and key. Forward the client’s signed request and return the full response to that client. |
| Acknowledge delivery | `/api/tee/templates/enrollments/{clientEnrollmentId}/ack` | The client saves, decrypts and verifies the receipt, then signs the acknowledgment. |

Activate the link only when the acknowledgment for that attempt returns HTTP 200 with `success: true` and `state: "ACKED"`.

Multiple people can share a reader. Neither its serial number nor a duplicate enrollment response proves account ownership. If the original client is unavailable, contact the operator to recover the enrollment.

## Identify a person

1. Create a short-lived operation bound to the session and authenticated terminal.
2. Obtain consent and a fresh scan. Forward the complete capture from your backend to `POST /api/v2/authenticate`.
3. Require HTTP 200, `success: true` and a valid top-level `palmId` in the server response. Ignore display messages, scores and identifiers supplied by the browser.
4. Look up the account by `(server origin, palmId)`. Check eligibility and record the action once in the same transaction.

## Errors and retries

| Response | Action |
|---|---|
| No match, including HTTP 200 with `success: false` | Deny the action. Offer a new scan only if policy permits. |
| Authentication 428 with `BIOMETRIC_STEP_UP_REQUIRED` | Keep the same operation open. Capture the requested hands if the retry policy allows it. |
| Authentication 409 or 422 | Deny the action. Check the server mode, capture profile and rejection code. |
| Enrollment timeout or `OUTCOME_UNKNOWN` | Recover the original attempt with a signed request. Never issue a new enrollment ID for a lost response. |
| Recovery 202 with `PROCESSING` | Wait and retry recovery for the same attempt. |
| Recovery 404 or 409, duplicate enrollment or `RECONCILIATION_REQUIRED` | Keep the link inactive and refer the original attempt to the operator. |
| Lost acknowledgment response | Retain the verified receipt and retry the same signed acknowledgment. |
| 401 or 403 | Check the token and scope. For a consent rejection, obtain a fresh assertion. |
| Service busy | Respect `Retry-After` when supplied. Resolve the original operation before starting another. |

Keep credentials, captures and protected receipts out of logs.

## Offline example

Run the [ticket example](admission.mjs) from the repository root with Bun 1.5.0.

```sh
bun direct-palm/admission.mjs
```

The simulation rejects entry before acknowledgment, admits the guest once and rejects the second attempt. It uses synthetic records and runs without a reader or network connection.

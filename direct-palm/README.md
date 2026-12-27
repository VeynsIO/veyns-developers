# Direct Palm

Your native app captures a palm with a licensed reader. Your backend sends the capture to the assigned Palm Server and maps the returned `palmId` to a local account. Your application decides whether to grant access.

The [Direct Palm 3.0.0 contract](openapi.json) covers the `direct` deployment in `auth_only` mode with the `dual_hand_high_assurance` enrollment profile. Regional Veyns ID, payment services and legacy single-hand enrollment use separate integrations.

## Configure the site

1. [Request the reader SDK](https://veyns.io/contact/hardware-api). Confirm the model, operating system, CPU architecture, license and capture profile.
2. Obtain the site's HTTPS origin, trusted certificate chain, consent issuer details and two expiring bearer tokens from the operator. Keep both tokens on your backend. Each token has one scope. Keep both scopes active when rotating credentials.
3. Agree on the gallery, retention period and withdrawal process with the operator. Explain these to users before capture and offer an alternative to palm recognition.
4. Confirm whether identification requires one hand or both. Enrollment always requires one left and one right palm.

| POST path | Token scope | Purpose |
|---|---|---|
| `/api/tee/templates/enroll/unique` | `enroll` | Submit both hands for one person |
| `/api/tee/templates/enrollments/{clientEnrollmentId}/recover` | `enroll` | Recover the original receipt |
| `/api/tee/templates/enrollments/{clientEnrollmentId}/ack` | `enroll` | Acknowledge verified delivery |
| `/api/v2/authenticate` | `authenticate` | Identify a person |

Every POST requires a fresh signed `X-Veyns-Biometric-Consent` assertion from the site's trusted issuer, including recovery, acknowledgment and every retry. The assertion covers the method, path, exact body bytes and bearer credential. Obtain it after selecting the token and preparing the request. Forward the original JSON bytes over HTTPS with a known content length, without cookies or query parameters. A consent checkbox alone cannot authorize a request.

## Enroll both hands

Authenticate the terminal and validate the local user or ticket. Bind the attempt to that record, the terminal and the server origin. Before sending the request, the capture client securely stores the `clientEnrollmentId`, exact request and recovery key. The private key stays on the originating client.

Return the complete enrollment or recovery response to that client. Keep the account link inactive while it checks the following fields.

| Field in the HTTP 200 response | Required value |
|---|---|
| `success`, `dualHandRequired`, `dualHandComplete` | All three are `true`. Both hands are stored. Delivery still needs acknowledgment. |
| `palmId`, `userId` | A valid top-level `palmId` and its matching compatibility alias |
| `clientEnrollmentId` | Original attempt ID |
| `enrolledHands` | Exactly one `LEFT` and one `RIGHT` |
| `enrollmentReceipt` | Complete protected envelope |
| `receiptDigest` | SHA-256 of the exact decrypted receipt bytes, expressed as 64 lowercase hexadecimal characters |
| `replayed` | Must be `true` on successful recovery |

The envelope has `version` 1, `keyAlgorithm` set to `RSA-OAEP-256-MGF1-SHA1`, `contentAlgorithm` set to `AES-256-GCM`, and nonempty Base64 fields `encryptedKey`, `iv` and `ciphertext`. The IV is 12 bytes. The originating client saves the envelope securely, decrypts it and verifies the digest before parsing the plaintext. The plaintext has `version` 2. Check that its `clientEnrollmentId` matches the pending attempt and its `userId` equals the returned `palmId`.

Only then may the client sign the acknowledgment with its recovery key. Activate the link only after the backend receives HTTP 200 with `success: true` and `state: "ACKED"` for that attempt. The acknowledgment confirms delivery. Check permission for each application action separately.

## Identify a person

1. Create a short-lived operation bound to the session and authenticated terminal.
2. Obtain consent and a fresh capture. If the site requires both hands, they must match opposite sides of the same enrollment.
3. Require HTTP 200, `success: true` and a top-level `palmId` matching `^u_[0-9a-f]{30}$`. Reject a missing, null or malformed ID. Ignore display text, scores, compatibility aliases and browser-supplied IDs.
4. Look up the active account link by `(server origin, palmId)`. Check eligibility and record the action once in the same transaction.

## Errors and retries

| Response | Action |
|---|---|
| Authentication HTTP 200 with `success: false` | Deny the action. `BIOMETRIC_NO_MATCH` indicates a mismatch. `IDENTITY_INACTIVE` can mean receipt delivery is pending. An invalid capture or unavailable matcher can also return false. If the code is absent, the cause is unknown. |
| Authentication 428 with `BIOMETRIC_STEP_UP_REQUIRED` | Keep the operation pending. Capture the requested hands if the retry policy allows it. |
| Authentication 409 or 422 | Deny the action. Check the server mode, capture profile and rejection code. |
| Enrollment timeout, `OUTCOME_UNKNOWN` or incomplete HTTP 200, including an empty receipt or missing digest | Keep the link inactive. Use signed recovery with the original attempt ID, terminal and key. Never issue a new ID to resolve an uncertain result. |
| Recovery 202 with `PROCESSING` | Wait and retry signed recovery for the same attempt. |
| Recovery 404, 409 or invalid receipt, duplicate enrollment or `RECONCILIATION_REQUIRED` | Keep the link inactive. Ask the operator to reconcile the original attempt. Also contact the operator if the original client or key is unavailable. |
| Lost acknowledgment response | Retain the verified receipt and retry the same signed acknowledgment with fresh consent. |
| 401 or 403 | Check token expiry, scope and the availability of both grants. For `BIOMETRIC_CONSENT_REQUIRED`, check the issuer and request binding, then obtain a fresh assertion. |
| Service busy | Respect `Retry-After` when supplied. Resolve the original operation before starting another. |

Keep credentials, captures and protected receipts out of logs.

## Galleries and withdrawal

Duplicate detection and identification share the same deployment gallery. You cannot select a different gallery per request or token. For isolation, provision separate deployments with separate data stores.

An unacknowledged enrollment can block a duplicate while remaining inactive for identification. Duplicate checks can also reject repeated input in the same enrollment. Never link an account from a duplicate response or reader serial number. Multiple people can share a reader.

When a user withdraws consent, block local use immediately. Ask the site operator to process the withdrawal and provide a tracking reference. The four partner operations do not include deletion. Ask for confirmation of live deletion and managed backup clearance. `DELETING` means live removal is in progress. `BACKUPS_PENDING` means live removal is complete and backup clearance remains open. `COMPLETE` confirms both. Handle your own copies and account mappings under your retention policy.

## Offline example

Run the [ticket example](admission.mjs) from the repository root with Bun 1.5.0.

```sh
bun direct-palm/admission.mjs
```

The simulation rejects entry before acknowledgment, admits the guest once and rejects the second attempt. It uses synthetic records and runs without a reader or network connection.

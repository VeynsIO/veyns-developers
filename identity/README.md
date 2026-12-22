# Veyns ID

Sign-in identifies the user for your application. An approval authorizes one action for that user. Your backend receives a signed token or decision without handling palm scans or templates.

## Register an application

1. Read the [region catalogue](https://id.veyns.io/regions.json). Offer new users the countries enabled in each active region. Route returning users to their original issuer.
2. In [Applications](https://id.veyns.io/console), register the exact HTTPS origin and redirect URI. Publish the requested DNS TXT record for each hostname and select **Verify domain**.
3. Store the client ID with its regional issuer. Load the issuer's endpoints and signing keys through `/.well-known/openid-configuration`.

## Authenticate a user

The [passkey example](web-signin/README.md) uses the [browser SDK](https://id.veyns.io/veyns.js) and a Bun backend. For other clients, see the [integration guide](https://id.veyns.io/docs/quickstart) and [OpenAPI specification](openapi.json).

1. Generate a random nonce on the backend and bind it to the initiating browser session.
2. Start sign-in with the SDK. If you implement the OpenID Connect authorization code flow directly, use PKCE with S256 and verify `state` on return.
3. Verify the ID token with an OpenID Connect library. Check the signature against the configured algorithm and issuer keys. Validate the issuer, audience, time claims, authentication freshness and nonce.
4. Require `veyns_intent=login`, `veyns_presence=true` and the requested method in `amr`. Consume the nonce once before creating the application session.

Use the verified pair `(iss, sub)` as your account key. For the same application and issuer, passkey and linked palm sign-in identify the same account.

## Require a palm

[Request palm access](https://veyns.io/contact/palm-access) for the registered application. The user needs a passkey, current consent and an [enrolled reader in Veyns Auth](https://id.veyns.io/guide/set-up-reader).

Set `method: 'palm'` in the SDK request. Require `veyns:palm` in the verified token's `amr`. If the reader is unavailable, follow the application's recovery policy.

## Approve an action

Choose the method on the backend. Both methods require a backend credential to acknowledge the outcome. Keep it in your server's secret manager.

| Method | Request | After recording the outcome |
|---|---|---|
| [Browser approval](https://id.veyns.io/docs/browser-approval) | Call `veyns.approve()` from a user gesture | Consume the receipt with `POST /v1/actions/consume` |
| [Palm approval](https://id.veyns.io/docs/palm-approvals) | Create a request with `POST /v1/approvals` | Acknowledge the decision with `POST /v1/approvals/{request_id}/ack` |

The [approval example](approvals.md) covers verification, cancellation and retries for both methods. Use the [approval protocol](https://id.veyns.io/developer-approvals.md) for the full list of required claims and request fields.

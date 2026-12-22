# Veyns developer guides

Use [Veyns ID](identity/README.md) to sign users in or request approval for a specific action. Use [Direct Palm](direct-palm/README.md) when your application operates the reader and manages its own accounts.

| Capability | Integration guide | Example |
|---|---|---|
| Authentication | [Veyns ID sign-in](https://id.veyns.io/docs/quickstart) | [Create a session with a passkey](identity/web-signin/README.md) |
| Approvals | [Veyns ID approvals](https://id.veyns.io/docs/palm-approvals) | [Approve an action in the browser or Veyns Auth](identity/approvals.md) |
| Palm recognition | [Direct Palm](https://veyns.io/developers/direct-palm) | [Check admission after a palm match](direct-palm/admission.mjs) |

## Passkey sign-in

The [Bun example](identity/web-signin/README.md) uses the browser SDK to sign in with a passkey. The backend verifies the ID token before it creates a session. No reader is required.

Use Bun 1.5.0 for the local tests and examples.

```sh
cd identity/web-signin
bun ci --ignore-scripts
bun test
```

For live sign-in, [register your application](https://id.veyns.io/console) and follow the [website setup instructions](identity/web-signin/README.md).

## Offline examples

Run these commands from the repository root. They use synthetic data and require no account, reader or network connection.

| Command | Result |
|---|---|
| `bun identity/action.mjs` | Prints an approval request and its action digest |
| `bun identity/approvals.mjs` | Shows how to handle cancellation and retries without granting access twice |
| `bun direct-palm/admission.mjs` | Admits a ticket holder once after enrollment acknowledgment |

## API references

| OpenAPI specification | Account lookup |
|---|---|
| [Veyns ID](identity/openapi.json) | Use the verified issuer and the application's subject identifier |
| [Direct Palm](direct-palm/openapi.json) | Use the assigned Palm Server origin and the returned `palmId` |

Your backend checks access rights before it performs the requested operation.

## App listings and support

Follow the [submission guide](publishing/README.md) to list an app in [Veyns Apps](https://veyns.io/apps). Directory review is separate from application registration and palm access.

[Contact Veyns](https://veyns.io/contact) for integration support or [report a security issue privately](SECURITY.md).

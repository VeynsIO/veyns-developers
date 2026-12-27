# Veyns developer guides

Use [Veyns ID](identity/README.md) to sign users in or request approval for a specific action. Use [Direct Palm](direct-palm/README.md) when your application operates the reader and manages its own accounts.

| Capability | Integration guide | Example |
|---|---|---|
| Authentication | [Veyns ID sign-in](https://id.veyns.io/docs/quickstart) | [Create a session with a passkey](identity/web-signin/README.md) |
| Approvals | [Veyns ID approvals](https://id.veyns.io/docs/palm-approvals) | [Simulate browser and palm approvals](identity/approvals.md) |
| Palm recognition | [Direct Palm](https://veyns.io/developers/direct-palm) | [Simulate admission after a palm match](direct-palm/admission.mjs) |

## Passkey sign-in

The [Bun example](identity/web-signin/README.md) uses the browser SDK to sign in with a passkey. The backend verifies the ID token before it creates a session. No reader is required.

Use Bun 1.5.0 for the local tests and examples.

```sh
cd identity/web-signin
bun ci --ignore-scripts
bun test
```

For live sign-in, [register your application](https://id.veyns.io/console) and follow the [website setup instructions](identity/web-signin/README.md).

Use the [Veyns ID button guide](https://id.veyns.io/docs/buttons) to preview sign-in and approval labels in your language and copy the markup. The example serves the [button stylesheet](identity/web-signin/veyns-buttons.css) from your own website.

## Offline examples

Run these commands from the repository root. They use synthetic data and require no account, reader or network connection.

| Command | Result |
|---|---|
| `bun identity/action.mjs` | Prints an approval request and its action digest |
| `bun identity/approvals.mjs` | Shows how to handle cancellation and retries without granting access twice |
| `bun direct-palm/admission.mjs` | Admits a ticket holder once after enrollment acknowledgment |

## API references

Browse the [Veyns ID API](https://id.veyns.io/docs/api/identity) and [Direct Palm API](https://id.veyns.io/docs/api/direct-palm) or use the OpenAPI files below. Each release includes the two files and their SHA-256 checksums.

| OpenAPI specification | Account lookup |
|---|---|
| [Veyns ID](identity/openapi.json) | Use the verified issuer and the application's subject identifier |
| [Direct Palm](direct-palm/openapi.json) | Use the assigned Palm Server origin and the returned `palmId` |

Your backend verifies the result and checks access rights before it performs the requested operation. If you generate clients from these specifications, review the [change log](CHANGELOG.md) for required fields and run the [contract tests](CONTRIBUTING.md).

## App listings and support

Follow the [submission guide](publishing/README.md) to list an app in [Veyns Apps](https://veyns.io/apps). Directory review is separate from application registration and palm access.

[Contact Veyns](https://veyns.io/contact) for integration support or [report a security issue privately](SECURITY.md).

## License

Veyns Limited publishes the example code under the [MIT license](LICENSE). Keep the license and copyright notice with redistributed copies.

The Veyns name and artwork are separate from the code license. Use the supplied mark to identify Veyns ID buttons. Reader software, SDK licenses and service access are provided separately.

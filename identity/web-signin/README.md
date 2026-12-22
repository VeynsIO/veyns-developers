# Passkey sign-in with Bun

The [browser SDK](https://id.veyns.io/veyns.js) handles the passkey prompt and return to your website. The [backend](server.mjs) verifies the ID token and starts a 15-minute session. This flow requires no palm reader or client secret.

See the [button guide](https://id.veyns.io/docs/buttons) for translated labels, right-to-left text and appearance options. The [stylesheet](veyns-buttons.css) includes the Veyns mark. Keep the button disabled until a fresh challenge is ready.

## Install and test

From the repository root, run these commands with Bun 1.5.0.

```sh
cd identity/web-signin
bun ci --ignore-scripts
bun test
```

The [tests](checks.test.mjs) use a local server and temporary signing keys. You can run them before registering a domain or creating an account.

## Configure your website

Open [Applications](https://id.veyns.io/console) with your Veyns ID. Register the following values using a hostname you control.

| Setting | Example |
|---|---|
| Website origin | `https://app.example.com` |
| Redirect URI | `https://app.example.com/auth/callback` |
| ID token algorithm | `ES256` |

Publish the supplied TXT record at `_veyns.<hostname>` for each host and select **Verify domain**.

Copy [.env.example](.env.example) to `.env` in this directory. Set the three values from your registration.

| Variable | Value |
|---|---|
| `APP_ORIGIN` | Registered HTTPS origin without a trailing slash |
| `VEYNS_ISSUER` | Exact [regional issuer](https://id.veyns.io/regions.json) for this registration, without a trailing slash |
| `VEYNS_CLIENT_ID` | Client ID issued by that region |

## Run the application

1. Configure an HTTPS reverse proxy for the registered origin. Forward all paths to `http://127.0.0.1:3000` and preserve the Host header, cookies and query string. Limit request size and sign-in attempts. Exclude cookies, request bodies and query strings from logs.
2. Run `bun run start` in this directory.
3. Open your HTTPS site and select **Sign in with Veyns**. After verification the page displays the issuer, sign-in method and masked account reference.
4. Reload to restore the session. **Sign out of this example** ends the local session and leaves the Veyns ID session intact.

## Session endpoints

The [browser client](signin.js) calls these routes on your application server.

| Route | Behavior |
|---|---|
| `GET /session/veyns` | Returns the public configuration and current session summary |
| `POST /session/veyns/challenge` | Creates a single-use nonce bound to the browser cookie and replaces the previous attempt |
| `POST /session/veyns` | Verifies `id_token`, rotates the session cookie and returns a session summary |
| `POST /session/logout` | Revokes the session and clears the cookie |

The SDK handles the authorization code, PKCE and same-tab return. The backend uses `jose` to check the ES256 signature, issuer, audience, time claims, nonce, login intent, presence and `veyns:browser` method. Use the verified issuer and subject as the account key. The masked reference is for display only.

The example stores one attempt per browser in memory. A restart clears all sessions. For multiple server instances, use shared storage with atomic nonce consumption and session expiry.

## Troubleshooting

| Symptom | What to check |
|---|---|
| The popup closed | Select sign-in again to use a fresh challenge |
| The browser blocked the popup | Allow session storage and check that the registered callback matches `/auth/callback` on this origin |
| The page asks for another click | A challenge lasts five minutes from creation. After four minutes, the page refreshes it before opening a popup |
| The callback or token was refused | Check the origin, callback, DNS verification, issuer, client ID, ES256 setting and server clock |
| Sign-in stopped working after a proxy change | Check HTTPS, the Host header and cookie forwarding |

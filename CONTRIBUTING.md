# Contributing

For a documentation error, identify the file and the step that needs correction. For an example, include the Bun version, command and expected result. Use synthetic data.

Send account questions to [Veyns support](https://veyns.io/contact). Report [security issues privately](SECURITY.md).

## Local checks

Run these commands from the repository root using Bun 1.5.0.

```sh
bun test ./tests
bun identity/action.mjs
bun identity/approvals.mjs
bun direct-palm/admission.mjs
cd identity/web-signin
bun ci --ignore-scripts
bun audit
bun test
```

The root tests cover guide links, API contracts and offline examples. The sign-in tests run a local server with temporary signing keys.

## Dependency review

The sign-in server uses the Web Crypto build of `jose` for token verification. Keep the dependency version exact. Review changes to `bun.lock`, including new dependencies and integrity hashes. Run the checks above with a fresh install before merging.

For a Bun upgrade, review the runtime security advisories and verify the official release archive. Update the version in `.bun-version`, the starter manifest, the guides and the workflow together. Update the workflow checksum for the new archive. The package audit covers installed dependencies only.

## Pull requests

- Explain the change and include a reproducible example.
- Check the published [Veyns ID](https://id.veyns.io/openapi-partner-v1.json) and [Direct Palm](https://veyns.io/developers/direct-palm/openapi.json) specifications when changing an integration.
- Use example domains in documentation. Keep credentials, logs, captures, receipts, reader software, models and license files out of the repository.

Use the [publisher form](https://veyns.io/apps/publish) for app listings.

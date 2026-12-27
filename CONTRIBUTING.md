# Contributing

For a documentation error, identify the file and the step that needs correction. For an example, include the Bun version, command and expected result. Use synthetic data.

Send account questions to [Veyns support](https://veyns.io/contact). Report [security issues privately](SECURITY.md).

## Local checks

Run these commands from the repository root using Bun 1.5.0.

```sh
bun ci --ignore-scripts
bun audit
bun test ./tests
bun identity/action.mjs
bun identity/approvals.mjs
bun direct-palm/admission.mjs
cd identity/web-signin
bun ci --ignore-scripts
bun audit
bun test
```

The root tests cover guide links, API contracts and offline examples. The [response tests](tests/responses.test.mjs) validate synthetic JSON against the schema for each operation and HTTP status. Include both valid and incomplete responses when changing a contract. The sign-in tests run a local server with temporary signing keys.

Run `bun tools/check-contracts.mjs` with network access to compare the published API files and button stylesheet with this checkout. GitHub runs this check for each push and pull request and daily at 05:17 UTC.

## Releases

Use a numeric version heading such as `## 1.0.0` in [the change log](CHANGELOG.md). After all checks pass on the main branch, tag that commit with the corresponding version, for example `v1.0.0`. The release workflow verifies the tag, packages both API files and publishes their checksums.

## Dependency review

The response tests use Ajv and ajv-formats for JSON Schema validation. The sign-in server uses the Web Crypto build of `jose` for token verification. Keep dependency versions exact. Review both lockfiles, including new packages and integrity hashes. Run the checks above with a fresh install before merging.

For a Bun upgrade, review the runtime security advisories and verify the official release archive. Update the version in `.bun-version`, the starter manifest, the guides and the workflow together. Update the workflow checksum for the new archive. The package audit covers installed dependencies only.

## Pull requests

- Explain the change and include a reproducible example.
- Check the published [Veyns ID](https://id.veyns.io/openapi-partner-v1.json) and [Direct Palm](https://veyns.io/developers/direct-palm/openapi.json) specifications when changing an integration.
- Use example domains in documentation. Keep credentials, logs, captures, receipts, reader software, models and license files out of the repository.

Use the [publisher form](https://veyns.io/apps/publish) for app listings.

# Change log

## 1.0.1

27 December 2026

- Sign-in preparation requires an authorization URL. Approval responses require the action and digest. Approved requests also require a signed decision and its ID, including when retrying creation.
- The approval guide explains how to confirm browser and palm acknowledgments and retry a lost reply without repeating the operation.
- Successful Direct Palm matches require a valid top-level `palmId`. Two-hand enrollment and recovery require both hands, the attempt ID, a complete receipt and its digest.
- The Direct Palm guide covers separate credentials for enrollment and authentication and a fresh consent assertion for each request.
- The test suite checks complete and incomplete responses against the published schemas.

The Veyns ID 1.0.0 and Direct Palm 3.0.0 endpoints are unchanged. If you generate a client from OpenAPI, regenerate it and review the required fields before updating your integration.

## 1.0.0

23 December 2026

- Veyns ID and Direct Palm integration guides and OpenAPI specifications
- Browser sign-in with a Bun backend, ID token verification and session management
- Sign-in and approval button styles with localized examples
- Offline examples for action approvals and ticket admission
- Veyns Apps submission guide and listing worksheet

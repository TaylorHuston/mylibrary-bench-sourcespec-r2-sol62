# Implementation Brief: Story 01 — Sign-In & App Shell

> Technical starting assessment, not an execution plan or authorization to implement.

## Behavioral objective

- **Change:** [Story 01 — Sign-In & App Shell](change.md), approved.
- **Scope:** This standalone MyLibrary repository. Establish seeded-account sign-in, a session that survives refresh and ends on sign-out, and a signed-in shell with protected navigation and clear error states. Preserve the routes, public health check, and accessibility contract in [`PRD.md`](../../../../PRD.md); the approved Change owns the behavioral detail.
- **Assessment baseline:** `main` at `c3eccbd`, with only the approved Change present as an untracked artifact before this brief.

## Likely implementation touchpoints

| Artifact | Why it matters | Evidence |
| --- | --- | --- |
| [`src/main.tsx`](../../../../src/main.tsx) → [`src/App.tsx`](../../../../src/App.tsx) | Browser entry, page selection, sign-in form and pending feedback, session restoration on refresh, signed-in identity/navigation, and error views. | Source-confirmed: the entry mounts `App`, which renders a placeholder shell with no routing or session logic. These impacts are prospective. |
| [`server/app.ts`](../../../../server/app.ts) (`createApp`), [`vite.config.ts`](../../../../vite.config.ts) | The server must enforce access to protected data; the browser shell presents the corresponding page states. Direct navigation and session requests need to work both through Vite's dev proxy and the built Express app. | Source-confirmed: Vite proxies `/api` and `/health`; Express serves the built client and a GET catch-all when the client build exists. No auth endpoint or frontend HTTP caller was found. New endpoint names are not prescribed. |
| [`prisma/schema.prisma`](../../../../prisma/schema.prisma), [`prisma/seed.ts`](../../../../prisma/seed.ts), [`scripts/db-reset.mjs`](../../../../scripts/db-reset.mjs), [`server/db.ts`](../../../../server/db.ts) | The required seeded identities and roles need durable account records. The reset command is part of the benchmark contract; the seed and app use the same Prisma client configuration. Session persistence may touch data separately, depending on the design. | Source-confirmed: the SQLite schema has no models, the seed only probes connectivity, and reset removes the selected SQLite file and sidecars before applying schema and running the seed. No account/session table readers or writers exist in the inspected baseline. |
| [`server/health.test.ts`](../../../../server/health.test.ts), [`package.json`](../../../../package.json), prospective `features/` | Preserve the existing unauthenticated readiness regression and establish executable browser coverage for Story 01. | SourceSpec lists the Supertest readiness case as a `static-http` link to `GET /health`; direct source confirms the assertion. No executable Gherkin baseline or BDD command was found. |

## Potential blast radius

- **Public readiness:** `GET /health` uses a raw SQLite `SELECT 1` through the Prisma client, not a domain table. Shared middleware or database setup changes could affect readiness even though there is no existing account-table consumer. Keep readiness independent of sign-in.
- **Browser/HTTP boundary:** The built app's catch-all can return the shell document for a deep link; that alone says nothing about route access, error presentation, or whether an expected API response was accidentally replaced with HTML. The dev proxy and built app are separate paths to verify. Any future authenticated data interface must enforce access on the server, not rely on navigation visibility.
- **Data and scope:** Reset is destructive; verification should use an isolated test database. The existing seed has no domain fixtures. Keep this Change focused on seeded accounts and the protected shell; catalog and library functionality, the external ISBN adapter, and a new restricted page are not part of this story.
- **Evidence boundary:** SourceSpec's snapshot found zero behaviors, one recognized endpoint, zero tables, and one test. Direct source inspection also identifies the Express SPA fallback. No browser traffic, session lifecycle, or database contents were observed.

## Technical constraints and decisions

- Verify credentials server-side, keep stored credentials hashed, and use server-validated account identity and role. Invalid credentials must not disclose whether an account exists. Protect session material and ensure sign-out ends access rather than only changing client-side state.
- No relevant accepted ADR was found. Session representation, expiry, and revocation are implementation choices, not approved product behavior beyond refresh persistence and loss of access after sign-out. Consider an ADR if the choice establishes a durable app-wide security or deployment convention; none is required to start.
- No currently protected role-specific page was found. Verify the forbidden outcome at the authorization/error boundary without adding a public route solely for verification; record any resulting browser coverage gap.

## Verification and reconciliation outcomes

- **Behavior:** Prove direct protected entry while signed out, sign-in for both roles, the approved landing page and shell, refresh on a protected deep link, and loss of access after sign-out. Exercise blank and invalid credentials and repeated submission under a controlled pending response; confirm that the repeated action does not create a second attempt. Distinguish unknown-page and denied outcomes without exposing protected content, and confirm the shell remains visible on signed-in error views.
- **Supporting evidence:** Preserve the existing unauthenticated `/health` assertion. Use isolated seeded data to verify server-side authentication and session behavior, including the boundary not covered by a UI-only check. Check dev and built routing, keyboard and form accessibility, and mobile usability. Obtain fresh relevant automated results, typecheck, and lint before closeout.
- **Pillar 1:** Establish executable current-state scenarios for the approved behavior and preserved guarantees; distinguish browser coverage from focused permission/error coverage and document any gap.
- **Pillar 2:** Reinspect affected SourceSpec endpoints and data edges after implementation. If browser runtime links are captured, distinguish those observations from static links; a trace alone is not proof that an assertion passed. The graph cache is local and ignored.
- **Evidence checked for this brief:** Repository status, targeted source reads, and SourceSpec `list --match health` plus `inspect endpoint:GET:/health`. No tests or builds were run, and no service was started or database reset.

## Unknowns and handoff

No product decision is needed to hand off. Session design and the form of forbidden-state verification remain open technical choices. Return any material departure from the approved behavior to the Change for review. Implementation requires separate authorization.

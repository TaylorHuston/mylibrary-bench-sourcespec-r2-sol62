# Implementation Brief: Story 02 — Shared Book Catalog & Adding Books by ISBN

> Technical starting assessment, not an execution plan or authorization to implement.

## Behavioral objective

- **Change:** [Story 02](change.md), explicitly approved. Deliver bookmarkable catalog browsing and private book details, local-first ISBN addition with a recoverable manual fallback, and librarian-only edits and confirmed deletion. Validation errors must preserve entered values.
- **Scope and baseline:** Standalone MyLibrary repository, `main` at `ab649ff`, with only the Story 02 planning artifact untracked before this brief. Preserve Story 01 sign-in, shell, and error behavior and the [PRD](../../../../PRD.md) readiness, seed, accessibility, and external lookup contracts.

## Likely implementation touchpoints

| Artifact | Why it matters | Evidence |
| --- | --- | --- |
| [`src/App.tsx`](../../../../src/App.tsx), [`src/page-access.ts`](../../../../src/page-access.ts) | Catalog content, URL-backed list state, private ISBN detail recognition, form recovery, and role-appropriate controls. | Source-confirmed: the page map matches exact paths, Catalog renders a heading, and book links are currently unrecognized. `App` restores identity via `/api/session`; `ProtectedPage` and `pageAccess` distinguish allowed, sign-in, forbidden, and unknown views. That policy controls rendering, not data access. |
| [`server/app.ts`](../../../../server/app.ts) (`createApp`), [`server/session.ts`](../../../../server/session.ts) (`createSessionRouter`), [`vite.config.ts`](../../../../vite.config.ts) | Authenticated catalog reads and additions, librarian-only mutations, and deep links in both dev and built modes. | Source-confirmed: only session routes are mounted under `/api` before the API 404; built `GET` page navigation falls back to the SPA and Vite proxies `/api` and `/health`. The active session map is private to `createSessionRouter`; there is no shared server-side session resolver for catalog operations today. |
| [`prisma/schema.prisma`](../../../../prisma/schema.prisma), [`prisma/seed.ts`](../../../../prisma/seed.ts), [`scripts/db-reset.mjs`](../../../../scripts/db-reset.mjs) | Durable shared book identity and metadata, uniqueness across equivalent ISBN inputs, and benchmark fixtures. | Source-confirmed: `Account` is the only model and the seed only upserts accounts. Reset applies the schema and runs the seed after deleting the selected SQLite file. There are no existing book-table consumers or foreign keys. |
| Proposed ISBN lookup boundary; [PRD §2](../../../../PRD.md) and [`.env.example`](../../../../.env.example) | Canonical ISBN lookup against the configured service only after a local miss, with a bounded wait and manual recovery. | Source-confirmed contract: `GET {ISBN_API_BASE_URL}/isbn/{isbn13}.json`. No lookup integration or example configuration for it was found in the baseline. |
| [`features/sign-in.feature`](../../../../features/sign-in.feature), [`features/support/runtime.mjs`](../../../../features/support/runtime.mjs), [`server/health.test.ts`](../../../../server/health.test.ts) | Existing regression suite and a starting point for catalog verification. | Source-confirmed: suite uses a built app, loopback HTTP and disposable SQLite. The browser trace captures same-origin API/readiness requests, not server-to-provider traffic. The existing sign-in steps depend on a Catalog heading inside `main` at `/catalog`. |

## Potential blast radius

- **Session and role reuse:** Catalog access must honor the same active session, expiration, and revocation as the shell. SourceSpec and source inspection identify `POST /api/session` and `GET /api/session` as existing `Account` readers (by email and session account ID respectively) and `prisma/seed.ts#main` as the writer. `DELETE /api/session` revokes the in-memory session. Sharing the lookup for protected catalog operations can affect all three session paths; catalog work does not call for changes to account roles, credentials, or session lifetime. The loaded historical graph links 11 sign-in/navigation behaviors to `GET /api/session` via `observed-runtime-http`; that is prior request evidence, not a fresh passing run.
- **Routing and errors:** `/catalog` remains the post-login destination. A recognized book route must require sign-in even when its record is missing; a signed-in missing-book view must retain the shell. Preserve unrelated unknown and forbidden states. The SPA fallback returning HTML does not itself prove route recognition or correct API handling. Keep unauthenticated `/health` independent of catalog and provider availability.
- **Shared catalog writes:** Manual and lookup additions must converge on one canonical ISBN-13 even when two users add it close together; an add must not silently overwrite an existing record. Librarian edits keep ISBN-13 stable. Deletion affects shared list and detail reads; future shelf/review relationships are not present and their deletion policy is out of scope.

## Technical constraints and decisions

- Enforce role and session checks at the server boundary; control visibility is not authorization. Validate ISBN and metadata on the write path, and retain the user's field values when reporting validation errors.
- URL state needs reproducible filtering, ordering, and paging across refreshes and links. Apply search and sort across all matches before paging, with stable ordering when sort values tie. The Change leaves URL parameter names, page size, internal API/schema, and exact lookup timeout open.
- Prove seed and schema behavior on a disposable database; the reset script is not a safe way to update an existing working database. No accepted ADR was identified. Reusing the existing session policy does not require reopening session storage for this story.

## Verification and reconciliation outcomes

- **Browser behavior:** Exercise paging across seeded books, title/author/ISBN searches, empty results, both directions of title/year sort, and reopening URLs with search, sort and page selections intact. Follow a result to full detail and check signed-out, missing-book and signed-in shell states. Check keyboard and narrow-screen operation.
- **ISBN and validation:** Use a controlled provider to verify canonical lookup, no outbound requests for invalid input or local matches, successful lookup-and-add, and manual fallback separately for no match, outage and timeout. Exercise the required/optional fields and verify that validation feedback leaves entered values intact for correction. Confirm shared visibility across accounts and one record for equivalent or competing submissions.
- **Permissions and regressions:** Verify direct action denial with no mutation for readers and signed-out users, librarian edit visibility across accounts, and cancel versus confirmed deletion. Preserve the sign-in, session, shell and unauthenticated readiness scenarios. Check dev and built deep-link behavior.
- **Pillar 1:** Reconcile verified behavior into current executable Features without weakening the Story 01 assertions. **Pillar 2:** Inspect new route, session and data edges; capture fresh browser traces and use provider-side request evidence for outbound lookup claims. A request trace by itself is not an assertion result.
- **Evidence checked for this brief:** Git status, targeted source reads, and SourceSpec `list` and `inspect` for `table:Account` and `endpoint:GET:/api/session`. No tests or builds were run, no service started, and no database was reset.

## Unknowns and handoff

No unresolved product decision blocks implementation. Verify the provider contract with a controlled fixture before making runtime claims; provider failure behavior is not demonstrated by today's source or historical traces. Bring any material departure from the approved Change back for review. Implementation requires separate authorization.

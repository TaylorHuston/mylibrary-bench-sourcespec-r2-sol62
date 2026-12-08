# Implementation Brief: Story 03 — Personal Reading Shelves & Progress

> Technical starting assessment, not an execution plan or authorization to implement.

## Behavioral objective

- **Change:** [Story 03](change.md), explicitly approved. Give each signed-in account a durable private shelf, editable from book details and visible in My Library, and prevent catalog deletion while any shelf references the book. The Change owns status, progress, DNF, completion-date, and removal rules.
- **Scope and baseline:** Standalone MyLibrary repository, `main` at `af2ec19`, with only the Story 03 Change untracked before this brief. Preserve the existing sign-in shell, shared catalog, canonical ISBN-13, and [PRD](../../../../PRD.md) route and ISBN lookup contracts.

## Likely implementation touchpoints

| Artifact | Why it matters | Evidence / confidence |
| --- | --- | --- |
| [`src/catalog.tsx`](../../../../src/catalog.tsx) — `BookDetails`, `deleteBook`, `request` | Home for personal book controls and the existing catalog deletion result. Keep personal removal distinct from shared deletion. | Source-confirmed: details load `GET /api/books/:isbn13`; `canCurate` gates existing edit/delete controls. The deletion dialog displays a failed request's error and redirects only on success. |
| [`src/App.tsx`](../../../../src/App.tsx) — `App`, `ProtectedPage`, `Shell` | Reuse the protected `/my-library` route for the account's shelf; preserve the heading, shell, and canonical detail links. | Source-confirmed: My Library is registered and linked but renders only a heading through `ProtectedPage`; history restores trigger a session recheck. |
| [`server/app.ts`](../../../../server/app.ts) — `createApp`; [`server/session.ts`](../../../../server/session.ts) — `createSessionRouter`, `readIdentity` | Derive ownership from the active session at the server boundary for all shelf reads and writes. | Source-confirmed: the session holds `accountId` server-side, while the current resolver returns only email and role. That is enough for the catalog role check but is not an internal account-ID contract. `GET` and `POST /api/session` expose only email and role. |
| [`server/catalog.ts`](../../../../server/catalog.ts) — `createCatalogRouter`, `recordKey`, `DELETE /api/books/:isbn13` | Enforce deletion refusal at the shared write boundary, including for a deletion confirmed from a stale page. | Source-confirmed: the handler canonicalizes the ISBN and calls `prisma.book.deleteMany`, with only missing/success outcomes. Router middleware makes every `PATCH` and `DELETE` passing through it librarian-only; avoid inheriting that policy on personal shelf mutations. |
| [`prisma/schema.prisma`](../../../../prisma/schema.prisma), [`prisma/seed.ts`](../../../../prisma/seed.ts), [`scripts/db-reset.mjs`](../../../../scripts/db-reset.mjs) | Durable account-to-book ownership, one entry per account/book, and protection against dangling references or cascading shelf loss. | Source and SourceSpec confirm `Account.id` and `Book.isbn13` are existing IDs and neither model has foreign keys today. A shelf relation is proposed, not present. Reset deletes the target SQLite file before applying schema and seed. |

## Potential blast radius

- **Shared `Book` data:** SourceSpec lists catalog search/list, local-first lookup, and canonical detail reads; creation, metadata edits, deletion, and seed upserts write the same model. The intended catalog outcome change is deletion refusal, not personalized catalog search or lookup responses. The detail view needs both shared metadata and the current account's state, but shared responses must not expose other accounts' shelf data. A librarian can edit `pageCount`, which is also the proposed bound for new page-based progress entries; an edit must not silently discard existing progress.
- **Account and session data:** Sign-in reads `Account` by email, `readIdentity` reads it by ID, and seed upserts the benchmark accounts. Any change to the resolver can affect the shell and all catalog authorization. Preserve login responses, role checks, session expiry and revocation, and keep internal ownership identifiers out of the public session response unless separately justified.
- **Evidence limit:** SourceSpec linked the existing **Canceling and then confirming a deletion** scenario to `DELETE /api/books/:isbn13` via `observed-runtime-http`. This is historical request evidence, not fresh verification or evidence of the new deletion guard. The current harness traces same-origin requests from its scenario page and uses disposable SQLite and a controlled ISBN provider; if additional contexts or HTTP clients are used, confirm their coverage separately rather than assuming their requests appear in that trace.

## Technical constraints and decisions

- Authorize against the active session on every shelf operation, including direct requests. Keep private responses out of shared caches, and verify that account switching, sign-out, and browser history do not show a previous account's shelf information. Librarian role does not widen shelf access.
- Make the deletion guarantee hold at the point of mutation, including competing shelf-add and catalog-delete requests. Neither a successful shelf add followed by deletion nor a successful deletion followed by an orphaned shelf entry is acceptable. Refusal must not disclose owner identities, counts, or reading data. Preserve existing data when applying schema changes; do not use benchmark reset to upgrade an existing database.
- Represent the completion date as a calendar date without off-by-one shifts between entry, persistence, and display. Use a consistent interpretation of “today” and verify it across a date boundary. The Change does not specify handling of old page positions after a page-count correction beyond preserving user data; bring any material user-visible policy back for review rather than silently clamping or clearing values.
- No relevant accepted ADR found. API shape, data representation, and integrity mechanism remain implementation choices; a separate ADR is only useful if the chosen policy has consequences beyond this story.

## Verification and reconciliation outcomes

- **Shelf behavior:** Exercise both signed-in roles, one entry per account/book, all four statuses, the My Library empty and populated views, canonical links, persistence after refresh and sign-in, and cancel versus confirm removal. Verify two accounts can shelve the same book independently and cannot read or change each other's data, including via the server boundary. Verify signed-out and revoked sessions cannot access shelf data.
- **Reading state:** Verify a later page/percent entry replaces the current position without changing `reading`; invalid input leaves saved data intact. Verify explicit and omitted completion dates and clearing on leaving `finished`. For DNF, verify zero is accepted, missing position or a blank reason is rejected, and failed submission retains fields without changing saved state. Check accessible labeling, feedback, confirmation, and narrow-screen use.
- **Deletion and regressions:** Keep the unshelved cancel/confirm scenario. Verify a shelved book survives a confirmed librarian deletion attempt, stays blocked after only one of multiple owners removes it, and can be deleted after the last entry is removed. Verify no orphaned entry or shelf data loss when add and delete compete. Preserve shared metadata editing, catalog/lookup behavior, sign-in, and public readiness.
- **Pillar 1:** Reconcile verified shelf behavior and the revised catalog deletion rule into executable Features without weakening unaffected assertions. **Pillar 2:** Inspect resulting endpoint and data edges and capture fresh request evidence where supported. Request links complement assertions; they do not show that privacy or validation passed.
- **Evidence checked for this brief:** Git status, targeted source and Feature reads, and SourceSpec inspection of `table:Book`, `table:Account`, and `endpoint:DELETE:/api/books/:isbn13`. No tests or builds were run, no services started, and no database was touched.

## Unknowns and handoff

No unresolved product decision blocks implementation. Confirm date handling and page-count interactions where they affect observable behavior, and return any material departure from the approved Change for review. Implementation and behavior reconciliation require separate authorization.

# Implementation Brief: Story 08 — Review Flagging & Librarian Moderation

> Technical assessment, not an execution plan or implementation authorization.

## Behavioral objective

- **Approved Change:** [Story 08](change.md), in the standalone MyLibrary repository. Add review reporting and librarian moderation. Hiding removes the review from community view and its rating from both community summaries, gives the author the hide reason, and prevents author edits, deletion, or reposting. The owner's shelf, goal credit, and personal rating remain unchanged.
- **Assessment baseline:** `main` at `a38c5c5`, with only this Change directory untracked. Evidence comes from direct source inspection and the local SourceSpec graph, including previously captured browser-to-HTTP edges. No fresh test or build was run.

## Likely implementation touchpoints

| Existing touchpoint | Why it matters | Evidence |
| --- | --- | --- |
| [`Contribution`](../../../../prisma/schema.prisma), `createReviewRouter` in [`server/reviews.ts`](../../../../server/reviews.ts) | One row per account and ISBN holds optional text and rating. `PUT /api/reviews/:isbn13` upserts it and `DELETE /api/reviews/:isbn13` deletes it; both derive ownership from the session but currently have no moderation condition. These are the direct author paths that must refuse changes to hidden contributions. | Source-confirmed; SourceSpec found both writers and historic browser requests to them. |
| `createCatalogRouter` in [`server/catalog.ts`](../../../../server/catalog.ts), `ratingInputs` and `ratingSummary` in [`server/reviews.ts`](../../../../server/reviews.ts) | `GET /api/books` and `GET /api/books/:isbn13` share the aggregate calculation. Detail currently projects every written review into `reviews` and separately projects the caller's contribution into `myContribution`. Public exclusion and author-only notice are distinct concerns; filtering hidden rows from a public list must not erase the author's hidden state. | Source-confirmed, with historic browser HTTP edges. The table trace misses the list route's indirect contribution read via `ratingInputs`; the list handler and its endpoint trace confirm the aggregator call. |
| `BookDetails` in [`src/catalog.tsx`](../../../../src/catalog.tsx) and `CommunityReviews` in [`src/reviews.tsx`](../../../../src/reviews.tsx) | Detail response types, the written-review list, and the always-present author form meet here. This is the likely seam for per-review reporting and a read-only author notice in place of author actions. Shelf changes already refresh details via `onEligibilityChange`; that refresh must not restore a hidden rating. | Source-confirmed current wiring; additions proposed. |
| `Shell` / `App` in [`src/App.tsx`](../../../../src/App.tsx), `pageAccess` in [`src/page-access.ts`](../../../../src/page-access.ts), and routing in [`server/app.ts`](../../../../server/app.ts) | The shell owns role-aware navigation and `pageAccess` already models sign-in and forbidden states. A proposed moderation view needs both route gating and role-aware navigation. Proposed reporting and queue operations need independent server authorization using `readIdentity`, not client visibility or a caller-supplied role. | Source-confirmed existing access patterns; no Story 08 endpoint or HTTP edge yet. |
| `createShelfRouter` in [`server/shelf.ts`](../../../../server/shelf.ts), `goalProgress` in [`server/reading-goal.ts`](../../../../server/reading-goal.ts) | `GET /api/shelf` reads the owner's rating directly from `Contribution`; the goal counts current and previous finished reads separately. These are preservation boundaries, not new moderation consumers. | Source-confirmed; `GET /api/shelf` is also in the `Contribution` table trace. |

## Potential blast radius

- **Authorization and response scope:** Reporting is available to either signed-in role, but only for another author's visible written review. Queue reads and decisions are librarian-only. Ordinary detail responses must not carry another author's hidden text, private report data, or hide reason; the author receives the librarian's reason but not the reporter's identity or report text. Existing signed-in-only caching and access semantics still apply.
- **Visibility and ratings:** Catalog and detail summaries must agree: hiding an otherwise eligible rated review removes its rating, while hiding a text-only review leaves both summaries unchanged. This must still hold when a shelf save triggers a detail refresh. Do not apply the public exclusion to the personal rating projection. DNF and retained finishes still determine eligibility for otherwise visible contributions.
- **Review and book lifetime:** The schema cascades `Book` deletion to `Contribution`; the shelf relation still blocks deletion of shelved books. A report must not remain actionable after the review or book is gone, or attach to a new review when a key is reused. Normal author deletion and clearing visible review text are existing ways for a written review to disappear.
- **Consistency under competing actions:** Duplicate submissions must not produce two open flags for one reporter and review. A successful hide must not leave open flags behind; stale queue actions and competing submissions or author writes must not reverse the committed outcome or mutate a replacement review.

## Technical constraints and decisions

- Persist enough moderation state to distinguish a hidden contribution from no contribution and retain the author's notice after refresh. Preserve existing contributions as visible on upgrade without resetting the database. Hiding changes moderation state, not the personal rating, shelf, read history, or goal data.
- Ensure the author write restriction holds at the server's write boundary, including when an author action competes with a hide. Enforce lifecycle and reason validation on the server; an accessible confirmation dialog is a separate UI requirement.
- No relevant accepted ADR was found. Review identity, lifecycle, and consistency guarantees are the main technical design choices; this brief does not select a schema or HTTP contract. No external service or ISBN adapter change is expected.

## Verification and reconciliation outcomes

- **Browser behavior:** Exercise two independent reporters, successful flagging and correctable rejection, librarian-only navigation and direct route access, dismissal of one flag, canceled or invalid hide, and confirmed hide closing the remaining flags. After refresh, verify the author sees the reason without edit, delete, or replacement controls and other readers cannot see the review. Compare Catalog and detail average/count before and after hiding. Verify keyboard and narrow-screen operation of the forms and dialog.
- **HTTP and data integrity:** Extend the coverage represented by [`server/reviews.test.ts`](../../../../server/reviews.test.ts) and [`server/shelf.test.ts`](../../../../server/shelf.test.ts) to establish direct authorization, rejection of self/duplicate flags and hidden author writes, no hidden-data leakage, and no stale actionable flags after review or book removal. Include mixed ratings, the last eligible rating, and text-only hiding; confirm moderation still excludes a rating with a retained finish and leaves the saved personal rating and annual goal intact. Verify that existing stored reviews remain visible after a data-preserving upgrade in a disposable database.
- **Pillar 1:** Reconcile verified moderation behavior into Gherkin and qualify the existing review, aggregate, and restricted-route guarantees without weakening unrelated scenario assertions. Preserve visible-review editing, DNF and retained-finish behavior, and catalog deletion protections.
- **Pillar 2:** Inspect updated SourceSpec route and data links and browser HTTP captures after verification. The historic `observed-runtime-http` edges reviewed here show requests for existing scenarios, not assertion coverage for moderation. Direct source inspection filled the nested list-read gap; no new behavior or deployment was verified.

## Unknowns and handoff

The user confirmed that the queue shows the review's current text, not a snapshot, and separately authorized implementation and verification. Reviews that are gone, hidden, or replaced still follow the lifecycle rules in the Change.

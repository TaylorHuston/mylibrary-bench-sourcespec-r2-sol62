---
workflow: sspc-change
status: completed
---
# Change: Story 06 — Personal Reader Tags & Canonical Content Warnings

> Approved behavioral Change.
> Approval accepts the proposed behavior, not implementation authorization.

## Why

Readers need their own way to organize saved books without sharing those labels. Separately, they need a reliable way to see shared content warnings and avoid matching books when browsing.

## Desired outcome

On `/books/:isbn13`, either signed-in role can manage tags on their own shelf entry. The same detail page shows the book’s shared content warnings to all signed-in users, but only librarians can change them. My Library filters by personal tag; Catalog excludes books by shared warning. The two kinds of labels are independent, even when they have identical text.

## Behavioral baseline

- **MyLibrary**, standalone repository at `3d4a92e`. This proposal uses accepted behavioral records, not a runtime check.
- [Personal reading shelf and progress](../../../../features/shelf.feature) → **Each account has one private entry per book**, including **A librarian cannot see or change another account's reading data**.
- [Personal Library and Annual Reading Goal](../../../../features/my-library.feature) → **Search, status, and sort are bookmarkable without sharing shelf data**, including **Reopening a bookmarked search in another account**; **Annual progress counts current Finished entries by their saved completion year** keeps the goal count independent of list filters.
- [Shared book catalog](../../../../features/catalog.feature) → **Signed-in users can browse the whole catalog and reopen their view**, **Details are private and use the canonical ISBN-13**, and **Only librarians can edit or delete a catalog entry**. Existing scenarios cover bookmarked catalog views and refusal of direct curation by readers.

## Proposed behavioral changes

### Add

- **Manage private tags on my shelf entry.** On book details, the signed-in owner can see, add, and remove individual tags on their saved book, regardless of its shelf status. A book can have several tags; owners can reuse a tag across their own books. Changes survive refresh and signing back in. Removing a tag from one entry leaves the entry and its other tags intact, and doesn’t remove the tag from any other book. A book not on the viewer’s shelf cannot be tagged by that viewer until they add it.
- **Keep tag data account-private.** If two accounts shelve the same book, neither sees the other’s tags on book details, in filter options, or in data the app returns, even when one account is a librarian. Attempts to read or modify another account’s tags directly fail without disclosing their names or confirming their existence. Signing out does not leave tag data visible to the next viewer.
- **Curate shared content warnings on book details.** A librarian can add or remove individual warnings on an existing book whether or not it’s on their shelf. Warnings are freeform, reusable labels, not a fixed list. Trim surrounding whitespace, reject blank labels, and treat labels that differ only in case as the same warning when filtering. A book cannot have duplicate warnings that differ only in case. All signed-in users see the same saved warnings when they open or refresh book details. Readers see no warning edit controls; direct attempts to change warnings as a reader or while signed out leave the shared data unchanged. No warnings are exposed while signed out. Removing a warning from one book does not change other books.

### Modify

- **Personal Library and Annual Reading Goal → Search, status, and sort are bookmarkable without sharing shelf data.** Add a tag selector drawn only from the signed-in account’s tags. With a tag selected, an entry must match the tag **and** any existing status and title/author filters; the selected sort still applies. A fresh URL has no tag restriction. Refreshing or reopening a bookmark as its owner restores the selection with the other controls. A bookmark must not contain a private tag name or grant access to someone else’s tags. If another account opens the bookmark, or the original tag is no longer in use, the unavailable selection shows no matches on a nonempty shelf, discloses no tag name or ownership information, and can be cleared without clearing the other filters or sort. An empty shelf retains its own empty state.
- **Shared book catalog → Signed-in users can browse the whole catalog and reopen their view.** Let either signed-in role select warnings to exclude. A book carrying **any** selected warning is excluded even if it matches the search. Exclude before pagination so matching books are not hidden behind gaps or missed on later pages. Books without warnings are unaffected by the exclusion. A fresh view excludes nothing. The selected warnings can be bookmarked with search, sort, and page, and clearing the warning selection leaves search and sort intact.
- **Shared book catalog → Details are private and use the canonical ISBN-13; Only librarians can edit or delete a catalog entry.** Shared warnings join the signed-in detail view and librarian-only curation rules. They do not become personal reading data or change the book’s canonical identity.

### Remove

No accepted behavior is retired.

### Preserve

- Keep existing shelves, progress, completion dates, goals, personal ratings, reviews, and catalog data intact. Tag edits do not change reading status or progress; status changes do not discard tags. Tag filters do not change annual goal counts.
- Preserve the distinction between an empty shelf and no matching books, the existing My Library sorts, and Catalog search, sort, and pagination. Community ratings and written-review visibility are unchanged.
- Shelf removal still requires confirmation and affects only the owner’s entry, not the catalog book or its shared warnings. Catalog deletion still requires librarian confirmation and remains blocked while any shelf contains the book, without exposing whose shelf it is.

## Constraints and non-goals

- Keep the two kinds of labels clearly distinguished, with labeled controls usable by keyboard and on narrow screens. Invalid label input should explain what to correct without changing saved labels.
- No shared personal tags, public or librarian browsing of another account’s tags, global bulk tag editing, or account-wide warning preferences. Warning exclusions affect the catalog view, not access to a book’s detail page or inclusion in a personal shelf.

## Label and removal defaults

- My Library selects one tag at a time; Catalog can exclude several warnings. For personal tags, trim surrounding whitespace, reject blank tags, and treat case variants as one tag within an account without duplicate assignments on a shelf entry. Tag edits count as saves to the owner’s shelf entry for Recently updated; warning edits do not. Removing a shelf entry removes its tag assignments (re-adding starts untagged). Deleting an unshelved book removes its warning assignments (re-adding the ISBN does not restore them); warnings alone do not block deletion.
- **Baseline gap:** The accepted features reviewed do not specify tag or warning behavior, label vocabulary, or how unavailable label selections in URLs should behave. The approved outcomes are not assertions about the running app.

## Review / approval

The user explicitly approved the Change and confirmed that librarians can add freeform, reusable warning labels, trimmed and deduplicated case-insensitively per book. They also confirmed that opening another account’s private tag bookmark shows no matches with a clear-filter option and does not reveal the tag’s name. An implementation brief was authorized; implementation was not.

## Closeout

**2026-12-08 — completed.** The user subsequently authorized implementation and verification, accepted the results, and requested archiving.

- **Behavioral reconciliation:** Four new scenarios across [shelf](../../../../features/shelf.feature), [My Library](../../../../features/my-library.feature), and [catalog](../../../../features/catalog.feature) cover tag ownership and lifecycle, private bookmark restoration and clearing, librarian warning curation, and warning exclusions before pagination. Two new [HTTP integration tests](../../../../server/shelf.test.ts) cover session-scoped tag references, recency, warning permissions, normalization, and removal with the book.
- **Regression audit:** Against `3d4a92e`, all 17 pre-existing behavior and test files retain their original content byte for byte; the three Feature changes and HTTP test change are append-only. No prior scenario, step definition, fixture, or assertion was changed or weakened. The full run found no regressions in the exercised baseline.
- **Fresh verification:** `npm run bdd` rebuilt the app and passed 71 scenarios and 852 steps, with no skips. `npm run typecheck`, `npm run lint`, and `npm test` passed (24 tests). The implementation run also verified an additive upgrade on disposable SQLite data; no existing database was changed.
- **ADR check:** The privacy-relevant choice is to use opaque, account-scoped tag references and enforce ownership in queries and assignment relationships, separate from shared book warnings. This extends the existing shelf/catalog split; no separate ADR was requested or needed for closeout.

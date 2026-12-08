---
workflow: sspc-change
status: completed
---
# Change: Story 05 — Personal Library & Annual Reading Goal

> Approved behavioral Change.
> Approval accepts the proposed behavior, not implementation authorization.

## Why

Readers want to find books on their own shelf and see their reading progress at a glance, without opening each book’s details. They also want to know how many books they’ve finished toward a yearly target.

## Desired outcome

On `/my-library`, either signed-in role can browse their own books, refine the list by status, title or author, and sort it. The same page lets them select a calendar year, save a personal target, and see how many books count toward it.

## Behavioral baseline

- **MyLibrary**, standalone repository at `ee31c9f`. This Change uses accepted behavioral records, not a fresh runtime check.
- [Personal reading shelf and progress](../../../../features/shelf.feature): **Each account has one private entry per book** already defines a My Library list of the signed-in account’s books and statuses with links to book details. **Reading progress keeps only the latest position** and **Finishing records a date and abandoning requires a stopping point and reason** define the saved position, completion date, and private DNF details.
- [Quarter-star ratings and community reviews](../../../../features/reviews.feature): **Each account owns one contribution per book** and **Average and count include only eligible ratings** distinguish a reader’s own rating from the community aggregate.
- [Sign-in and private navigation](../../../../features/sign-in.feature) protects My Library. The [PRD](../../../../PRD.md) describes annual goals as product direction; the accepted Features reviewed do not specify goals or My Library filtering, search, or sorting.

## Proposed behavioral changes

### Add

- **Find and order books on my shelf.** Filter by any existing status (Want to read, Reading, Finished, Did Not Finish) or show all statuses. Search by title or any author; when both a status and a search are selected, a book must match both. Offer title, recently updated, and personal rating sorts. Show a distinct no-matches state when controls exclude all books on a nonempty shelf, with a way to clear the restrictions.
- **Reopen a library view.** Refreshing or reopening a bookmarked library view restores its filter, search, and sort selections. Opening the same bookmark under another signed-in account applies the selections to that account’s shelf only. A signed-out visitor is taken to sign-in without seeing private data.
- **Set a personal Annual Reading Goal.** Select a calendar year and save or revise one positive whole-number target for that year. Saved targets persist across refresh and signing back in; editing one year does not change another. An invalid target explains what to correct and leaves any saved target unchanged. Both roles can view and change only their own goals.
- **See progress for the selected year.** Show the actual finished count against the saved target, including counts above the target. Count each of the signed-in account’s currently Finished shelf entries once, using the calendar year of its saved completion date, independent of the shelf’s search, filter, or sort. A Reading entry at 100%, a Want to read entry, a DNF entry, another account’s finish, and a finish dated outside the selected year do not count. For example, a finish dated December 31 counts in that year, while a finish dated January 1 counts in the next. Reopening a finished book or removing it from the shelf removes it from the count; if the reader finishes it again, it counts according to the newly saved date.

### Modify

- **Personal reading shelf and progress → Each account has one private entry per book:** Expand the existing My Library list. Each entry identifies the book and author(s), shows the current status, and links to book details. A Reading entry shows its latest saved position in pages or percent, if present. A DNF entry shows the saved stopping point and reason; a Finished entry shows its saved completion date. Show the signed-in reader’s own quarter-star rating if present, including on DNF entries; otherwise show it as unrated. Do not substitute the community average or treat a text-only review as a rating.

### Remove

No accepted behavior is retired.

### Preserve

- Keep shelf and contribution editing on book details, canonical book links, existing shelf validation, and removal confirmation. Preserve existing shelves, dates, ratings, and reviews.
- Keep shelves private, including from librarians viewing other accounts’ data. DNF ratings remain excluded from community summaries under the existing rule without hiding the owner’s rating on their own shelf. Catalog browsing and review visibility are unchanged.

## Constraints and non-goals

- Keep controls labeled, usable by keyboard, and usable on narrow screens. Goal editing remains available even with an empty shelf or no matching results.
- No reread or completion history, shared shelves or goals, community rating sort, or changes to `/my-library/stats`.

## View and goal defaults

- **List defaults:** All statuses, no search, and title A–Z. Search uses case-insensitive partial matching. Recently updated means latest saved change to the personal shelf entry, not a catalog edit or rating change. Rating sorts highest first with unrated entries last; use title as a tie-breaker for rating and recency.
- **Goal defaults:** Open to the current calendar year. Show the finished count even if no target has been set for that year, with a prompt to set one. Switching years does not change the library list.

## Review / approval

The user explicitly approved the Change and confirmed title A–Z as the default sort, recency based on shelf-entry changes, the current calendar year as the default goal year, a positive whole-number target (at least 1), and decrementing the finished count when a qualifying book is reopened or removed. The user authorized an implementation brief, not implementation.

## Closeout

**2026-12-08 — completed.** The user subsequently authorized implementation and verification, accepted the results, and requested archiving.

- **Behavioral reconciliation:** [My Library and Annual Reading Goal](../../../../features/my-library.feature) adds five browser scenarios covering shelf details and personal ratings, bookmarkable search/filter/sort and account isolation, yearly targets and validation, and finished counts across year boundaries, reopening, and removal. [Shelf integration tests](../../../../server/shelf.test.ts) verify goal ownership, validation and revision, personal rating projection, and shelf recency.
- **Scenario-diff audit:** Against `ee31c9f`, no existing Gherkin scenarios were edited or removed. The existing shelf step still requires the exact title link and status in the same row, independently of newly displayed details. The existing HTTP assertions still check the exact expanded shelf payload and retain isolation and validation checks. Closeout found and fixed a timing race in the shared finish step by waiting for the form before choosing the save button; no assertion was relaxed.
- **Verification:** `npm run typecheck`, `npm run lint`, and `npm test` passed (22 tests). After the timing fix, `npm run bdd` rebuilt the app and passed all 67 scenarios and 743 steps with no skips. A prior disposable SQLite upgrade preserved existing shelf data, completion dates, ratings, and reviews. No existing database was changed.
- **ADR check:** No separate ADR needed. The additive schema stores account/year targets and nullable shelf recency; annual counts derive from existing Finished entries and saved dates. Existing entries without a timestamp sort after entries with recorded recency until their next shelf save.

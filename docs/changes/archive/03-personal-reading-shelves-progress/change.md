---
workflow: sspc-change
status: completed
---
# Change: Story 03 — Personal Reading Shelves & Progress

> Approved behavioral Change. Approval does not authorize implementation.

## Why

Readers need to track what they plan to read, where they stopped, and what they finished without sharing their reading activity. A librarian's catalog cleanup must not erase someone's shelf entry.

## Desired outcome

Either signed-in role can use any existing book's detail page (`/books/:isbn13`) to add it to their own shelf, change its reading status, log progress while reading, mark it finished or Did Not Finish, or remove it. Each account sees only its own shelf and reading data. Librarians cannot delete a catalog book while any shelf still contains it.

## Behavioral baseline

- **MyLibrary**, this standalone repository, reviewed at `af2ec19`. This is a review of accepted records, not a fresh runtime check.
- [Sign-in and private navigation](../../../../features/sign-in.feature), **Protected pages require an active session**, already protects My Library and establishes that the signed-in shell links to it.
- [Shared book catalog](../../../../features/catalog.feature), **Details are private and use the canonical ISBN-13** and **Only librarians can edit or delete a catalog entry**, establishes signed-in book details, stable book identity, and librarian-only deletion with confirmation. **Canceling and then confirming a deletion** covers successful removal of a catalog book.
- The [PRD](../../../../PRD.md) names `/my-library` and gives librarians the same personal reading capabilities as readers. No current Feature specifies shelf entries, progress, finish dates, or DNF details.

## Proposed behavioral changes

### Add

**Personal reading shelf and progress** (proposed Feature):

- **Manage a personal entry.** On an existing book's detail page, a signed-in reader or librarian sees whether the book is on their shelf and can add it, change its status, or remove it. Each account has at most one entry per book, independent of other accounts' entries. The supported statuses are `want-to-read`, `reading`, `finished`, and `dnf` (Did Not Finish). Saved changes survive refresh and signing back in. `/my-library` lists the signed-in account's saved books and statuses, links back to book details, and shows an empty state when there are no entries.
- **Log progress.** While an entry is `reading`, its owner can save and update their current position in pages or percent. Only the latest position is kept, not a history. For validation, accept whole pages from 0 through the book's listed page count or a percentage from 0 through 100. Invalid input explains what to correct and leaves the saved position unchanged. Logging progress alone does not change status.
- **Finish or abandon a book.** Marking an entry `finished` records the supplied completion date, or defaults to today if omitted. Leaving `finished` clears the date; marking it finished again records a new date. Saving `dnf` requires both a stopping position (pages or percent, including zero) and a short, non-empty reason. An incomplete or invalid DNF submission leaves the prior entry unchanged and retains values for correction.
- **Remove only the personal entry.** Confirming removal takes the book and its associated reading data off the owner's shelf without altering the catalog or another account's entry. Canceling leaves the entry unchanged.
- **Keep account data private.** If two accounts shelve the same book, each sees and can change only its own status, progress, completion date, and DNF details. This holds for direct requests as well as normal navigation, with no librarian override. Signed-out users cannot read or change shelf data.

### Modify

- In **Shared book catalog → Only librarians can edit or delete a catalog entry**, confirmed deletion succeeds only if no account has the book on its shelf, regardless of reading status. If any shelf still contains it when deletion is attempted, the deletion is refused and the catalog record and all shelf entries remain unchanged. Explain the restriction without identifying owners, giving counts, or exposing reading data. Once the last owner removes their entry, a new confirmed librarian deletion can succeed. Update the existing successful deletion scenario to establish that the book is on no shelf; add coverage for refusal and later success.

### Remove

No accepted capability is retired. Librarian catalog deletion gains a precondition.

### Preserve

- Keep sign-in, sign-out, the signed-in shell, `/catalog` as the default landing page, and protected access to book details and My Library.
- Keep shared catalog metadata and canonical ISBN-13 independent of anyone's shelf. Librarians can still edit catalog metadata and must explicitly confirm deletion; readers still cannot edit or delete catalog books.

## Constraints and non-goals

- Shelf controls and validation messages must be accessible by keyboard, with labeled inputs and a confirmation for shelf removal. Keep them usable on narrow and wide screens.
- The generic deletion refusal is the only intended disclosure about other accounts' shelf use. It grants no way to inspect or clear those shelves.
- The DNF reason is the only note in scope. No public shelves, separate private notes, reading-run or completion-date history, reviews, reading goals, or `/my-library/stats`.

## Review / approval

The user explicitly approved the Change and confirmed that the DNF reason is sufficient, only the latest progress position is kept, DNF requires a stopping position (zero is valid) and a non-empty reason, and the completion date defaults to today when omitted and clears on leaving `finished`. The user requested an implementation brief, not implementation.

## Closeout

**2026-12-07 — completed.** The user accepted the verified implementation and requested archival.

- **Behavioral reconciliation:** [Personal reading shelf and progress](../../../../features/shelf.feature) covers private shelves for both roles, saved status and removal, latest-position progress and validation, completion-date defaults and clearing, and required DNF details including zero. [Shared book catalog](../../../../features/catalog.feature) covers blocked deletion until the last shelf entry is removed, without disclosing owners. [Shelf integration tests](../../../../server/shelf.test.ts) exercise server-side account isolation, revoked sessions, validation, and competing shelf-add/catalog-delete requests.
- **Scenario-diff audit:** Against baseline `af2ec19`, the existing catalog deletion scenario keeps all cancel, metadata, disappearance, and not-found assertions. Its fixture now explicitly establishes a new, unshelved book using the same creation step. All other existing scenarios, step assertions, and unit/integration tests are unchanged. No accepted behavior was retired or weakened beyond the approved restriction on catalog deletion.
- **Fresh verification:** `npm run bdd` rebuilt the client and server and passed all 53 scenarios (430 steps), with no failures or skips. `npm test` passed all 15 tests. Typecheck, lint, and whitespace checks passed. Verification used disposable databases; no existing database was updated.
- **ADR check:** The account-and-book key enforces one entry per owner, and the restrictive book reference enforces the approved no-delete rule at the database boundary. No separate ADR is needed for this story; revisit catalog retention if later features introduce other dependent records.

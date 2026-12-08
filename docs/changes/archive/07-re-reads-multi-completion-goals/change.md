---
workflow: sspc-change
status: completed
---
# Change: Story 07 — Re-Reads & Multi-Completion Goals

> Approved behavioral Change.
> Approval accepts the proposed behavior, not implementation authorization.

## Why

Readers who finish a book more than once should be able to remember each read and earn credit for each finish. Today the shelf represents only the current read, so reopening a finished book discards its completion date and goal credit.

## Desired outcome

On `/books/:isbn13`, either signed-in role can see their own read history, log a separate re-read as Reading, Finished, or Did Not Finish, and remove a mistaken session without removing the book from their shelf. Annual Reading Goal counts each retained completion in the calendar year of its saved completion date. The same reader still contributes at most one community rating per book.

## Behavioral baseline

- **MyLibrary**, standalone repository at `24f374e`. This Change uses the accepted Features and archived Changes; no fresh runtime verification was performed.
- [Personal reading shelf and progress](../../../../features/shelf.feature): **Each account has one private entry per book**, **Reading progress keeps only the latest position**, and **Finishing records a date and abandoning requires a stopping point and reason**. The scenario **Using an explicit completion date, reopening, and finishing today** treats reopening as a change to the same read.
- [Personal Library and Annual Reading Goal](../../../../features/my-library.feature): **My Library shows the signed-in account's shelf and personal ratings** and **Annual progress counts current Finished entries by their saved completion year**. **Counting across New Year and after reopening or removing a book** covers year boundaries and the loss of goal credit when a finish is cleared or removed.
- [Quarter-star ratings and community reviews](../../../../features/reviews.feature): **Each account owns one contribution per book** and **Average and count include only eligible ratings**. Current DNF status excludes the rating from both aggregates without hiding written reviews.
- [Shared book catalog](../../../../features/catalog.feature): **Details are private and use the canonical ISBN-13** and **Only librarians can edit or delete a catalog entry**. The latter protects books on anyone's shelf without disclosing whose shelf they are on.

## Proposed behavioral changes

### Add

- **Log a separate re-read.** Given a book with a saved finish, the owner can use **Start Re-Read** to start another read as Reading or log it directly as Finished or Did Not Finish (DNF). Starting as Reading does not copy the previous read's position or completion date. Existing date, progress, and DNF validation applies to the new session. A rejected save does not create a session, change current status, or alter earlier reads or goal totals.
- **See personal read history on book details.** The owner can distinguish the current read from earlier sessions and see each session's status and relevant saved details: completion date for Finished, latest saved position if present for Reading, and stopping point and reason for DNF. History persists across refresh and sign-in. Other accounts, including librarians, and signed-out visitors cannot see or change it, even by attempting the action directly. Want to read alone does not create a read session.
- **Remove one mistaken session.** The owner can select and confirm removal of an individual session. Canceling leaves everything unchanged. Confirming removes only that session and its goal credit, if any; it does not remove sibling sessions, the shelf entry, tags, or the rating and review. See the current-status fallback below.

### Modify

- **Shelf status and My Library display:** Keep one shelf row per account and book. A new re-read becomes the current session; the row's status, reading details, and status filtering reflect that session, not any matching historical session. The main shelf form still corrects the current read, including changing Finished to DNF or Want to read. Changing the current session away from Finished clears only that session's completion date and goal credit, leaving earlier sessions intact. Only **Start Re-Read** appends a new session in this flow. If the current session is removed, use the most recently started or logged surviving session as current, regardless of its completion date; if none remains, keep the shelf entry as Want to read.
- **Annual progress:** Count every retained Finished session belonging to the signed-in account in the calendar year of its saved completion date, not distinct books and not only current sessions. For example, given finishes of the same book on `2023-12-31`, `2024-01-01`, and `2024-02-01`, it contributes one finish to 2023 and two to 2024. Starting another Reading or DNF session leaves both totals unchanged. Removing the `2024-01-01` session leaves one finish in each year.
- **Rating eligibility with multiple sessions:** For a numeric rating, DNF excludes the reader's rating from the catalog and book-detail summaries only when the book is currently DNF on their shelf and they have no retained Finished session for that book. A reader with a retained finish and a current DNF re-read still contributes one rating. If the last retained finish is removed while the current read is still DNF, that rating is excluded again. A historical DNF alone does not exclude the rating, and non-DNF or unshelved books retain their existing eligibility rules. In all cases the rating and written review are unchanged, and written reviews remain visible.
- **Whole-shelf removal:** Keep this separate from deleting one session. Explain before confirmation that removing the shelf entry will also remove all its sessions and their goal credit, along with the existing tag assignments. Canceling preserves all of them. The catalog book, contribution, and other accounts' data are unaffected.

### Remove

- Retire the rule that only the currently Finished shelf entry can count toward the goal. A reader no longer has to replace an existing finish to track another read of the same book. The explicit current-session correction and whole-shelf removal actions remain available as described above.
- Retire unconditional exclusion of ratings for books currently marked DNF. Keep the exclusion when that account has no retained Finished session for the book.

### Preserve

- Existing saved shelf data, positions, DNF details, and dates remain available. An existing Finished entry with a saved date appears as one finished session and counts exactly once in its original year; do not infer additional reads or dates.
- Annual targets remain one positive whole-number target per account per year, defaulting to the current year. Counts still appear without a target, can exceed the target, and are independent of My Library filters. Reading at 100%, Want to read, and DNF do not count.
- One rating and/or written review per account per canonical book, independent of the number of sessions. Logging or removing sessions does not rewrite the contribution. Text-only reviews do not enter the aggregate, and no private history or per-author exclusion labels are disclosed.
- Preserve private book-level tags, shared warnings, and the librarian's catalog deletion guard while the book remains on any shelf. Single-session removal does not lift that guard.

## Constraints and non-goals

- Keep the re-read action distinct from editing the current read and removing the entire shelf entry. History and removal controls must be labeled, keyboard usable, and usable on narrow screens.
- No public read history, per-session ratings or reviews, or additional rows per book in My Library. No new editing workflow for historical sessions beyond removing a mistaken session.

## Baseline gap

The accepted Features describe one current reading state per book; they do not specify a history view or how to choose the current state after removing one of several sessions.

## Review / approval

The user explicitly approved this Change with the revised DNF rule: a retained finished read keeps the reader's rating eligible despite a later DNF re-read. The user confirmed that the main shelf form still corrects the current read (including Finished → DNF or Want to read), **Start Re-Read** appends without overwriting earlier finishes, and the single-session and whole-shelf removal rules stand. The user authorized an implementation brief, not implementation.

## Closeout

**2026-12-08 — completed.** The user subsequently authorized implementation and verification, accepted the results, and requested archiving.

- **Behavioral reconciliation:** [Shelf](../../../../features/shelf.feature), [My Library and Annual Reading Goal](../../../../features/my-library.feature), and [reviews](../../../../features/reviews.feature) reconcile private read history, append vs. current-read correction, targeted vs. whole-shelf removal, same-book completions across years, and the retained-finish exception to DNF rating exclusion. Five browser scenarios and new [shelf](../../../../server/shelf.test.ts) and [rating](../../../../server/reviews.test.ts) integration tests cover the changes, including owner scoping, fallback by log order, and rechecking eligibility when only history changes.
- **Scenario-diff audit:** Against `24f374e`, all 71 pre-existing executable scenarios and their step definitions are unchanged. Existing test diffs are add-only; no prior assertion was narrowed, removed, or weakened. The behavioral prose changes match the approved delta, preserving the original reopen/correct and DNF-only examples.
- **Fresh verification:** `npm run bdd` rebuilt the app and passed all 76 scenarios and 962 steps with no skips. `npm run typecheck`, `npm run lint`, and `npm test` passed (26 tests). During implementation, a disposable upgrade from the prior SQLite schema preserved the completion date, progress, tag, goal target, and contribution and counted the old finish exactly once. No existing database was changed.
- **ADR check:** No separate ADR needed. The additive schema keeps the current read on the existing shelf row and stores earlier reads separately. Append and promotion move a session between these locations in one transaction, so existing completions require no backfill and are not counted twice.

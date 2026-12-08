---
workflow: sspc-change
status: completed
---
# Change: Story 04 — Quarter-Star Ratings & Community Reviews

> Approved behavioral Change.
> Approval accepts the proposed behavior, not implementation authorization.

## Why

Readers want to record a more precise reaction to a book and read what others thought. The community summary should reflect ratings that count, without exposing anyone’s private reading progress or reasons for abandoning a book.

## Desired outcome

On `/books/:isbn13`, either signed-in role can give an existing book a quarter-star rating, a written review without a rating, or both, and edit or delete their own contribution. Book details show full written reviews; both book details and `/catalog` cards show the same community average and rating count, or an unrated state if no ratings qualify. Ratings from accounts that marked the book Did Not Finish (`dnf`) contribute to neither the average nor the count. “Public” means shared with the signed-in community, not exposed to signed-out visitors.

## Behavioral baseline

- **MyLibrary**, standalone repository, baseline `3487cdd`. This proposal reviews accepted records, not runtime behavior.
- [Shared book catalog](../../../../features/catalog.feature): **Signed-in users can browse the whole catalog and reopen their view** and **Details are private and use the canonical ISBN-13** define the two display surfaces. **Only librarians can edit or delete a catalog entry** requires confirmed deletion and blocks it while any shelf contains the book.
- [Personal reading shelf and progress](../../../../features/shelf.feature): **Each account has one private entry per book** and **Finishing records a date and abandoning requires a stopping point and reason** define account-specific DNF and protect other readers’ shelf data, including from librarians.
- [Sign-in and private navigation](../../../../features/sign-in.feature) requires an active session for protected pages. The [PRD](../../../../PRD.md) describes reviews as product direction and gives librarians the same reader capabilities. No accepted Feature currently specifies rating or review behavior.

## Proposed behavioral changes

### Add

**Quarter-star ratings and community reviews** (proposed Feature):

- **One contribution per account per book.** A signed-in reader or librarian can save a rating, non-blank review text, or both. When supplied, a rating must be from `0.25` through `5.00`, inclusive, in `0.25` increments. A contribution with neither a rating nor non-blank text is rejected without changing any saved contribution. Values such as `0`, `3.6`, and `5.25` are rejected with an explanation and leave any previously saved contribution unchanged. Repeated submissions cannot create a second contribution for the same account and canonical book.
- **Only the author can edit or directly delete a contribution.** The author can change the rating or text, clear either field while keeping the other, or confirm deletion of the entire contribution. Canceling deletion changes nothing. Saved changes persist across refresh and signing back in. Another account, including a librarian, cannot edit or individually delete the contribution through the UI or by submitting a change directly. Signed-out visitors cannot read or change contributions.
- **Average and count use the same eligible ratings.** The average is the arithmetic mean of eligible ratings; rating-only contributions count; text-only reviews and DNF ratings affect neither number. Both views reflect saved rating edits, deletions, and changes to DNF eligibility when next viewed or refreshed. For example, with eligible ratings of `4.25` and `3.25` and a DNF rating of `1.00`, both views show an average of `3.75` from two ratings. With no eligible ratings, show a count of zero and no numeric average, even if written reviews are present.

### Modify

- **Shared book catalog → Signed-in users can browse the whole catalog and reopen their view:** Each `/catalog` card adds the community average and rating count, or an unrated state when no ratings qualify. Cards do not show reviews or excerpts.
- **Shared book catalog → Details are private and use the canonical ISBN-13:** Book details add the community summary and full written reviews, attributed by the reviewer’s sign-in email within the private app, plus controls to manage the signed-in user’s own contribution. Rating-only contributions do not appear as empty written reviews. Text-only reviews appear with their author and text and no star value.
- **Shared book catalog → Only librarians can edit or delete a catalog entry:** Ratings and reviews do not block deletion. Confirmed librarian deletion of an unshelved book also removes its contributions; a blocked or canceled deletion removes nothing. This is not permission to edit or individually delete someone else’s contribution.
- **Personal reading shelf and progress → Finishing records a date and abandoning requires a stopping point and reason:** A successfully saved DNF status excludes that account’s rating for the same book from the summary but does not hide the written review. Eligibility is based on current status: leaving DNF or removing that shelf entry makes the saved rating eligible again. No shelf entry or Finished status is required to rate. Changing or removing a shelf entry does not itself edit or delete the contribution.

### Remove

No accepted behavior is retired.

### Preserve

- Keep sign-in and session boundaries, canonical ISBN-13 links, catalog metadata, search, sorting, pagination, and bookmarkable catalog views.
- Keep shelves private. Do not show someone else’s status, stopping point, or DNF reason, or label which individual rating was excluded. Contributions do not add books to shelves or change reading status. Keep existing shelf validation and catalog deletion protection for shelved books.
- Keep catalog curation librarian-only and distinct from editing or deleting another person’s contribution.

## Constraints and non-goals

- Rating and review controls must be labeled and usable by keyboard and on narrow screens. Confirm destructive actions. The two views use the same average display precision; the average need not be a quarter-star increment.
- No public internet access, moderation or flagging workflow, review voting, or rating-based catalog sorting in this story.

## Review / approval

The user explicitly approved the Change with these decisions: DNF reviews stay visible and the rating counts again after leaving DNF or removing the shelf entry; only shelf entries block catalog deletion and deleting an unshelved book removes its contributions; catalog cards show only the rating summary, and book details show full reviews with reviewer email attribution inside the private app. The initial approval requested an implementation brief; implementation and verification were authorized separately. During UAT the user expanded the approved behavior to include text-only reviews that persist and remain visible without affecting the average or count, and requested reconciliation and re-verification.

## Closeout

**2026-12-08 — completed.** The user accepted verification and requested archiving.

- **Behavioral reconciliation:** [Ratings and reviews](../../../../features/reviews.feature) covers quarter-star bounds, ownership, persistence, text-only reviews, matching summaries, DNF exclusion and restoration, and catalog deletion. [Catalog](../../../../features/catalog.feature) and [shelf](../../../../features/shelf.feature) rules record their respective display, deletion, and eligibility behavior. [Review integration tests](../../../../server/reviews.test.ts) verify session and ownership enforcement, duplicate saves, invalid input, summary consistency, and deletion integrity.
- **Scenario-diff audit:** Compared with `3487cdd`, existing catalog and shelf Features gain rule descriptions only. No existing scenario, step definition, or test assertion was changed, removed, or weakened. No accepted behavior was retired.
- **Fresh verification:** `npm run typecheck`, `npm run lint`, and `npm test` passed (20 tests). `npm run bdd` rebuilt the app and passed all 62 browser scenarios and 590 steps, with no failures or skips. A prior disposable SQLite upgrade also preserved an existing rated review when making the rating optional. No existing database was updated.
- **ADR check:** No separate ADR needed. The account/book key enforces one contribution, a nullable quarter-star value supports text-only reviews, and book deletion cascades to contributions without changing the restrictive shelf reference. Existing session identity still controls ownership; reviewer email visibility is limited to the approved private-app review display.

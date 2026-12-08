---
workflow: sspc-change
status: completed
---
# Change: Story 08 — Review Flagging & Librarian Moderation

> Approved behavioral Change.
> Approval accepts the proposed behavior, not implementation authorization.

## Why

Readers need a way to report written reviews that may violate community guidelines. Librarians need to act on those reports without editing another account's contribution. Authors need to know when moderation has hidden their review.

## Desired outcome

From `/books/:isbn13`, either signed-in role can flag another account's visible written review with a reason. Librarians can follow a role-only navigation link to `/moderation`, inspect open flags, and dismiss a flag or hide the review with a reason. A hidden review no longer appears to other readers or contributes to the book's public average or rating count. Its author sees a clear moderation notice with the librarian's hide reason on the book detail page and cannot edit, delete, or repost the hidden contribution.

## Behavioral baseline

- **MyLibrary**, standalone repository at `a38c5c5`. The local [PRD](../../../../PRD.md) names flagging, librarian moderation, and `/moderation` as product direction; it is not evidence that these behaviors already exist.
- [Quarter-star ratings and community reviews](../../../../features/reviews.feature): **Each account owns one contribution per book**, **Average and count include only eligible ratings**, and **Catalog deletion removes contributions only when it removes the book**. Written reviews appear on book details, while Catalog shows the aggregate only. The retained-finish scenario protects one rating during a Did Not Finish re-read.
- [Sign-in and private navigation](../../../../features/sign-in.feature): **Protected pages require an active session** and **Unknown destinations and missing permission produce distinct error states**. Signed-in readers see **Access denied** for librarian-only views.
- [Shared book catalog](../../../../features/catalog.feature) makes book details private and protects shelved books from catalog deletion. [Personal Library and Annual Reading Goal](../../../../features/my-library.feature) shows the owner's personal rating separately from the community summary.

## Proposed behavioral changes

### Add

- **Flag a written review.** A signed-in account can submit a nonblank reason on another account's visible written review and receive confirmation that it was flagged. A blank or whitespace-only reason produces a correctable error and creates no flag. Reject self-flagging and duplicate open flags from the same reporter; different accounts can each have one open flag on the same review. Rating-only contributions and hidden reviews cannot be flagged. Submitting a flag does not change the review's visibility or rating eligibility.
- **Review open flags.** Only librarians see the Moderation navigation link and can open `/moderation` or use its actions. Signed-out visitors go to Sign in; signed-in readers see Access denied. Neither gets queue contents or can resolve flags by attempting an action directly. Librarians can identify the book, read the review's current text and the submitted reason, and see a clear empty state when no flags remain open.
- **Dismiss or hide.** Dismissal removes the selected flag from the open queue without changing visibility, the rating summary, or any other flag. Hiding requires a nonblank moderation reason and a confirmation dialog, and resolves all open flags on that review. Invalid or canceled actions leave the review, flags, and summaries unchanged. Successful decisions persist across refresh. A flag whose review or book is gone cannot remain actionable.
- **Notify the author.** On reopening the book detail page, the author sees that moderation hid their review and sees the librarian's hide reason, not the flag reasons or reporter identities. Other readers do not receive the hidden text, flag reasons, or moderation notes on book details.

### Modify

- **Review visibility and ownership:** The existing written-review visibility rule applies only to reviews not hidden by moderation. Librarians can hide through the queue, not rewrite or individually delete another author's contribution. Hiding is not deletion. While the review is hidden, the author cannot edit, delete, or replace the contribution, including by attempting those actions directly.
- **Rating eligibility:** Exclude a hidden review's rating from both average and count wherever the community summary appears, including Catalog and book details. Moderation exclusion applies even if the author has a retained finish or later changes their shelf status. For example, if eligible ratings of 4.25 and 3.25 yield 3.75 from two ratings, hiding the review associated with 4.25 leaves 3.25 from one rating on both views. Hiding the last eligible rated review yields **Unrated — 0 ratings**; hiding a text-only review changes neither number.

### Remove

No standalone behavior is retired. The existing visibility and rating guarantees gain the moderation exceptions above.

### Preserve

- One contribution per account per book; quarter-star validation; rating-only and text-only contributions; author-only editing and confirmed deletion for contributions not hidden by moderation. A flag or hide does not change shelf entries, private reading history, goal credit, or the author's saved personal rating.
- Existing Did Not Finish and retained-finish rules still apply to ratings that are not excluded by moderation. Other accounts' reviews and ratings are unaffected.
- The app remains signed-in only. Catalog still shows aggregate ratings, not review text. Flags do not prevent deletion of an otherwise deletable book; re-adding the ISBN does not bring back its reviews or actionable flags.

## Constraints and non-goals

- Keep flagging, moderation, and confirmation controls labeled and usable by keyboard and at narrow widths. Moderation does not grant access to private shelf or read-history details.
- No appeals, unhide workflow, public report history, or email notifications in this story.

## Baseline gap

The accepted Features do not specify a flag lifecycle, moderation decisions, or author notices. No runtime behavior was checked for this proposal.

## Review / approval

The user explicitly approved the Change: show the librarian's hide reason to the author; block author editing, deletion, and reposting while hidden without affecting shelf or goal; reject duplicate open flags and self-flagging; dismiss only the selected flag; and require confirmation and a nonblank reason to hide and resolve all open flags for that review. The user requested an implementation brief, not implementation.

## Closeout

**2026-12-08 — completed.** The user authorized implementation, confirmed that the queue shows current review text, accepted verification, and requested archiving.

- **Behavioral reconciliation:** [Moderation](../../../../features/moderation.feature) covers flag validation, librarian-only access, single-flag dismissal, confirmed hide, public review and rating exclusion, and the author notice and restrictions. The [reviews](../../../../features/reviews.feature), [catalog](../../../../features/catalog.feature), and [sign-in](../../../../features/sign-in.feature) rules record the approved exceptions to existing behavior. [HTTP integration coverage](../../../../server/reviews.test.ts) also checks direct authorization and author write restrictions, private reading data preservation, stale flags and review replacement, text-only and mixed-rating outcomes, and competing actions.
- **Scenario-diff audit:** Compared with `a38c5c5`, all 76 pre-existing BDD scenarios and their step definitions are unchanged, and changes to integration tests are add-only. No existing assertion was removed, narrowed, or weakened. Existing Feature prose changes are limited to the approved moderation deltas; no standalone behavior was retired.
- **Fresh verification:** `npm run typecheck`, `npm run lint`, and `npm test` passed (29 tests). `npm run bdd` rebuilt the app and passed all 80 scenarios and 1,096 steps, with no failures or skips. Prior implementation verification also confirmed an additive SQLite upgrade preserved a rated review as visible in a disposable database. No existing database was updated.
- **ADR check:** No separate ADR needed for this scope. Flags represent open work only, and hiding resolves those flags transactionally while retaining the author's contribution and locking its mutation. Versioned report targets distinguish a replacement review from edits to an existing one. Revisit the lifecycle decision if appeals, unhide, or retained decision history is added.

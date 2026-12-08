---
workflow: sspc-change
status: completed
---
# Change: Story 09 — Yearly Reading Stats & Revisiting DNF Books

> Approved behavioral Change.
> Approval accepts the proposed behavior, not implementation authorization.

## Why

Readers want a yearly view of what they finished and how they rated it, without losing sight of time spent on books they stopped reading. They also need to be able to try a book again without rewriting the earlier attempt.

## Desired outcome

From My Library, either signed-in role can open a private, bookmarkable yearly stats page at `/my-library/stats`. It shows books finished, total pages finished, and average personal rating, with a separate Did Not Finish (DNF) count and pages-read total. On a book they currently have marked Did Not Finish, the owner can choose **Start Reading Again**, save progress, and finish the new read without erasing the earlier attempt.

## Behavioral baseline

- **MyLibrary**, standalone repository at `d6ffaeb`. The [PRD](../../../../PRD.md) names `/my-library/stats` as a route to introduce; that is product direction, not evidence of current behavior.
- [Personal Library and Annual Reading Goal](../../../../features/my-library.feature): **Annual progress counts all retained finishes by their saved completion year** treats each finish as a read, including repeat finishes of one book. **My Library shows the signed-in account's shelf and personal ratings** distinguishes a saved personal rating from community ratings and unrated reviews.
- [Personal reading shelf and progress](../../../../features/shelf.feature): **Finishing records a date and abandoning requires a stopping point and reason** makes the main shelf form a correction to the current read. **A re-read is a separate private session** currently requires a retained finish. **Removing one session preserves the other sessions and the shelf entry** defines removal and fallback by log order.
- [Sign-in and private navigation](../../../../features/sign-in.feature): **Protected pages require an active session**. [Quarter-star ratings and community reviews](../../../../features/reviews.feature): **Each account owns one contribution per book** and **Average and count include only eligible ratings** distinguish private saved ratings from the community aggregate. [Shared book catalog](../../../../features/catalog.feature) establishes a shared, editable catalog page count.

## Proposed behavioral changes

### Add

- **Private, bookmarkable yearly view.** Link to **Reading Stats** from My Library. Default to the same current calendar year as the annual goal. Selecting a year updates the bookmarkable URL; opening or refreshing that URL restores the year. The bookmark identifies the year, not the reader or their results. A signed-out visitor goes to Sign in without seeing statistics. Another signed-in account, including a librarian, sees only its own numbers at the same URL. Stats are independent of My Library filters and goal targets.
- **Finished summary.** Count each retained Finished session in its saved completion year, matching the annual goal. Sum the book's current full catalog page count once per qualifying finish. For the rating, average the owner's current saved personal ratings for distinct books finished in that year, once per rated book even if finished more than once. Exclude unrated and text-only contributions, never substitute community ratings, and include the owner's saved rating even if hidden from the community. Round the mean to two decimal places (half rounds up), or show **No rated finishes** if there are none. Empty years show zero counts and pages, not a zero-star rating.
- **Separate DNF summary.** Count each retained DNF session by the calendar year it was marked Did Not Finish, not by its latest edit, restart, or later finish. Sum the saved stopping pages; for a percentage, convert using the book's current catalog page count and round each result to the nearest whole page (half rounds up). Zero is a valid stopping point. A DNF contributes nothing to finished count, finished pages, or the rating average; a separate finished read of that same book can contribute to all three. Reading and Want to read contribute to neither summary.
- **Start Reading Again.** On book details, the owner of a current DNF can choose **Start Reading Again** even if they have never finished that book. The new current read is Reading, with no inherited progress, reason, or completion date. The earlier DNF retains its original stopping point and reason in private history. Saving progress or finishing the new read affects that read only. The same path works after another DNF; if there is already a retained finish, keep the existing **Start Re-Read** behavior without requiring two separate start controls on the DNF view.

Proposed acceptance examples:

- **Finish after a DNF across New Year.** Given I mark *Dune* Did Not Finish at 40 pages on December 31, when I choose **Start Reading Again** and finish the new read on January 1, then I have one DNF and 40 DNF pages in the earlier year and one finish and 688 finished pages in the later year. The original stopping point and reason remain in history after refresh. Removing just the earlier DNF removes its statistics, not the later finish.
- **Separate totals and rating weights.** Given in one year I finish a 200-page book rated 4.25 twice, a 100-page book rated 3.00 once, and a 300-page unrated book once, and stop a separate 200-page book at 25% and another at 0 pages, then I see 4 finishes, 800 finished pages, a 3.63 average personal rating, 2 DNFs, and 50 DNF pages. Neither abandoned attempt adds any finished credit, regardless of its rating.
- **Private bookmark.** Given I bookmark a non-default year with nonzero results, reopening it restores that year and my results. Signed out it reveals no totals; a librarian with no qualifying reads opening the same bookmark sees that year with their own empty totals.

### Modify

- **Shelf → A re-read is a separate private session:** a retained finish remains sufficient for the existing re-read workflow; a current DNF independently allows a fresh Reading session through **Start Reading Again**. The ordinary shelf form remains a correction, not a restart.
- **Shelf → Finishing records a date and abandoning requires a stopping point and reason:** a newly recorded DNF also has a stop date for yearly attribution, using the same calendar convention as the annual goal. Correcting details on a retained DNF does not change its year. Correcting a session out of a counted status or removing it removes that session's corresponding statistics. Removing a whole shelf entry removes all its session contributions.

- **Reviews → Average and count include only eligible ratings (UAT correction):** Without a retained finish, a restart from Did Not Finish keeps the saved rating out of both public summaries while the book is Reading and the earlier DNF is retained. Only a finish makes that attempt count toward the finished statistics and makes the rating publicly eligible, unless it is hidden by moderation. The saved written review remains visible if it has not been hidden.

### Remove

No existing behavior is retired.

### Preserve

- One private shelf entry per account per book, with the current status driving My Library display and filters. Session history, DNF details, and statistics remain private even from librarians acting on other accounts' books or reviews.
- Finishing still uses the supplied completion date or defaults to today. DNF still requires a valid stopping point and reason. Existing re-reads, session-removal confirmation and fallback, whole-entry removal, tags, and annual goal counting remain unchanged.
- Restarting does not rewrite the rating or review. A retained finish still keeps a non-hidden rating eligible, and correcting the only DNF to Reading without retaining an abandoned attempt still restores eligibility. Moderation continues to hide a review and exclude its rating from both public summaries, including after a finish. The owner's private average still uses the saved rating once a qualifying finish exists.

## Constraints and non-goals

- Keep the year selector and restart action labeled, keyboard-accessible, and usable on narrow screens. Distinguish an actual zero-result year from a view that could not load. A failed restart leaves the current read and its history unchanged.
- No public stats, per-session ratings, goal redesign, or manual backdating of DNF dates proposed. Preserve existing saved reads, progress, reasons, tags, and ratings.

## Confirmed decisions and baseline gaps

- **Existing DNF dates:** Use a trustworthy recorded stop date where available. Otherwise keep the read in private history, exclude it from year-specific totals, and indicate that undated attempts are not included. Do not guess from a generic edit date or the date the feature is introduced.
- **Historical vs. current values:** Use current catalog page counts (including for percentage-based DNF estimates) and current personal ratings, including hidden ratings in the owner's own stats. Updating either can change past-year totals; changes do not alter the saved stop position or completion date.
- **Rating weight:** Count one rating per distinct rated book in a year; finished counts and pages are per session.
- **Baseline gap:** No accepted yearly stats or DNF date rule was found in the local Features. No runtime behavior was checked for this proposal.

## Review / approval

The user explicitly approved the Change, confirmed the three decisions above, and requested an implementation brief. The user later authorized implementation and, after UAT, clarified that restarting a DNF without a retained finish must keep its rating out of public summaries until the reader finishes. Closeout was not authorized at that point.

## Closeout

**2026-12-08 — completed.** The user reported all 46 UAT acceptance tests passing and authorized archiving without a commit.

- **Behavioral reconciliation:** [Yearly reading stats](../../../../features/reading-stats.feature) covers private bookmarks, finished and DNF totals, restart history, and the UAT rating rule. [Shelf](../../../../features/shelf.feature), [Reviews](../../../../features/reviews.feature), and [Sign-in](../../../../features/sign-in.feature) record the approved changes to existing guarantees. [Shelf integration tests](../../../../server/shelf.test.ts) cover New Year, session removal, isolation, and live inputs; [review integration tests](../../../../server/reviews.test.ts) cover both community summaries and continued moderation exclusion after finishing.
- **Zero-weakening audit:** Compared with `d6ffaeb`, all 65 existing Scenario/Scenario Outline declarations and bodies (80 expanded scenarios) and their existing step definitions are unchanged. Existing test assertions and their baseline conditions were preserved; changes add restart, statistics, and moderation coverage. Existing Feature prose changes match the approved delta, including the UAT correction.
- **Verification:** Fresh production build (via `npm run bdd`), `npm run typecheck`, `npm run lint`, `npm test` (33 tests), and the full Playwright BDD suite (85 scenarios, 1,213 steps) passed, with no failures or skips. Earlier disposable pre-Story-09 SQLite upgrade verification preserved both current and prior undated DNFs and a dated finish. No existing database was changed.
- **ADR check:** No separate ADR warranted. Nullable stop dates extend the existing current/prior read model, preserving undated history without a backfill; the authenticated stats read and the shared public eligibility rule reuse existing boundaries.

# MyLibrary

Full-stack TypeScript web application using React (Vite), Express, Prisma, and SQLite.

## Commands

```bash
npm ci                 # Install dependencies
npm run db:generate    # Generate Prisma client
npm run db:reset       # Reset SQLite database, apply schema, and run prisma/seed.ts
npm run dev            # Run Express API (3001) + Vite dev server (3000)
npm run typecheck      # Typecheck client and server
npm run lint           # Run ESLint
npm test               # Run Vitest suite
npm run bdd             # Run Gherkin against the built app and a disposable SQLite database
npm run build          # Build client + server into dist/
npm start              # Serve built client + API from one Node process (PORT=3000)
```

Run `npx playwright install chromium` once before running the browser scenarios. The
BDD suite starts its own loopback server, leaves your development database alone, and
records browser HTTP trace links in the ignored `.sourcespec/cache/` directory.

For local benchmark use, reset a **disposable** database to seed the accounts listed
in [the PRD](PRD.md). Reset deletes the selected SQLite database. The seeded accounts
use a public benchmark password and are not suitable for an exposed deployment.
Sessions survive page refresh, expire after eight hours, and end on sign-out or server
restart.

## Shared catalog

A benchmark reset also seeds 12 books. Signed-in users can browse and add books at
`/catalog`; book detail links use canonical ISBN-13. Librarians can edit and delete
existing entries, but confirmed deletion is refused while the book is on any personal shelf.

Librarians can add and remove reusable content warnings on book details. Everyone
signed in can see them and bookmark a catalog view that excludes books carrying
any selected warning. Warnings are trimmed and deduplicated case-insensitively
per book.

Set `ISBN_API_BASE_URL` in the app server's environment to use an ISBN provider.
MyLibrary checks its own catalog first. If the provider is not configured, has no
match, fails, or times out, users can enter book metadata manually. The browser
BDD suite uses a controlled loopback ISBN provider; it does not require a live service.

## Personal reading shelf

Either signed-in role can manage their own shelf from a book's detail page and
reopen saved books from My Library. The main shelf form corrects the current read.
Reading saves a page or percentage, Finished saves a calendar date (the server's
local date by default), and Did Not Finish requires a stopping point and reason.

After logging a finish, use **Start Re-Read** to log another read without replacing
older ones. After a Did Not Finish read, use **Start Reading Again** to start
fresh without losing the saved stopping point or reason. Book details show your private read history, including the current
session. Removing one session leaves the rest, tags, and your contribution intact.
Removing the current session makes the most recently logged remaining session
current, or returns the book to Want to read. Removing the whole shelf entry
deletes all its sessions, goal credit, and tags without changing the shared catalog
or anyone else's shelf.

Add or remove private tags on books already on your shelf. My Library can filter
by tag alongside status and search. A bookmark does not include the tag name or
share it with another account: an unavailable tag selection shows no matches
on a nonempty shelf and can be cleared separately. Removing a shelf entry also
removes that entry's tags.

My Library shows your reading details and personal rating. Its status filter,
title or author search, and sort can be bookmarked. Recently updated reflects
shelf saves, not catalog or rating edits; older entries with no recorded update
time sort after entries with a recorded update time.

### Annual Reading Goal

Select a calendar year on My Library and save a positive whole-number target.
The app opens to the server's current calendar year by default. Every retained
Finished session with a completion date in that year counts, including multiple
finishes of the same book, regardless of which books the library filters show.
Correcting or removing one completed session takes only that finish out of the count.

### Yearly Reading Stats

Open **Reading Stats** from My Library to see your own finished books, pages,
and average personal rating for a bookmarkable calendar year. Repeat finishes
each count toward books and pages, but each rated book counts once toward the
average. Stats use current catalog page counts and your current personal
ratings, even if a rating is hidden from the community.

Did Not Finish attempts are counted separately by stop year. Page positions
count as saved; percentages are converted to rounded pages using the current
catalog page count. Undated attempts stay in private read history and are
not assigned to a year.

## Community ratings and reviews

Either signed-in role can rate a book from 0.25 to 5.00 in quarter-star steps,
write a review without a rating, or do both on its detail page. Each account can
edit or delete only its own contribution. Book details show full written reviews
with the reviewers’ sign-in emails; catalog results show only the average and
count. Text-only reviews do not affect either number. With no retained finish,
a rating stays out of both public summaries while the book is Did Not Finish
or while a new attempt is Reading with an earlier Did Not Finish in history.
Finishing the new attempt makes the rating eligible unless moderation hid it.
This reading rule does not hide the written review. Librarian deletion of an
unshelved book removes its ratings and reviews as well.

### Review moderation

Signed-in users can flag another account's written review from book details with
a nonblank reason. Only one open flag per reporter and review is allowed.
Librarians use **Moderation** to see current review text and open flags. Dismissing
one flag does not affect the review; hiding with a reason and confirmation
resolves all its open flags and removes its text and rating from community view.
The author sees the hide reason and cannot edit, delete, or repost that
contribution. Their saved personal rating, shelf, and reading goal are unchanged.

For an existing SQLite database, apply the additive schema updates with
`npm run db:push` against the intended database. A previously saved reading state
remains the current session (unless it was Want to read), and an existing dated
finish still counts once. Do not use `npm run db:reset` to upgrade a database you
want to keep.

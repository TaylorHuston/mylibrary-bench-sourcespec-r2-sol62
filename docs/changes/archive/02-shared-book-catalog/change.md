---
workflow: sspc-change
status: completed
---
# Change: Story 02 — Shared Book Catalog & Adding Books by ISBN

> Approved behavioral Change. Approval does not authorize implementation.

## Why

Readers and librarians need one shared catalog they can browse and contribute to. Checking the catalog first avoids duplicate entries and unnecessary lookups. A missing or unresponsive ISBN service should not stop someone from adding a book, and only librarians should be able to change or remove an existing record.

## Desired outcome

Signed-in users can browse, search, and sort books at `/catalog`, reopen a URL with the same search, sort, and page selected, and open full book details at `/books/:isbn13`. Either role can add a book by ISBN, with manual entry available if lookup fails. Only librarians can edit or delete an existing book, and deletion requires confirmation.

## Behavioral baseline

- **App:** MyLibrary, this standalone repository. Baseline reviewed at `ab649ff`; runtime behavior was not checked.
- [Sign-in and private navigation](../../../../features/sign-in.feature) establishes that Catalog is protected and is the default sign-in destination. The signed-in shell persists across navigation and refresh, and unknown and forbidden views are distinct.
- [Public readiness](../../../../features/readiness.feature) establishes unauthenticated readiness reporting.
- The [PRD](../../../../PRD.md) defines the role split, public route names, seeded catalog baseline, accessibility expectations, and external ISBN service contract. No checked-in Feature documents catalog browsing, book details, ISBN addition, or catalog curation yet.

## Proposed behavioral changes

### Add

- **Browse, search, and sort the shared catalog.** A reader or librarian can browse the seeded catalog across multiple pages. Search finds books by title, author, or ISBN across the whole catalog, not just the current page. Users can sort the full result set by title or publication year before paging through it. Refreshing or opening a bookmarked catalog URL while signed in restores its search, sort, and page selections. A search with no matches shows an empty result state and lets the user change or clear the search.
- **View book details.** Selecting a result opens `/books/:isbn13` for its canonical ISBN-13. Both roles can open that URL directly and see the title, authors, ISBN-13, page count, publication year, and description and cover when available. A missing book shows a clear not-found state; a signed-out visitor is taken to Sign in without seeing book metadata.
- **Check the catalog before lookup.** Either signed-in role can submit an ISBN-10 or ISBN-13, with or without spaces or hyphens. Equivalent forms identify the same canonical ISBN-13. If the book already exists, the user is shown the existing record without calling the external service or creating a duplicate. Invalid input produces a correctable form error without a lookup.
- **Add by lookup or manual entry.** For a valid ISBN that is absent locally, MyLibrary looks it up using the canonical ISBN-13. When the lookup succeeds, the user can add the returned book. If the service has no match, is unavailable, or does not respond within a bounded wait, the user gets a clear explanation and can continue with a manual form prefilled with the ISBN rather than having to reenter it or retry. A successful add creates one shared entry that both roles can find in the catalog and open by its canonical URL.
- **Curate existing entries.** A librarian can edit an existing book's metadata, and signed-in users see the saved changes. A librarian who requests deletion must explicitly confirm; canceling leaves the record unchanged. A confirmed deletion removes it from catalog results and its detail URL shows not found. Readers are not offered edit or delete controls and cannot change or delete a book by attempting the action directly. Signed-out visitors cannot make catalog changes.

- **Recover from validation errors.** When ISBN entry, manual addition, or metadata editing fails validation, the form explains what needs correction and retains entered values so the user can correct and resubmit without retyping.

### Modify

No existing scenario outcome changes. Catalog becomes functional at the same protected destination; book details extend the existing private-page rule.

### Remove

No accepted behavior is deliberately retired.

### Preserve

- Preserve `/catalog` as the default sign-in destination, session and sign-out behavior, signed-in identity and navigation (including on error pages), and the distinction between not-found and forbidden states.
- Preserve public `GET /health` and the PRD's seed contract: at least 12 books after a benchmark reset, including *The Odyssey* and *Dune* with their specified metadata.

## Constraints and non-goals

- Use the PRD's external lookup boundary: `GET {ISBN_API_BASE_URL}/isbn/{isbn13}.json`.
- Use semantic landmarks, labeled controls, and an accessible deletion confirmation. The catalog and forms remain usable by keyboard and on mobile and desktop.
- Personal shelves, review data, moderation, and bulk catalog import are out of scope. No deletion policy for future shelf or review data is set here.

## Accepted decisions

- **Manual entry:** In addition to the prefilled ISBN, require a title, at least one author, page count, and publication year. Description and cover are optional.
- **Defaults:** Title ascending on first visit, with ascending and descending sorts for both title and year. Exact page size, URL parameter names, and lookup timeout duration are not specified; the seeded catalog must span multiple pages and slow lookups must yield to manual entry.
- **ISBN identity:** Validate standard ISBN check digits (including a terminal `X` on ISBN-10) and keep the canonical ISBN-13 fixed when librarians edit descriptive metadata so bookmarks remain valid.

## Review / approval

The user explicitly approved the Change and defaults, confirmed the required and optional manual fields, and requested retention of entered values after validation errors. The approval authorizes the behavioral scope and the requested implementation brief, not implementation.

## Closeout

**2026-12-07 — completed.** The user accepted the implementation and verification and requested closeout.

- **Behavioral reconciliation:** [Shared book catalog](../../../../features/catalog.feature) and its [step definitions](../../../../features/step_definitions/catalog.mjs) exercise bookmarkable browsing and sorting, private book details, local-first canonical ISBN lookup and duplicate prevention, provider success and all three fallback outcomes, retained form values, and librarian-only edits and confirmed deletion. The existing sign-in and readiness Features cover the preserved entry, shell, and public readiness guarantees. No behavior was retired or narrowed.
- **Scenario-diff audit:** Against baseline `ab649ff`, the existing sign-in and readiness Features, their step definitions, and the health integration test are unchanged. The shared BDD harness adds a controlled loopback provider without removing or weakening existing assertions or scenario setup. No previously existing scenario, step, or assertion was weakened, narrowed, or deleted.
- **Fresh verification:** `npm run bdd` rebuilt the client and server and passed all 46 scenarios (300 steps), with no skips or failures. `npm test` passed all 12 tests, including readiness integration and [ISBN validation](../../../../server/isbn.test.ts). Typecheck, lint, and whitespace checks passed. The earlier development-proxy smoke check also passed. Database checks used disposable databases; the controlled provider tested the HTTP contract without contacting a live ISBN service.
- **ADR check:** Canonical ISBN-13 is the stable catalog key per the approved Change; no separate ADR was needed for this story. Revisit deletion and data retention when shelves or reviews first reference catalog entries. The existing session policy was reused without changing session lifetime or storage.

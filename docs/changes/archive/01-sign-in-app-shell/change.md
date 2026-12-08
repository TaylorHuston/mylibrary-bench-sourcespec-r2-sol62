---
workflow: sspc-change
status: completed
---
# Change: Story 01 — Sign-In & App Shell

## Why

MyLibrary is private. Readers and librarians need to sign in before browsing the catalog or viewing their personal library, and they need to know which account they are using on every signed-in page.

## Desired outcome

A seeded account can sign in, stay signed in across refreshes, navigate between Catalog and My Library, and sign out. Sign-in mistakes and inaccessible pages produce clear feedback without exposing protected content.

## Behavioral baseline

- **App:** MyLibrary, this standalone repository.
- **Documented contract:** [`PRD.md`](../../../../PRD.md), especially §2, defines seeded accounts and roles, top-level routes, public health, and accessibility expectations.
- **Evidence and gaps:** At baseline revision `c3eccbd`, no executable `.feature` records were found. The PRD describes intended behavior and the external contract; current runtime behavior was not verified.

## Proposed behavioral changes

### Add

- **Protected entry.** When a signed-out visitor opens `/catalog` or `/my-library` directly, they are taken to `/login` without seeing protected content.
- **Successful sign-in and refresh.** A seeded reader or librarian can sign in from `/login`; the default landing page is `/catalog`. Refreshing an authenticated page keeps the person signed in as the same account.
- **Invalid or incomplete sign-in.** An incorrect password produces a clear sign-in error that does not reveal whether the account exists; the visitor stays signed out and can retry. When email or password is blank, the form identifies the missing field or fields and lets the visitor correct them.
- **Duplicate submission.** While sign-in is pending, the form indicates that sign-in is underway and repeated clicks or submissions do not start a second attempt.
- **Signed-in app shell.** Every signed-in page, including error pages, shows the account email and role (`reader` or `librarian`), links to **Catalog** (`/catalog`) and **My Library** (`/my-library`), and a **Sign out** action.
- **Sign-out.** Signing out returns the visitor to `/login`. Refreshing or revisiting a protected page no longer gives them access.
- **Unknown and forbidden pages.** An unknown route shows a clear **Page not found** state. A signed-in person who lacks permission for a known view sees **Access denied** without seeing restricted content. Neither case crashes the app.

### Modify

No existing behavioral rules or scenarios were identified for revision.

### Remove

No behavior is deliberately retired.

### Preserve

Preserve the PRD's seeded local accounts and roles, route names, unauthenticated `GET /health`, and accessibility expectations: labeled controls, semantic landmarks, and usability on desktop and mobile.

## Constraints and non-goals

- Returning to the originally requested protected URL after sign-in is not required by this Change.
- Public signup, password reset, third-party sign-in, and catalog, personal-library, or moderation functionality beyond the shell and access states are out of scope. No restricted page is introduced solely to demonstrate **Access denied**.

## Open questions and assumptions

No open product decisions were identified at approval. The lack of an executable behavioral baseline remains an evidence gap.

## Review / approval

The user explicitly approved the behavioral proposal and confirmed email as the displayed identity and `/catalog` as the default landing page. Approval does not authorize implementation.

## Closeout

**2026-12-07 — completed.** The user accepted the implementation and verification and requested closeout.

- **Behavioral reconciliation:** [Sign-in and private navigation](../../../../features/sign-in.feature) covers the approved additions, including recovery from invalid and incomplete inputs, session lifecycle, signed-in shell, distinct error states, and accessible navigation. [Public readiness](../../../../features/readiness.feature) and the existing [health integration test](../../../../server/health.test.ts) cover the preserved unauthenticated readiness check. No behavior was retired.
- **Scenario-diff audit:** Compared the working tree with baseline `c3eccbd`. No Gherkin scenarios predated the Change, no existing assertion was removed or weakened, and `server/health.test.ts` is byte-for-byte unchanged. Closeout added single-blank-field examples and tightened the main-landmark assertion without weakening earlier Story 01 scenarios.
- **Verification:** `npm run bdd` rebuilt the app and passed all 18 scenarios (111 steps). `npm test` passed the health integration test; `npm run typecheck`, `npm run lint`, and `git diff --check HEAD` passed. The Vite development-proxy smoke check passed during implementation. Test databases were disposable.
- **Coverage boundary:** The forbidden state was exercised at the authorization and rendering boundary using a policy fixture. There is no live restricted route in Story 01, so it was not a browser journey.
- **ADR candidate:** Session state is process-local: it survives page refreshes but ends on server restart. Revisit the session store if deployment requires sessions to survive restarts or span multiple instances; no ADR was created at closeout.

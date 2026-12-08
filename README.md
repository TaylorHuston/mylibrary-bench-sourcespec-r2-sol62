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

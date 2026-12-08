import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Express } from "express";
import { hashPassword } from "./passwords.js";

const reader = "reader@mylibrary.local";
const other = "other@mylibrary.local";
const librarian = "librarian@mylibrary.local";
const password = "shelf-test-password";
const privateBook = "9780140449136";
const progressBook = "9780441172719";
const raceBook = "9780547928227";
const goalBook = "9780141439518";
const libraryBook = "9780451526342";
const shelf = "/api/shelf";
const entry = (isbn13: string) => `${shelf}/${isbn13}`;

let dir: string;
let app: Express;
let db: typeof import("./db.js").prisma | undefined;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "mylibrary-shelf-"));
  vi.stubEnv("DATABASE_URL", `file:${join(dir, "test.sqlite")}`);
  execFileSync("npm", ["run", "db:push", "--", "--skip-generate"], { env: process.env, stdio: "pipe" });
  const [{ createApp }, { prisma }] = await Promise.all([import("./app.js"), import("./db.js")]);
  db = prisma;
  app = createApp();
  const passwordHash = await hashPassword(password);
  await db.account.createMany({ data: [
    { email: reader, role: "reader", passwordHash },
    { email: other, role: "reader", passwordHash },
    { email: librarian, role: "librarian", passwordHash },
  ] });
  await db.book.createMany({ data: [privateBook, progressBook, raceBook, goalBook, libraryBook].map((isbn13) => ({
    isbn13, title: isbn13, authors: "Test Author", pageCount: 250, publishYear: 2000,
  })) });
}, 20_000);

afterAll(async () => {
  try {
    await db?.$disconnect();
  } finally {
    vi.unstubAllEnvs();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

async function signIn(email: string, role = "reader") {
  const agent = request.agent(app);
  const res = await agent.post("/api/session").send({ email, password }).expect(200, { email, role });
  const cookies = res.headers["set-cookie"] as unknown as string[];
  return { agent, cookie: cookies[0].split(";")[0] };
}

it("scopes every shelf operation to the active account and revokes access on sign-out", async () => {
  const { agent: owner, cookie } = await signIn(reader);
  const { agent: staff } = await signIn(librarian, "librarian");
  const path = entry(privateBook);
  const reason = "My private reason";
  await owner.put(path).send({ status: "dnf", unit: "pages", position: 0, dnfReason: reason }).expect(200);
  await staff.get(path).expect(200, "null");
  await staff.get(shelf).expect(200, []);
  await staff.patch(path).send({ unit: "pages", position: 25 }).expect(409);
  const blocked = await staff.delete(`/api/books/${privateBook}`).expect(409);
  expect(blocked.body).toEqual({ error: "This book cannot be deleted while it is on a personal shelf." });

  const ownerId = (await db!.account.findUniqueOrThrow({ where: { email: reader }, select: { id: true } })).id;
  await staff.put(path).send({ accountId: ownerId, status: "reading" }).expect(200);
  await staff.patch(path).send({ accountId: ownerId, unit: "pages", position: 25 }).expect(200);
  await staff.delete(path).send({ accountId: ownerId }).expect(204);
  await staff.get(path).expect(200, "null");
  const own = await owner.get(path).expect(200).expect("Cache-Control", "no-store");
  expect(own.body).toEqual({ isbn13: privateBook, status: "dnf", unit: "pages", position: 0, dnfReason: reason, completionDate: null });
  const ownShelf = await owner.get(shelf).expect(200).expect("Cache-Control", "no-store");
  expect(ownShelf.body).toEqual([{
    ...own.body, title: privateBook, authors: ["Test Author"], rating: null, updatedAt: expect.any(String),
  }]);

  await owner.delete("/api/session").expect(204);
  const formerSession = request(app);
  await formerSession.get(shelf).set("Cookie", cookie).expect(401);
  await formerSession.get(path).set("Cookie", cookie).expect(401);
  await formerSession.put(path).send({ status: "reading" }).expect(401);
  await formerSession.patch(path).send({ unit: "pages", position: 25 }).expect(401);
  await formerSession.delete(path).set("Cookie", cookie).expect(401);
});

it("validates progress, replaces the latest position, and clears the completion date on status change", async () => {
  const { agent } = await signIn(other);
  const path = entry(progressBook);
  await agent.put(path).send({ status: "reading" }).expect(200);
  await agent.put(path).send({ status: "reading" }).expect(200);
  const initialShelf = await agent.get(shelf).expect(200);
  expect(initialShelf.body).toEqual([{
    isbn13: progressBook, status: "reading", title: progressBook, authors: ["Test Author"],
    completionDate: null, dnfReason: null, position: null, unit: null, rating: null, updatedAt: expect.any(String),
  }]);

  await agent.patch(path).send({ unit: "pages", position: 250 }).expect(200);
  for (const [unit, position] of [["pages", 251], ["pages", 1.25], ["pages", -1], ["percent", 100.01]]) {
    await agent.patch(path).send({ unit, position }).expect(400);
  }
  const saved = await agent.get(path).expect(200);
  expect(saved.body).toMatchObject({ status: "reading", position: 250, unit: "pages" });
  const next = await agent.patch(path).send({ unit: "percent", position: 100 }).expect(200);
  expect(next.body).toMatchObject({ status: "reading", position: 100, unit: "percent" });

  await agent.put(path).send({ status: "finished", completionDate: "2023-02-29" }).expect(400);
  const finished = await agent.put(path).send({ status: "finished", completionDate: "2024-02-29" }).expect(200);
  expect(finished.body.completionDate).toBe("2024-02-29");
  await agent.patch(path).send({ unit: "pages", position: 0 }).expect(409);
  const reopened = await agent.put(path).send({ status: "reading" }).expect(200);
  expect(reopened.body).toMatchObject({ status: "reading", completionDate: null });
  const resumed = await agent.get(path).expect(200);
  expect(resumed.body.completionDate).toBeNull();
});

it("does not orphan a shelf entry when adding it competes with catalog deletion", async () => {
  const { agent: owner } = await signIn(reader);
  const { agent: staff } = await signIn(librarian, "librarian");
  const path = entry(raceBook);
  const catalog = `/api/books/${raceBook}`;
  const [add, remove] = await Promise.all([
    owner.put(path).send({ status: "want-to-read" }),
    staff.delete(catalog),
  ]);
  if (add.status === 200) {
    expect(remove.status).toBe(409);
    await staff.get(catalog).expect(200);
    const saved = await owner.get(path).expect(200);
    expect(saved.body.status).toBe("want-to-read");
    await owner.delete(path).expect(204);
    await staff.delete(catalog).expect(204);
  } else {
    expect([add.status, remove.status]).toEqual([404, 204]);
  }
  await staff.get(catalog).expect(404);
  await owner.get(path).expect(200, "null");
});

it("projects only the active account's rating and advances recency only on saved shelf changes", async () => {
  const { agent: owner } = await signIn(reader);
  const { agent: staff } = await signIn(librarian, "librarian");
  const accountId = (await db!.account.findUniqueOrThrow({ where: { email: reader } })).id;
  const path = entry(libraryBook);
  const savedRow = { accountId, isbn13: libraryBook };
  const findRow = (rows: Array<{ isbn13: string }>) => rows.find(({ isbn13 }) => isbn13 === libraryBook);
  const previous = new Date("2000-01-01T00:00:00Z");
  await db!.shelfEntry.create({ data: { ...savedRow, status: "reading" } });
  await db!.book.update({ where: { isbn13: libraryBook }, data: { authors: "First Author\nSecond Author" } });

  await staff.put(`/api/reviews/${libraryBook}`).send({ rating: 5 }).expect(204);
  expect(findRow((await owner.get(shelf).expect(200)).body)).toMatchObject({
    authors: ["First Author", "Second Author"], rating: null, updatedAt: null,
  });

  // Use an older timestamp to avoid clock-resolution dependence when asserting a write.
  await db!.shelfEntry.update({ where: { accountId_isbn13: savedRow }, data: { updatedAt: previous } });
  await owner.patch(path).send({ position: 50, unit: "percent" }).expect(200);
  const changed = findRow((await owner.get(shelf).expect(200)).body);
  expect(changed).toMatchObject({ position: 50, unit: "percent", updatedAt: expect.any(String) });
  expect(Date.parse((changed as { updatedAt: string }).updatedAt)).toBeGreaterThan(previous.getTime());

  await owner.patch(path).send({ position: 101, unit: "percent" }).expect(400);
  await staff.patch(`/api/books/${libraryBook}`).send({
    title: "Updated Title", authors: ["New Author"], pageCount: 250, publishYear: 2000,
  }).expect(204);
  await owner.put(`/api/reviews/${libraryBook}`).send({ rating: 3.25 }).expect(204);
  expect(findRow((await owner.get(shelf).expect(200)).body)).toEqual({
    ...changed, title: "Updated Title", authors: ["New Author"], rating: 3.25,
  });
  expect(findRow((await staff.get(shelf).expect(200)).body)).toBeUndefined();
});

it("scopes annual targets and counts to the session and validates before saving", async () => {
  const { agent: owner, cookie } = await signIn(reader);
  const { agent: staff } = await signIn(librarian, "librarian");
  const goal = "/api/reading-goal?year=2032";
  const next = "/api/reading-goal?year=2033";
  const accountId = (await db!.account.findUniqueOrThrow({ where: { email: reader } })).id;

  await owner.put(entry(goalBook)).send({ status: "finished", completionDate: "2032-12-31" }).expect(200);
  await staff.put(entry(goalBook)).send({ status: "finished", completionDate: "2033-01-01" }).expect(200);
  await owner.get(goal).expect(200, { year: 2032, finished: 1, target: null });
  await staff.get(goal).expect(200, { year: 2032, finished: 0, target: null });
  await owner.get(next).expect(200, { year: 2033, finished: 0, target: null });
  await staff.get(next).expect(200, { year: 2033, finished: 1, target: null });
  await owner.put(goal).send({ target: 3 }).expect(200, { year: 2032, finished: 1, target: 3 });
  await owner.put(next).send({ target: 7 }).expect(200, { year: 2033, finished: 0, target: 7 });
  await staff.put(goal + `&accountId=${accountId}`).send({ accountId, target: 99 })
    .expect(200, { year: 2032, finished: 0, target: 99 });
  for (const target of [0, -1, 1.5, null, "4", Number.MAX_SAFE_INTEGER + 1]) {
    await owner.put(goal).send({ target }).expect(400);
  }
  await owner.get(goal).expect(200, { year: 2032, finished: 1, target: 3 }).expect("Cache-Control", "no-store");
  await owner.put(goal).send({ target: 1 }).expect(200, { year: 2032, finished: 1, target: 1 });
  await owner.get(next).expect(200, { year: 2033, finished: 0, target: 7 });
  await owner.get("/api/reading-goal?year=0").expect(400);
  await owner.put("/api/reading-goal").send({ target: 1 }).expect(400);
  await owner.delete("/api/session").expect(204);
  await request(app).get(goal).set("Cookie", cookie).expect(401);
  await request(app).put(goal).set("Cookie", cookie).send({ target: 2 }).expect(401);
});

it("keeps read history private and preserves earlier reads through correction, fallback, and removal", async () => {
  const { agent: owner, cookie } = await signIn(reader);
  const { agent: staff } = await signIn(librarian, "librarian");
  const isbn13 = "9780141439563";
  const path = entry(isbn13);
  const reads = `${path}/reads`;
  const book = `/api/books/${isbn13}`;
  const accountId = (await db!.account.findUniqueOrThrow({ where: { email: reader } })).id;
  const goal = "/api/reading-goal?year=2019";
  await db!.book.create({ data: { isbn13, title: "A Read to Keep", authors: "Author", pageCount: 250, publishYear: 2000 } });
  // The existing database's current row has no session identity until it is moved or replaced.
  await db!.shelfEntry.create({ data: { accountId, isbn13, status: "finished", completionDate: "2019-12-31", position: 250, unit: "pages" } });
  const saved = await owner.get(reads).expect(200).expect("Cache-Control", "no-store");
  const first = saved.body[0];
  expect(saved.body).toEqual([{
    readId: expect.any(String), current: true, status: "finished", completionDate: "2019-12-31",
    position: 250, unit: "pages", dnfReason: null,
  }]);
  await owner.get(goal).expect(200, { year: 2019, target: null, finished: 1 });
  await owner.post(`${path}/tags`).send({ label: "Read again" }).expect(204);
  await staff.put(path).send({ status: "reading" }).expect(200);
  const staffReads = (await staff.get(reads).expect(200)).body;
  expect(staffReads).toEqual([expect.objectContaining({ status: "reading", readId: expect.any(String) })]);
  await staff.post(reads).send({ accountId, status: "finished" }).expect(409);
  await staff.delete(`${reads}/${first.readId}`).send({ accountId }).expect(404);
  await staff.get(reads).expect(200, staffReads);
  await request(app).get(reads).expect(401);
  await request(app).post(reads).send({ status: "reading" }).expect(401);
  await request(app).delete(`${reads}/${first.readId}`).expect(401);
  await owner.post(reads).send({ status: "dnf", position: 0, unit: "pages", dnfReason: " " }).expect(400);
  await owner.get(reads).expect(200, [first]);

  const second = await owner.post(reads).send({ status: "reading" }).expect(201);
  expect(second.body).toMatchObject({ status: "reading", position: null, unit: null, completionDate: null });
  await owner.patch(path).send({ position: 40, unit: "percent" }).expect(200);
  await owner.put(path).send({ status: "finished", completionDate: "2019-01-01" }).expect(200);
  const [newer] = (await owner.get(reads).expect(200)).body;
  await owner.put(goal).send({ target: 1 }).expect(200, { year: 2019, target: 1, finished: 2 });
  await owner.post(reads).send({ status: "finished", completionDate: "2020-01-01" }).expect(201);
  const [last] = (await owner.get(reads).expect(200)).body;
  await owner.delete(`${reads}/${last.readId}`).expect(200, {
    isbn13, status: "finished", completionDate: "2019-01-01", position: 40, unit: "percent", dnfReason: null,
  });
  await owner.get(reads).expect(200, [newer, { ...first, current: false }]);
  await owner.put(path).send({ status: "dnf", position: 0, unit: "pages", dnfReason: "Correction" }).expect(200);
  await owner.get(goal).expect(200, { year: 2019, target: 1, finished: 1 });
  expect((await owner.get(reads).expect(200)).body[0]).toMatchObject({ readId: newer.readId, status: "dnf", dnfReason: "Correction" });
  await owner.put(path).send({ status: "finished", completionDate: "2019-02-01" }).expect(200);
  await owner.get(goal).expect(200, { year: 2019, target: 1, finished: 2 });
  await owner.put(path).send({ status: "want-to-read" }).expect(200);
  await owner.get(goal).expect(200, { year: 2019, target: 1, finished: 1 });
  await owner.get(reads).expect(200, [{ ...first, current: false }]);
  await owner.post(reads).send({ status: "reading" }).expect(201);
  const [current] = (await owner.get(reads).expect(200)).body;
  await owner.delete(`${reads}/${first.readId}`).expect(200);
  await owner.get(goal).expect(200, { year: 2019, target: 1, finished: 0 });
  await owner.delete(`${reads}/${current.readId}`).expect(200, {
    isbn13, status: "want-to-read", completionDate: null, position: null, unit: null, dnfReason: null,
  });
  await owner.get(reads).expect(200, []);
  expect((await owner.get(`${path}/tags`).expect(200)).body).toEqual([{ id: expect.any(String), label: "Read again" }]);
  await staff.delete(path).expect(204);
  await staff.delete(book).expect(409);

  await owner.put(path).send({ status: "finished", completionDate: "2019-01-01" }).expect(200);
  await owner.post(reads).send({ status: "finished", completionDate: "2019-02-01" }).expect(201);
  await owner.delete(path).expect(204);
  await owner.get(reads).expect(200, []);
  await owner.get(goal).expect(200, { year: 2019, target: 1, finished: 0 });
  await owner.get(`${path}/tags`).expect(200, []);
  expect(await db!.previousRead.count({ where: { accountId, isbn13 } })).toBe(0);
  await staff.delete(book).expect(204);
  await owner.delete("/api/session").expect(204);
  await request(app).get(reads).set("Cookie", cookie).expect(401);
});

it("preserves the stop year across correction, restart, promotion, and a later finish", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date(2079, 11, 31, 23, 59));
    const { agent: owner, cookie } = await signIn(reader);
    const { agent: staff } = await signIn(librarian, "librarian");
    const accountId = (await db!.account.findUniqueOrThrow({ where: { email: reader } })).id;
    const path = entry(progressBook);
    const reads = `${path}/reads`;
    const oldYear = "/api/reading-stats?year=2079";
    const newYear = "/api/reading-stats?year=2080";
    const check = async (year: number, finished: number, dnf: number, dnfPages: number) =>
      owner.get(`/api/reading-stats?year=${year}`).expect(200, {
        year, finished, finishedPages: 250 * finished, averageRating: null, dnf, dnfPages, hasUndatedDnf: false,
      });

    await owner.put(path).send({ status: "dnf", position: 40, unit: "pages", dnfReason: "December stop" }).expect(200);
    const [first] = (await owner.get(reads).expect(200)).body;
    const restart = `${reads}/${first.readId}/restart`;
    await owner.get("/api/reading-stats").expect(200).expect("Cache-Control", "no-store");
    await check(2079, 0, 1, 40);
    await staff.get(oldYear + `&accountId=${accountId}`).expect(200, {
      year: 2079, finished: 0, finishedPages: 0, averageRating: null, dnf: 0, dnfPages: 0, hasUndatedDnf: false,
    });
    await staff.post(restart).send({ accountId }).expect(409);
    await request(app).get(oldYear).expect(401).expect("Cache-Control", "no-store");
    await request(app).post(restart).expect(401);
    await owner.post(reads).send({ status: "finished" }).expect(409);
    await owner.get(reads).expect(200, [first]);

    vi.setSystemTime(new Date(2080, 0, 1, 0, 1));
    await owner.put(path).send({ status: "dnf", position: 41, unit: "pages", dnfReason: "Corrected stop" }).expect(200);
    await check(2079, 0, 1, 41);
    await check(2080, 0, 0, 0);
    const attempts = await Promise.all([owner.post(restart), owner.post(restart)]);
    expect(attempts.map(({ status }) => status).sort()).toEqual([201, 409]);
    const [second, earlier] = (await owner.get(reads).expect(200)).body;
    expect(earlier).toEqual({ ...first, current: false, position: 41, dnfReason: "Corrected stop" });
    expect(second).toMatchObject({ current: true, status: "reading", position: null, unit: null, dnfReason: null, completionDate: null });

    await owner.delete(`${reads}/${second.readId}`).expect(200);
    await check(2079, 0, 1, 41);
    await owner.post(restart).expect(201);
    await owner.patch(path).send({ unit: "pages", position: 100 }).expect(200);
    await owner.put(path).send({ status: "finished" }).expect(200);
    await owner.get("/api/reading-goal?year=2080").expect(200, { year: 2080, target: null, finished: 1 });
    await check(2079, 0, 1, 41);
    await check(2080, 1, 0, 0);
    expect((await owner.get("/api/reading-stats").expect(200)).body.year).toBe(2080);

    // DNF logged via the existing re-read path also gets its own stop date.
    await owner.post(reads).send({ status: "dnf", position: 50, unit: "percent", dnfReason: "January stop" }).expect(201);
    await check(2080, 1, 1, 125);
    await owner.delete(`${reads}/${first.readId}`).expect(200);
    await check(2079, 0, 0, 0);
    await check(2080, 1, 1, 125);
    await owner.delete(path).expect(204);
    await check(2080, 0, 0, 0);
    for (const query of ["", "0", "10000", "20.5", "2080&year=2079"]) {
      await owner.get(`/api/reading-stats?year=${query}`).expect(400);
    }
    await owner.delete("/api/session").expect(204);
    await request(app).get(newYear).set("Cookie", cookie).expect(401);
  } finally {
    vi.useRealTimers();
  }
});

it("uses current catalog pages and personal ratings, not a historical snapshot or community rating", async () => {
  const { agent: owner } = await signIn(reader);
  const { agent: staff } = await signIn(librarian, "librarian");
  const isbn13 = libraryBook;
  const path = entry(isbn13);
  const reviews = `/api/reviews/${isbn13}`;
  const year = 2084;
  const stats = `/api/reading-stats?year=${year}`;
  const accountId = (await db!.account.findUniqueOrThrow({ where: { email: reader } })).id;
  await owner.put(path).send({ status: "finished", completionDate: "2084-01-01" }).expect(200);
  await owner.post(`${path}/reads`).send({ status: "finished", completionDate: "2084-03-01" }).expect(201);
  // A deterministic past-year stop fixture keeps catalog edit assertions independent of the clock.
  await db!.previousRead.create({ data: {
    accountId, isbn13, readId: "stats-stop", status: "dnf", unit: "percent", position: 50, stoppedDate: "2084-02-01",
    dnfReason: "Private stop",
  } });
  await owner.put(reviews).send({ rating: 3.25 }).expect(204);
  await staff.put(reviews).send({ rating: 5 }).expect(204);
  const before = { year, finished: 2, finishedPages: 500, averageRating: 3.25, dnf: 1, dnfPages: 125, hasUndatedDnf: false };
  await owner.get(stats).expect(200, before);
  await staff.patch(`/api/books/${isbn13}`).send({
    title: "Updated Title", authors: ["New Author"], pageCount: 301, publishYear: 2000,
  }).expect(204);
  await owner.put(reviews).send({ rating: 4.75 }).expect(204);
  const updated = { ...before, finishedPages: 602, averageRating: 4.75, dnfPages: 151 };
  await owner.get(stats).expect(200, updated);
  await owner.put(reviews).send({ reviewText: "Now unrated" }).expect(204);
  await owner.get(stats).expect(200, { ...updated, averageRating: null });
});

it("keeps private tag references and assignments scoped to the active account", async () => {
  const { agent: owner, cookie } = await signIn(reader);
  const { agent: staff } = await signIn(librarian, "librarian");
  const isbn13 = "9781234569303";
  const path = entry(isbn13);
  const tags = `${path}/tags`;
  const index = `${shelf}/tags`;
  const label = "Personal shortlist";
  const previous = new Date("2000-01-01T00:00:00Z");
  await db!.book.create({ data: { isbn13, title: "Tagged Book", authors: "Author", pageCount: 250, publishYear: 2000 } });
  await owner.post(tags).send({ label }).expect(409);
  await owner.put(path).send({ status: "reading" }).expect(200);
  const accountId = (await db!.account.findUniqueOrThrow({ where: { email: reader } })).id;
  await db!.shelfEntry.update({ where: { accountId_isbn13: { accountId, isbn13 } }, data: { updatedAt: previous } });
  await owner.post(tags).send({ label: "  " }).expect(400);
  await owner.post(tags).send({ label: `  ${label}  ` }).expect(204);
  const [{ id }] = (await owner.get(tags).expect(200).expect("Cache-Control", "no-store")).body;
  expect(id).toEqual(expect.any(String));
  const recency = (await owner.get(shelf)).body.find((row: { isbn13: string }) => row.isbn13 === isbn13).updatedAt;
  expect(Date.parse(recency)).toBeGreaterThan(previous.getTime());
  await owner.post(tags).send({ label: label.toUpperCase() }).expect(204);
  await owner.get(index).expect(200, [{ id, label, books: [isbn13] }]);
  expect((await owner.get(shelf)).body.find((row: { isbn13: string }) => row.isbn13 === isbn13).updatedAt).toBe(recency);

  await staff.put(path).send({ status: "reading" }).expect(200);
  await staff.get(tags).expect(200, []);
  await staff.get(index).expect(200, []);
  await staff.post(tags).send({ label, accountId }).expect(204);
  const [{ id: staffTag }] = (await staff.get(tags).expect(200)).body;
  expect(staffTag).not.toBe(id);
  await staff.delete(`${tags}/${id}`).expect(204);
  await staff.delete(`${tags}/not-a-tag`).expect(204);
  await staff.get(tags).expect(200, [{ id: staffTag, label }]);
  await owner.get(tags).expect(200, [{ id, label }]);
  for (const url of ["/api/books?q=Tagged+Book", `/api/books/${isbn13}`]) {
    const response = await staff.get(url).expect(200);
    expect(response.text).not.toContain(label);
    expect(response.text).not.toContain(id);
  }

  await owner.delete("/api/session").expect(204);
  await request(app).get(index).set("Cookie", cookie).expect(401);
  await request(app).get(tags).set("Cookie", cookie).expect(401);
  await request(app).post(tags).send({ label }).expect(401);
  await request(app).delete(`${tags}/${id}`).expect(401);
  const { agent: signedBackIn } = await signIn(reader);
  await signedBackIn.get(tags).expect(200, [{ id, label }]);
  await signedBackIn.delete(path).expect(204);
  await signedBackIn.get(index).expect(200, []);
  await signedBackIn.put(path).send({ status: "reading" }).expect(200);
  await signedBackIn.get(tags).expect(200, []);
  await staff.get(tags).expect(200, [{ id: staffTag, label }]);
});

it("authorizes warning changes, excludes reusable labels before paging, and clears warnings on book deletion", async () => {
  const { agent: owner } = await signIn(reader);
  const { agent: staff } = await signIn(librarian, "librarian");
  const books = ["9781234569310", "9781234569327", "9781234569334", "9781234569341", "9781234569358", "9781234569365", "9781234569372"];
  const data = books.map((isbn13, index) => ({ isbn13, title: `Filter fixture ${index + 1}`, authors: "Author", pageCount: 200, publishYear: 2000 }));
  await db!.book.createMany({ data });
  const book = `/api/books/${books[0]}`;
  const warnings = (isbn13: string) => `/api/books/${isbn13}/warnings`;
  const path = warnings(books[0]);
  await owner.post(path).send({ label: "Storm" }).expect(403);
  await request(app).get(book).expect(401);
  await request(app).post(path).send({ label: "Storm" }).expect(401);
  await request(app).delete(path).send({ label: "Storm" }).expect(401);
  await staff.post(path).send({ label: "   " }).expect(400);
  await staff.post(path).send({ label: " Storm " }).expect(204);
  await staff.post(path).send({ label: "STORM" }).expect(204);
  await staff.post(warnings(books[1])).send({ label: "storm" }).expect(204);
  await staff.post(warnings(books[2])).send({ label: "Other warning" }).expect(204);
  await owner.delete(path).send({ label: "storm" }).expect(403);
  expect((await owner.get(book).expect(200)).body.warnings).toEqual([{ key: "storm", label: "Storm" }]);
  const list = "/api/books?q=Filter+fixture";
  expect((await owner.get(`${list}&page=2`).expect(200)).body).toMatchObject({ page: 2, pageCount: 2 });
  const excluded = (await owner.get(`${list}&exclude=SToRm&exclude=Other+warning&page=2`).expect(200)).body;
  expect(excluded).toMatchObject({ page: 1, pageCount: 1, warningOptions: [{ key: "other warning", label: "Other warning" }, { key: "storm", label: "Storm" }] });
  expect(excluded.books.map((row: { isbn13: string }) => row.isbn13)).toEqual(books.slice(3));

  await owner.put(entry(books[0])).send({ status: "reading" }).expect(200);
  await staff.delete(book).expect(409);
  expect((await owner.get(book).expect(200)).body.warnings).toHaveLength(1);
  await owner.delete(entry(books[0])).expect(204);
  await staff.delete(book).expect(204);
  await staff.post(path).send({ label: "Storm" }).expect(404);
  await owner.post("/api/books").send({ ...data[0], authors: ["Author"], warnings: ["Storm"] }).expect(201);
  expect((await owner.get(book).expect(200)).body.warnings).toEqual([]);
  expect((await owner.get(`/api/books/${books[1]}`).expect(200)).body.warnings).toEqual([{ key: "storm", label: "storm" }]);
});

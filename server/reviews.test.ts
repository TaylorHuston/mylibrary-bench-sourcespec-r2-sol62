import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { hashPassword } from "./passwords.js";

const reader = "reader@mylibrary.local";
const other = "other@mylibrary.local";
const librarian = "librarian@mylibrary.local";
const password = "review-test-password";
const ownershipBook = "9780140449136";
const aggregateBook = "9780441172719";
const textOnlyBook = "9780141439518";
const cleanupBook = "9780547928227";
const raceBook = "9780141439556";
const books = "/api/books";
const detail = (isbn13: string) => `${books}/${isbn13}`;
const review = (isbn13: string) => `/api/reviews/${isbn13}`;
const shelf = (isbn13: string) => `/api/shelf/${isbn13}`;
const book = (isbn13: string) => ({ isbn13, title: isbn13, authors: ["Test Author"], pageCount: 250, publishYear: 2000 });

let dir: string;
let app: Express;
let db: typeof import("./db.js").prisma | undefined;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "mylibrary-reviews-"));
  vi.stubEnv("DATABASE_URL", `file:${join(dir, "test.sqlite")}`);
  execFileSync("npm", ["run", "db:push", "--", "--skip-generate"], { env: process.env, stdio: "pipe" });
  const [{ createApp }, { prisma }] = await Promise.all([import("./app.js"), import("./db.js")]);
  db = prisma;
  app = createApp();
  const passwordHash = await hashPassword(password);
  await db.account.createMany({ data: [reader, other, librarian].map((email) => ({
    email, passwordHash, role: email === librarian ? "librarian" : "reader",
  })) });
  await db.book.createMany({ data: [ownershipBook, aggregateBook, textOnlyBook, cleanupBook, raceBook].map((isbn13) => ({
    ...book(isbn13), authors: "Test Author",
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

async function signIn(email: string) {
  const agent = request.agent(app);
  const res = await agent.post("/api/session").send({ email, password }).expect(200);
  const cookies = res.headers["set-cookie"] as unknown as string[];
  return { agent, cookie: cookies[0].split(";")[0] };
}

type SessionAgent = Awaited<ReturnType<typeof signIn>>["agent"];
async function expectSummary(agent: SessionAgent, isbn: string, average: number | null, count: number) {
  const expected = { count, average };
  const details = await agent.get(detail(isbn)).expect(200);
  const catalog = await agent.get(books).query({ q: isbn }).expect(200);
  expect(details.body.ratingSummary).toEqual(expected);
  expect(catalog.body.books).toEqual([expect.objectContaining({ isbn13: isbn, ratingSummary: expected })]);
  expect(catalog.body.books[0]).not.toHaveProperty("reviews");
  expect(catalog.body.books[0]).not.toHaveProperty("myContribution");
  return details.body;
}

it("keeps contributions private to active sessions and individual changes scoped to the author", async () => {
  const { agent: owner, cookie } = await signIn(reader);
  const { agent: staff } = await signIn(librarian);
  const path = review(ownershipBook);
  const contribution = { rating: 4.25, reviewText: "The original review" };
  const ownerId = (await db!.account.findUniqueOrThrow({ where: { email: reader }, select: { id: true } })).id;

  // Simultaneous saves create one contribution, and invalid edits cannot overwrite it.
  const { agent: secondSession } = await signIn(reader);
  await Promise.all([owner.put(path).send(contribution).expect(204), secondSession.put(path).send(contribution).expect(204)]);
  for (const rating of [0, -0.25, 3.6, 5.25, "4.25"]) {
    await owner.put(path).send({ rating, reviewText: "Invalid edit" }).expect(400);
  }
  await staff.put(path).send({ accountId: ownerId, rating: 2.5, reviewText: "Staff's own review" }).expect(204);
  const staffView = await expectSummary(staff, ownershipBook, 3.375, 2);
  expect(staffView.myContribution).toEqual({ rating: 2.5, reviewText: "Staff's own review" });
  await staff.delete(path).send({ accountId: ownerId }).expect(204);
  expect((await expectSummary(staff, ownershipBook, 4.25, 1)).myContribution).toBeNull();
  const saved = await expectSummary(owner, ownershipBook, 4.25, 1);
  expect(saved.myContribution).toEqual(contribution);
  expect(saved.reviews).toEqual([{ ...contribution, reviewerEmail: reader }]);

  await owner.delete("/api/session").expect(204);
  const guest = request(app);
  await guest.get(books).expect(401);
  await guest.get(detail(ownershipBook)).set("Cookie", cookie).expect(401);
  await guest.put(path).send(contribution).expect(401);
  await guest.delete(path).set("Cookie", cookie).expect(401);
  await secondSession.delete(path).expect(204);
  expect((await expectSummary(staff, ownershipBook, null, 0)).reviews).toEqual([]);
});

it("stores text-only reviews independently of numeric summaries and rejects empty edits", async () => {
  const { agent: author } = await signIn(reader);
  const { agent: peer } = await signIn(other);
  const path = review(textOnlyBook);
  const reviewText = "A review without any stars";
  const textOnly = { rating: null, reviewText };

  await author.put(path).send({ reviewText }).expect(204);
  expect((await expectSummary(peer, textOnlyBook, null, 0)).reviews)
    .toEqual([{ ...textOnly, reviewerEmail: reader }]);
  await peer.put(path).send({ rating: 4.25 }).expect(204);
  await author.put(path).send({ rating: null, reviewText: "  " })
    .expect(400, { error: "Enter a rating or write a review." });
  expect((await expectSummary(author, textOnlyBook, 4.25, 1)).myContribution).toEqual(textOnly);

  await author.put(path).send({ rating: 3.25, reviewText }).expect(204);
  await expectSummary(peer, textOnlyBook, 3.75, 2);
  await author.put(path).send(textOnly).expect(204);
  expect((await expectSummary(peer, textOnlyBook, 4.25, 1)).reviews)
    .toEqual([{ ...textOnly, reviewerEmail: reader }]);
});

it("recalculates both summaries from the same-book DNF status without exposing shelf fields", async () => {
  const { agent: author } = await signIn(reader);
  const { agent: peer } = await signIn(other);
  const { agent: staff } = await signIn(librarian);
  const path = review(aggregateBook);
  const dnf = { status: "dnf", position: 30, unit: "pages", dnfReason: "A private reason" };
  await author.put(shelf(ownershipBook)).send(dnf).expect(200);
  await author.put(path).send({ rating: 1, reviewText: "My written review" }).expect(204);
  await peer.put(path).send({ rating: 4.25 }).expect(204);
  await staff.put(path).send({ rating: 3.25, reviewText: "  " }).expect(204);
  await expectSummary(peer, aggregateBook, 8.5 / 3, 3);

  await author.put(shelf(aggregateBook)).send({ ...dnf, dnfReason: " " }).expect(400);
  await expectSummary(peer, aggregateBook, 8.5 / 3, 3);
  await author.put(shelf(aggregateBook)).send(dnf).expect(200);
  const details = await expectSummary(peer, aggregateBook, 3.75, 2);
  expect(details.reviews).toEqual([{ rating: 1, reviewText: "My written review", reviewerEmail: reader }]);
  expect(JSON.stringify(details)).not.toContain(dnf.dnfReason);
  expect(details).not.toHaveProperty("shelf");
  await author.put(shelf(aggregateBook)).send({ status: "reading" }).expect(200);
  await expectSummary(peer, aggregateBook, 8.5 / 3, 3);
  await author.put(shelf(aggregateBook)).send(dnf).expect(200);
  await expectSummary(peer, aggregateBook, 3.75, 2);
  await author.delete(shelf(aggregateBook)).expect(204);
  expect((await expectSummary(peer, aggregateBook, 8.5 / 3, 3)).reviews).toEqual(details.reviews);
});

it("uses the contributor's retained finish without exposing it or counting the rating twice", async () => {
  const { agent: author } = await signIn(reader);
  const { agent: peer } = await signIn(other);
  const isbn13 = "9781234569099";
  const entry = shelf(isbn13);
  const reads = `${entry}/reads`;
  const reviewText = "Still liked the first read.";
  const dnf = { status: "dnf", position: 15, unit: "pages", dnfReason: "Private re-read reason" };
  await db!.book.create({ data: { ...book(isbn13), authors: "Test Author" } });
  await author.put(review(isbn13)).send({ rating: 4.25, reviewText }).expect(204);
  await peer.put(review(isbn13)).send({ rating: 2.25 }).expect(204);
  await author.put(entry).send({ status: "finished", completionDate: "2018-11-10" }).expect(200);
  await author.post(reads).send({ status: "finished", completionDate: "2023-12-31" }).expect(201);
  await author.post(reads).send(dnf).expect(201);
  const [unfinished, newer, older] = (await author.get(reads).expect(200)).body;
  const details = await expectSummary(peer, isbn13, 3.25, 2);
  expect(details.reviews).toEqual([{ rating: 4.25, reviewText, reviewerEmail: reader }]);
  for (const url of [detail(isbn13), `${books}?q=${isbn13}`]) {
    const { text } = await peer.get(url).expect(200);
    for (const secret of [unfinished.readId, older.readId, dnf.dnfReason, older.completionDate]) {
      expect(text).not.toContain(secret);
    }
  }
  await author.delete(`${reads}/${newer.readId}`).expect(200);
  await expectSummary(peer, isbn13, 3.25, 2);
  await author.delete(`${reads}/${older.readId}`).expect(200);
  expect((await expectSummary(peer, isbn13, 2.25, 1)).reviews).toEqual(details.reviews);
  await author.get(entry).expect(200, { isbn13, ...dnf, completionDate: null });
  await author.delete(entry).expect(204);
  await expectSummary(peer, isbn13, 3.25, 2);
});

it("preserves contributions on a shelf-blocked delete and removes them with a deleted book", async () => {
  const { agent: author } = await signIn(reader);
  const { agent: staff } = await signIn(librarian);
  const contribution = { rating: 1.25, reviewText: "A review to clean up" };
  await author.put(review(cleanupBook)).send(contribution).expect(204);
  await author.put(shelf(cleanupBook)).send({ status: "reading" }).expect(200);
  await staff.delete(detail(cleanupBook)).expect(409, { error: "This book cannot be deleted while it is on a personal shelf." });
  expect((await expectSummary(author, cleanupBook, 1.25, 1)).myContribution).toEqual(contribution);
  await author.delete(shelf(cleanupBook)).expect(204);
  await staff.delete(detail(cleanupBook)).expect(204);
  await author.put(review(cleanupBook)).send(contribution).expect(404);
  await staff.post(books).send(book(cleanupBook)).expect(201);
  expect((await expectSummary(author, cleanupBook, null, 0)).reviews).toEqual([]);
});

it("does not orphan a contribution when saving competes with catalog deletion", async () => {
  const { agent: author } = await signIn(reader);
  const { agent: staff } = await signIn(librarian);
  const [save] = await Promise.all([
    author.put(review(raceBook)).send({ rating: 3.25, reviewText: "A concurrent review" }),
    staff.delete(detail(raceBook)).expect(204),
  ]);
  expect([204, 404]).toContain(save.status);
  expect(await db!.contribution.count({ where: { isbn13: raceBook } })).toBe(0);
  await author.get(detail(raceBook)).expect(404);
});

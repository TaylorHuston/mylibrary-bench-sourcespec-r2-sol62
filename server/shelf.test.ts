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
  await db.book.createMany({ data: [privateBook, progressBook, raceBook].map((isbn13) => ({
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
  await owner.get(shelf).expect(200, [{ isbn13: privateBook, status: "dnf", title: privateBook }]);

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
  await agent.get(shelf).expect(200, [{ isbn13: progressBook, status: "reading", title: progressBook }]);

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

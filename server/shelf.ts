import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import { prisma } from "./db.js";
import { canonicalIsbn } from "./isbn.js";
import { labelIdentity } from "./labels.js";
import type { ReadIdentity } from "./session.js";
import { localCalendarDate } from "./calendar.js";

const readFields = { status: true, position: true, unit: true, completionDate: true, dnfReason: true } as const;
const entryFields = { isbn13: true, ...readFields } as const;
const storedReadFields = { ...readFields, stoppedDate: true } as const;
const currentFields = { ...storedReadFields, currentReadId: true } as const;
type ShelfKey = { accountId: number; isbn13: string };

function readId(key: ShelfKey, storedId: string | null) {
  // Unmodified pre-history shelf rows already represent one read. Give it a stable identity without a backfill.
  return storedId ?? `legacy-${createHash("sha256").update(`${key.accountId}:${key.isbn13}`).digest("hex")}`;
}

class InvalidShelfEntry extends Error {}

function readingPosition(input: Record<string, unknown>, pageCount: number) {
  const { position, unit } = input;
  if (typeof position === "number" && position >= 0) {
    if (unit === "pages" && Number.isInteger(position) && position <= pageCount) return { position, unit };
    if (unit === "percent" && position <= 100) return { position, unit };
  }
  throw new InvalidShelfEntry(unit === "pages"
    ? `Enter a whole page from 0 through ${pageCount}.`
    : "Enter a percentage from 0 through 100.");
}

function completionDate(value: unknown) {
  if (value === undefined || value === "") return localCalendarDate();
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith("0000")) {
    const date = new Date(value + "T00:00:00Z");
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value) return value;
  }
  throw new InvalidShelfEntry("Enter a valid completion date.");
}

function statusFields(input: Record<string, unknown>, pageCount: number) {
  const status = input.status;
  if (status !== "want-to-read" && status !== "reading" && status !== "finished" && status !== "dnf") {
    throw new InvalidShelfEntry("Choose a reading status.");
  }
  let stopping: { position: number; unit: string } | undefined;
  let dnfReason: string | null = null;
  if (status === "dnf") {
    stopping = readingPosition(input, pageCount);
    dnfReason = typeof input.dnfReason === "string" ? input.dnfReason.trim() : "";
    if (!dnfReason) throw new InvalidShelfEntry("Enter a reason for Did Not Finish.");
  }
  return { status, completionDate: status === "finished" ? completionDate(input.completionDate) : null,
    dnfReason, ...stopping, updatedAt: new Date() };
}

type StoredRead = Prisma.ShelfEntryGetPayload<{ select: typeof currentFields }>;

async function appendRead(tx: Prisma.TransactionClient, key: ShelfKey, current: StoredRead,
  fields: ReturnType<typeof statusFields>) {
  const { currentReadId, ...previous } = current;
  if (previous.status !== "want-to-read") {
    await tx.previousRead.create({ data: { ...key, ...previous, readId: readId(key, currentReadId) } });
  }
  return tx.shelfEntry.update({ where: { accountId_isbn13: key }, select: entryFields,
    data: { position: null, unit: null, ...fields, currentReadId: randomUUID(),
      stoppedDate: fields.status === "dnf" ? localCalendarDate(fields.updatedAt) : null },
  });
}

function pruneTags(tx: Prisma.TransactionClient, accountId: number) {
  return tx.personalTag.deleteMany({ where: { accountId, assignments: { none: {} } } });
}

export function createShelfRouter(readIdentity: ReadIdentity) {
  const router = Router();
  router.use(async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const identity = await readIdentity(req);
    if (!identity) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    res.locals.accountId = identity.id;
    next();
  });

  router.get("/", async (_req, res) => {
    const accountId: number = res.locals.accountId;
    const entries = await prisma.shelfEntry.findMany({
      where: { accountId },
      select: {
        ...entryFields, updatedAt: true,
        book: {
          select: {
            title: true, authors: true,
            contributions: { where: { accountId }, select: { quarterStars: true } },
          },
        },
      },
      orderBy: [{ book: { title: "asc" } }, { isbn13: "asc" }],
    });
    res.json(entries.map(({ book, ...entry }) => {
      const quarterStars = book.contributions[0]?.quarterStars;
      return { ...entry, title: book.title, authors: book.authors.split("\n"),
        rating: quarterStars == null ? null : quarterStars / 4 };
    }));
  });

  router.get("/tags", async (_req, res) => {
    const tags = await prisma.personalTag.findMany({
      where: { accountId: res.locals.accountId, assignments: { some: {} } },
      select: { id: true, label: true, assignments: { select: { isbn13: true } } },
      orderBy: { key: "asc" },
    });
    res.json(tags.map(({ id, label, assignments }) => ({ id, label, books: assignments.map(({ isbn13 }) => isbn13) })));
  });

  router.param("isbn13", (_req, res, next, isbn13: string) => {
    if (canonicalIsbn(isbn13) !== isbn13) {
      res.status(404).json({ error: "Book not found." });
      return;
    }
    next();
  });

  router.get("/:isbn13", async (req, res) => {
    const entry = await prisma.shelfEntry.findUnique({
      where: { accountId_isbn13: { accountId: res.locals.accountId, isbn13: req.params.isbn13 } },
      select: entryFields,
    });
    res.json(entry);
  });

  router.put("/:isbn13", async (req, res) => {
    const { isbn13 } = req.params;
    const accountId: number = res.locals.accountId;
    const book = await prisma.book.findUnique({ where: { isbn13 }, select: { pageCount: true } });
    if (!book) {
      res.status(404).json({ error: "Book not found." });
      return;
    }

    const fields = statusFields(req.body ?? {}, book.pageCount);
    const newReadId = randomUUID();
    try {
      const entry = await prisma.$transaction(async (tx) => {
        const where = { accountId_isbn13: { accountId, isbn13 } };
        const current = fields.status === "dnf" ? await tx.shelfEntry.findUnique({
          where, select: { status: true, stoppedDate: true },
        }) : null;
        const stoppedDate = fields.status !== "dnf" ? null
          : current?.status === "dnf" ? current.stoppedDate : localCalendarDate(fields.updatedAt);
        return tx.shelfEntry.upsert({
          where,
          create: { accountId, isbn13, ...fields, stoppedDate, currentReadId: newReadId },
          update: { ...fields, stoppedDate, ...(fields.status === "want-to-read" ? { currentReadId: newReadId } : {}) },
          select: entryFields,
        });
      });
      res.json(entry);
    } catch (error) {
      // The catalog may have deleted the book since the metadata read.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2003") throw error;
      res.status(404).json({ error: "Book not found." });
    }
  });

  router.patch("/:isbn13", async (req, res) => {
    const { isbn13 } = req.params;
    const book = await prisma.book.findUnique({ where: { isbn13 }, select: { pageCount: true } });
    if (!book) {
      res.status(404).json({ error: "Book not found." });
      return;
    }
    const data = readingPosition(req.body ?? {}, book.pageCount);
    const [entry] = await prisma.shelfEntry.updateManyAndReturn({
      where: { accountId: res.locals.accountId, isbn13, status: "reading" },
      data: { ...data, updatedAt: new Date() },
      select: entryFields,
    });
    if (!entry) res.status(409).json({ error: "Set this book to Reading before logging progress." });
    else res.json(entry);
  });

  router.get("/:isbn13/reads", async (req, res) => {
    const key: ShelfKey = { accountId: res.locals.accountId, isbn13: req.params.isbn13 };
    const entry = await prisma.shelfEntry.findUnique({
      where: { accountId_isbn13: key },
      select: { ...readFields, currentReadId: true, previousReads: {
        select: { ...readFields, readId: true }, orderBy: { order: "desc" },
      } },
    });
    if (!entry) {
      res.json([]);
      return;
    }
    const { currentReadId, previousReads, ...current } = entry;
    res.json([
      ...(current.status === "want-to-read" ? [] : [{ ...current, readId: readId(key, currentReadId), current: true }]),
      ...previousReads.map((read) => ({ ...read, current: false })),
    ]);
  });

  router.post("/:isbn13/reads", async (req, res) => {
    const key: ShelfKey = { accountId: res.locals.accountId, isbn13: req.params.isbn13 };
    const book = await prisma.book.findUnique({ where: { isbn13: key.isbn13 }, select: { pageCount: true } });
    if (!book) {
      res.status(404).json({ error: "Book not found." });
      return;
    }
    const fields = statusFields(req.body ?? {}, book.pageCount);
    if (fields.status === "want-to-read") throw new InvalidShelfEntry("Choose Reading, Finished, or Did Not Finish.");
    const where = { accountId_isbn13: key };
    const entry = await prisma.$transaction(async (tx) => {
      const current = await tx.shelfEntry.findUnique({ where, select: currentFields });
      if (!current || (current.status !== "finished" && !await tx.previousRead.findFirst({
        where: { ...key, status: "finished" }, select: { order: true },
      }))) return null;
      return appendRead(tx, key, current, fields);
    });
    if (!entry) res.status(409).json({ error: "Finish this book before starting a re-read." });
    else res.status(201).json(entry);
  });

  router.post("/:isbn13/reads/:readId/restart", async (req, res) => {
    const key: ShelfKey = { accountId: res.locals.accountId, isbn13: req.params.isbn13 };
    const entry = await prisma.$transaction(async (tx) => {
      const current = await tx.shelfEntry.findUnique({ where: { accountId_isbn13: key }, select: currentFields });
      if (current?.status !== "dnf" || readId(key, current.currentReadId) !== req.params.readId) return null;
      return appendRead(tx, key, current, { status: "reading", completionDate: null, dnfReason: null, updatedAt: new Date() });
    });
    if (!entry) res.status(409).json({ error: "This read is no longer your current Did Not Finish read. Refresh and try again." });
    else res.status(201).json(entry);
  });

  router.delete("/:isbn13/reads/:readId", async (req, res) => {
    const key: ShelfKey = { accountId: res.locals.accountId, isbn13: req.params.isbn13 };
    const where = { accountId_isbn13: key };
    const requestedId = req.params.readId;
    const entry = await prisma.$transaction(async (tx) => {
      const current = await tx.shelfEntry.findUnique({ where, select: currentFields });
      if (!current) return null;
      const updatedAt = new Date();
      if (current.status === "want-to-read" || readId(key, current.currentReadId) !== requestedId) {
        const { count } = await tx.previousRead.deleteMany({ where: { ...key, readId: requestedId } });
        if (!count) return null;
        return tx.shelfEntry.update({ where, data: { updatedAt }, select: entryFields });
      }
      const latest = await tx.previousRead.findFirst({
        where: key, orderBy: { order: "desc" }, select: { ...storedReadFields, readId: true, order: true },
      });
      if (latest) {
        const { readId: currentReadId, order, ...fields } = latest;
        await tx.previousRead.delete({ where: { order } });
        return tx.shelfEntry.update({ where, data: { ...fields, currentReadId, updatedAt }, select: entryFields });
      }
      return tx.shelfEntry.update({ where, select: entryFields, data: {
        status: "want-to-read", currentReadId: randomUUID(), position: null, unit: null,
        completionDate: null, dnfReason: null, stoppedDate: null, updatedAt,
      } });
    });
    if (!entry) res.status(404).json({ error: "Read session not found." });
    else res.json(entry);
  });

  router.get("/:isbn13/tags", async (req, res) => {
    const tags = await prisma.personalTag.findMany({
      where: { accountId: res.locals.accountId, assignments: { some: { isbn13: req.params.isbn13 } } },
      select: { id: true, label: true },
      orderBy: { key: "asc" },
    });
    res.json(tags);
  });

  router.post("/:isbn13/tags", async (req, res) => {
    const name = labelIdentity(req.body?.label);
    if (!name) throw new InvalidShelfEntry("Enter a tag name.");
    const accountId: number = res.locals.accountId;
    const { isbn13 } = req.params;
    const saved = await prisma.$transaction(async (tx) => {
      const entryKey = { accountId, isbn13 };
      if (!await tx.shelfEntry.findUnique({ where: { accountId_isbn13: entryKey }, select: { isbn13: true } })) return false;
      const tag = await tx.personalTag.upsert({
        where: { accountId_key: { accountId, key: name.key } },
        create: { accountId, ...name }, update: {}, select: { id: true },
      });
      const assignment = { ...entryKey, tagId: tag.id };
      if (!await tx.shelfTag.findUnique({ where: { accountId_isbn13_tagId: assignment } })) {
        await tx.shelfTag.create({ data: assignment });
        await tx.shelfEntry.update({ where: { accountId_isbn13: entryKey }, data: { updatedAt: new Date() } });
      }
      return true;
    });
    if (!saved) res.status(409).json({ error: "Add this book to your shelf before tagging it." });
    else res.sendStatus(204);
  });

  router.delete("/:isbn13/tags/:tagId", async (req, res) => {
    const accountId: number = res.locals.accountId;
    const { isbn13, tagId } = req.params;
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.shelfTag.deleteMany({ where: { accountId, isbn13, tagId } });
      if (count) {
        await tx.shelfEntry.update({ where: { accountId_isbn13: { accountId, isbn13 } }, data: { updatedAt: new Date() } });
        await pruneTags(tx, accountId);
      }
    });
    res.sendStatus(204);
  });

  router.delete("/:isbn13", async (req, res) => {
    const accountId: number = res.locals.accountId;
    await prisma.$transaction(async (tx) => {
      await tx.shelfEntry.deleteMany({ where: { accountId, isbn13: req.params.isbn13 } });
      await pruneTags(tx, accountId);
    });
    res.sendStatus(204);
  });

  router.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (error instanceof InvalidShelfEntry) res.status(400).json({ error: error.message });
    else next(error);
  });

  return router;
}

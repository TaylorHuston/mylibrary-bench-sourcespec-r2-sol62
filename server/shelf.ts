import { Prisma } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import { prisma } from "./db.js";
import { canonicalIsbn } from "./isbn.js";
import { labelIdentity } from "./labels.js";
import type { ReadIdentity } from "./session.js";

const entryFields = { isbn13: true, status: true, position: true, unit: true, completionDate: true, dnfReason: true } as const;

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
  if (value === undefined || value === "") {
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part, index) =>
      String(part).padStart(index === 0 ? 4 : 2, "0")).join("-");
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith("0000")) {
    const date = new Date(value + "T00:00:00Z");
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value) return value;
  }
  throw new InvalidShelfEntry("Enter a valid completion date.");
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

    const input = req.body ?? {};
    const status = input.status;
    if (status !== "want-to-read" && status !== "reading" && status !== "finished" && status !== "dnf") {
      throw new InvalidShelfEntry("Choose a reading status.");
    }

    const fields = { status, completionDate: status === "finished" ? completionDate(input.completionDate) : null,
      dnfReason: null as string | null, updatedAt: new Date() };
    let position: { position: number; unit: string } | undefined;
    if (status === "dnf") {
      position = readingPosition(input, book.pageCount);
      fields.dnfReason = typeof input.dnfReason === "string" ? input.dnfReason.trim() : "";
      if (!fields.dnfReason) throw new InvalidShelfEntry("Enter a reason for Did Not Finish.");
    }

    try {
      const entry = await prisma.shelfEntry.upsert({
        where: { accountId_isbn13: { accountId, isbn13 } },
        create: { accountId, isbn13, ...fields, ...position },
        update: { ...fields, ...position },
        select: entryFields,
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

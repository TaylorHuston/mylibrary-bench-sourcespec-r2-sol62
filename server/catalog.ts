import { Prisma, type Book } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import { prisma } from "./db.js";
import { canonicalIsbn } from "./isbn.js";
import { labelIdentity } from "./labels.js";
import { flagTarget, ratingInputs, ratingSummary } from "./reviews.js";
import type { ReadIdentity } from "./session.js";

const pageSize = 5;
const lookupTimeoutMs = 1500;
const sortOptions: Record<string, Prisma.BookOrderByWithRelationInput> = {
  "title-asc": { title: "asc" },
  "title-desc": { title: "desc" },
  "year-asc": { publishYear: "asc" },
  "year-desc": { publishYear: "desc" },
};

class InvalidMetadata extends Error {}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function positiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}

function metadata(input: unknown): Omit<Book, "isbn13"> {
  const fields = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const title = text(fields.title);
  const authors = Array.isArray(fields.authors) ? fields.authors.map(text).filter(Boolean) : [];
  const { pageCount, publishYear } = fields;
  const coverUrl = text(fields.coverUrl);
  if (!title) throw new InvalidMetadata("Enter a title.");
  if (!authors.length) throw new InvalidMetadata("Enter at least one author.");
  if (!positiveInteger(pageCount)) throw new InvalidMetadata("Enter a positive whole number for page count.");
  if (!positiveInteger(publishYear)) throw new InvalidMetadata("Enter a positive whole number for publication year.");
  if (coverUrl && !/^https?:$/.test(URL.parse(coverUrl)?.protocol ?? "")) {
    throw new InvalidMetadata("Enter an HTTP or HTTPS cover URL.");
  }
  return { title, authors: authors.join("\n"), pageCount, publishYear, description: text(fields.description) || null,
    coverUrl: coverUrl || null };
}

function bookView(book: Book) {
  return { ...book, authors: book.authors.split("\n") };
}

async function lookupBook(isbn13: string) {
  const base = process.env.ISBN_API_BASE_URL;
  const unavailable = { kind: "manual", isbn13, message: "The ISBN service is unavailable. Enter the book details manually." };
  if (!base) return unavailable;
  const signal = AbortSignal.timeout(lookupTimeoutMs);
  try {
    const response = await fetch(`${base.replace(/\/+$/, "")}/isbn/${isbn13}.json`, { signal });
    if (response.status === 404) {
      return { kind: "manual", isbn13, message: "The ISBN service found no match. Enter the book details manually." };
    }
    if (!response.ok) return unavailable;
    const result: unknown = await response.json();
    if (!result || typeof result !== "object" || !("isbn13" in result) || result.isbn13 !== isbn13) return unavailable;
    return { kind: "found", book: bookView({ isbn13, ...metadata(result) }) };
  } catch {
    return signal.aborted
      ? { kind: "manual", isbn13, message: "The ISBN service took too long. Enter the book details manually." }
      : unavailable;
  }
}

export function createCatalogRouter(readIdentity: ReadIdentity) {
  const router = Router();
  router.use(async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const identity = await readIdentity(req);
    if (!identity) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    if ((req.method === "PATCH" || req.method === "DELETE") && identity.role !== "librarian") {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    res.locals.accountId = identity.id;
    res.locals.role = identity.role;
    next();
  });

  router.get("/", async (req, res) => {
    const q = text(req.query.q);
    const sort = text(req.query.sort);
    const order = sortOptions[Object.hasOwn(sortOptions, sort) ? sort : "title-asc"];
    const isbn = canonicalIsbn(q) ?? q.replace(/[\s-]/g, "");
    const where: Prisma.BookWhereInput = q
      ? { OR: [{ title: { contains: q } }, { authors: { contains: q } },
          ...(/^\d+$/.test(isbn) ? [{ isbn13: { contains: isbn } }] : [])] }
      : {};
    const rawExclusions = Array.isArray(req.query.exclude) ? req.query.exclude : [req.query.exclude];
    const exclusions = rawExclusions.flatMap((value) => labelIdentity(value)?.key ?? []);
    if (exclusions.length) where.warnings = { none: { key: { in: exclusions } } };

    const requested = Number(text(req.query.page));
    const count = await prisma.book.count({ where });
    const pageCount = Math.max(1, Math.ceil(count / pageSize));
    const page = Number.isSafeInteger(requested) ? Math.max(1, Math.min(requested, pageCount)) : 1;
    const books = await prisma.book.findMany({
      where, orderBy: [order, { isbn13: "asc" }], skip: (page - 1) * pageSize, take: pageSize,
      include: ratingInputs,
    });
    res.json({
      books: books.map(({ contributions, shelf, ...book }) => ({
        ...bookView(book), ratingSummary: ratingSummary(contributions, shelf),
      })),
      page, pageCount,
      warningOptions: await prisma.contentWarning.findMany({
        distinct: ["key"], orderBy: [{ key: "asc" }, { isbn13: "asc" }], select: { key: true, label: true },
      }),
    });
  });

  router.post("/lookup", async (req, res) => {
    const isbn13 = canonicalIsbn(req.body?.isbn);
    if (!isbn13) {
      res.status(400).json({ error: "Enter a valid ISBN-10 or ISBN-13." });
      return;
    }
    const existing = await prisma.book.findUnique({ where: { isbn13 } });
    res.json(existing ? { kind: "existing", book: bookView(existing) } : await lookupBook(isbn13));
  });

  router.post("/", async (req, res) => {
    const isbn13 = canonicalIsbn(req.body?.isbn13);
    if (!isbn13) {
      res.status(400).json({ error: "Enter a valid ISBN-10 or ISBN-13." });
      return;
    }
    try {
      const book = await prisma.book.create({ data: { isbn13, ...metadata(req.body) } });
      res.status(201).json(bookView(book));
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      res.status(409).json({ isbn13, error: "This book is already in the catalog." });
    }
  });

  function recordKey(req: Request<{ isbn13: string }>) {
    const { isbn13 } = req.params;
    return canonicalIsbn(isbn13) === isbn13 ? isbn13 : "";
  }

  router.get("/:isbn13", async (req, res) => {
    const found = await prisma.book.findUnique({
      where: { isbn13: recordKey(req) },
      include: {
        shelf: ratingInputs.shelf,
        warnings: { orderBy: { key: "asc" }, select: { key: true, label: true } },
        contributions: {
          orderBy: { accountId: "asc" },
          select: { ...ratingInputs.contributions.select, reviewText: true, reviewKey: true, account: { select: { email: true } } },
        },
      },
    });
    if (!found) {
      res.status(404).json({ error: "Book not found." });
      return;
    }
    const { contributions, shelf, warnings, ...book } = found;
    const viewerId: number = res.locals.accountId;
    const own = contributions.find(({ accountId }) => accountId === viewerId);
    const visible = contributions.filter(({ reviewText, hideReason }) => reviewText && hideReason === null);
    const stars = (quarterStars: number | null) => quarterStars === null ? null : quarterStars / 4;
    res.json({
      ...bookView(book),
      warnings,
      ratingSummary: ratingSummary(contributions, shelf),
      myContribution: own ? { rating: stars(own.quarterStars), reviewText: own.reviewText } : null,
      myReviewHideReason: own?.hideReason ?? null,
      reviews: visible.map(({ quarterStars, reviewText, account }) =>
        ({ rating: stars(quarterStars), reviewText, reviewerEmail: account.email })),
      reviewFlagTargets: Object.fromEntries(visible.filter(({ accountId }) => accountId !== viewerId)
        .map(({ accountId, reviewKey, account }) => [account.email, flagTarget(accountId, reviewKey)])),
    });
  });

  router.post("/:isbn13/warnings", async (req, res) => {
    if (res.locals.role !== "librarian") {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    const name = labelIdentity(req.body?.label);
    if (!name) throw new InvalidMetadata("Enter a content warning.");
    const isbn13 = recordKey(req);
    try {
      await prisma.contentWarning.upsert({
        where: { isbn13_key: { isbn13, key: name.key } }, create: { isbn13, ...name }, update: {},
      });
      res.sendStatus(204);
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2003") throw error;
      res.status(404).json({ error: "Book not found." });
    }
  });

  router.delete("/:isbn13/warnings", async (req, res) => {
    const name = labelIdentity(req.body?.label);
    if (!name) throw new InvalidMetadata("Enter a content warning.");
    await prisma.contentWarning.deleteMany({ where: { isbn13: recordKey(req), key: name.key } });
    res.sendStatus(204);
  });

  router.patch("/:isbn13", async (req, res) => {
    const { count } = await prisma.book.updateMany({ where: { isbn13: recordKey(req) }, data: metadata(req.body) });
    if (!count) res.status(404).json({ error: "Book not found." });
    else res.sendStatus(204);
  });

  router.delete("/:isbn13", async (req, res) => {
    try {
      const { count } = await prisma.book.deleteMany({ where: { isbn13: recordKey(req) } });
      if (!count) res.status(404).json({ error: "Book not found." });
      else res.sendStatus(204);
    } catch (error) {
      // The shelf's restrictive foreign key decides at the point of deletion.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2003") throw error;
      res.status(409).json({ error: "This book cannot be deleted while it is on a personal shelf." });
    }
  });

  router.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (error instanceof InvalidMetadata) res.status(400).json({ error: error.message });
    else next(error);
  });

  return router;
}

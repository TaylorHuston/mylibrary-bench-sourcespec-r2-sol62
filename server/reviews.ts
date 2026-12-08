import { Prisma } from "@prisma/client";
import { Router } from "express";
import { prisma } from "./db.js";
import { canonicalIsbn } from "./isbn.js";
import type { ReadIdentity } from "./session.js";

export const ratingInputs = {
  shelf: {
    where: { status: "dnf", previousReads: { none: { status: "finished" } } },
    select: { accountId: true },
  },
  contributions: { select: { accountId: true, quarterStars: true } },
} satisfies Prisma.BookInclude;

export function ratingSummary(
  contributions: { accountId: number; quarterStars: number | null }[],
  shelf: { accountId: number }[],
) {
  const excluded = new Set(shelf.map(({ accountId }) => accountId));
  let count = 0;
  let total = 0;
  for (const { accountId, quarterStars } of contributions) {
    if (quarterStars === null || excluded.has(accountId)) continue;
    count++;
    total += quarterStars;
  }
  return { count, average: count ? total / (4 * count) : null };
}

export function createReviewRouter(readIdentity: ReadIdentity) {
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

  router.param("isbn13", (_req, res, next, isbn13: string) => {
    if (canonicalIsbn(isbn13) !== isbn13) {
      res.status(404).json({ error: "Book not found." });
      return;
    }
    next();
  });

  router.put("/:isbn13", async (req, res) => {
    const { isbn13 } = req.params;
    const accountId: number = res.locals.accountId;
    const { rating, reviewText } = req.body ?? {};
    const quarterStars = rating == null ? null : typeof rating === "number" ? rating * 4 : NaN;
    if (quarterStars !== null && (!Number.isInteger(quarterStars) || quarterStars < 1 || quarterStars > 20)) {
      res.status(400).json({ error: "Enter a rating from 0.25 to 5.00 in steps of 0.25." });
      return;
    }
    if (reviewText != null && typeof reviewText !== "string") {
      res.status(400).json({ error: "Enter review text or leave it blank." });
      return;
    }
    const text = reviewText?.trim() || null;
    if (quarterStars === null && text === null) {
      res.status(400).json({ error: "Enter a rating or write a review." });
      return;
    }
    const fields = { quarterStars, reviewText: text };
    try {
      await prisma.contribution.upsert({
        where: { accountId_isbn13: { accountId, isbn13 } },
        create: { accountId, isbn13, ...fields },
        update: fields,
      });
      res.sendStatus(204);
    } catch (error) {
      // A missing or concurrently deleted catalog book cannot acquire a contribution.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2003") throw error;
      res.status(404).json({ error: "Book not found." });
    }
  });

  router.delete("/:isbn13", async (req, res) => {
    await prisma.contribution.deleteMany({
      where: { accountId: res.locals.accountId, isbn13: req.params.isbn13 },
    });
    res.sendStatus(204);
  });

  return router;
}

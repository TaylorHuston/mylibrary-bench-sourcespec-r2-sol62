import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { Router } from "express";
import { prisma } from "./db.js";
import { canonicalIsbn } from "./isbn.js";
import type { ReadIdentity } from "./session.js";

export const ratingInputs = {
  shelf: {
    where: {
      previousReads: { none: { status: "finished" } },
      OR: [
        { status: "dnf" },
        { status: "reading", previousReads: { some: { status: "dnf" } } },
      ],
    },
    select: { accountId: true },
  },
  contributions: { select: { accountId: true, quarterStars: true, hideReason: true } },
} satisfies Prisma.BookInclude;

export function ratingSummary(
  contributions: { accountId: number; quarterStars: number | null; hideReason: string | null }[],
  shelf: { accountId: number }[],
) {
  const excluded = new Set(shelf.map(({ accountId }) => accountId));
  let count = 0;
  let total = 0;
  for (const { accountId, quarterStars, hideReason } of contributions) {
    if (hideReason !== null || quarterStars === null || excluded.has(accountId)) continue;
    count++;
    total += quarterStars;
  }
  return { count, average: count ? total / (4 * count) : null };
}

// Pre-Story 08 reviews have no version yet. Keep their identity across ordinary edits.
export function flagTarget(accountId: number, reviewKey: string | null) {
  return `${accountId}:${reviewKey ?? "legacy"}`;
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
    const key = { accountId, isbn13 };
    const where = { accountId_isbn13: key };
    try {
      const saved = await prisma.$transaction(async (tx) => {
        const current = await tx.contribution.findUnique({ where });
        if (current?.hideReason != null) return false;
        if (!text && current?.reviewText) {
          await tx.reviewFlag.deleteMany({ where: { authorId: accountId, isbn13 } });
        }
        const reviewKey = text ? (current?.reviewText ? current.reviewKey : randomUUID()) : null;
        const fields = { quarterStars, reviewText: text, reviewKey };
        await tx.contribution.upsert({ where, create: { ...key, ...fields }, update: fields });
        return true;
      });
      if (saved) res.sendStatus(204);
      else res.status(409).json({ error: "A review hidden by moderation cannot be changed." });
    } catch (error) {
      // A missing or concurrently deleted catalog book cannot acquire a contribution.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2003") throw error;
      res.status(404).json({ error: "Book not found." });
    }
  });

  router.delete("/:isbn13", async (req, res) => {
    const key = { accountId: res.locals.accountId as number, isbn13: req.params.isbn13 };
    const { count } = await prisma.contribution.deleteMany({ where: { ...key, hideReason: null } });
    if (!count && await prisma.contribution.findUnique({ where: { accountId_isbn13: key, hideReason: { not: null } } })) {
      res.status(409).json({ error: "A review hidden by moderation cannot be changed." });
      return;
    }
    res.sendStatus(204);
  });

  router.post("/:isbn13/flags", async (req, res) => {
    const { isbn13 } = req.params;
    const reporterId: number = res.locals.accountId;
    const { target, reason } = req.body ?? {};
    if (typeof reason !== "string" || !reason.trim()) {
      res.status(400).json({ error: "Enter a reason for flagging this review." });
      return;
    }
    const match = typeof target === "string" && /^(\d+):(?:legacy|[a-f0-9-]{36})$/.exec(target);
    const authorId = match ? Number(match[1]) : 0;
    if (!Number.isSafeInteger(authorId) || authorId <= 0) {
      res.status(404).json({ error: "This review is no longer available to flag." });
      return;
    }
    if (authorId === reporterId) {
      res.status(400).json({ error: "You cannot flag your own review." });
      return;
    }
    try {
      const flagged = await prisma.$transaction(async (tx) => {
        const review = await tx.contribution.findUnique({ where: { accountId_isbn13: { accountId: authorId, isbn13 } } });
        if (!review?.reviewText || review.hideReason !== null || flagTarget(authorId, review.reviewKey) !== target) return false;
        await tx.reviewFlag.create({ data: { isbn13, authorId, reporterId, reason: reason.trim() } });
        return true;
      });
      if (flagged) res.sendStatus(204);
      else res.status(404).json({ error: "This review is no longer available to flag." });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      res.status(409).json({ error: "You already have an open flag on this review." });
    }
  });

  return router;
}

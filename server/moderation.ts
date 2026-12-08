import { Router } from "express";
import { prisma } from "./db.js";
import type { ReadIdentity } from "./session.js";

export function createModerationRouter(readIdentity: ReadIdentity) {
  const router = Router();
  router.use(async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const identity = await readIdentity(req);
    if (!identity) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    if (identity.role !== "librarian") {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    next();
  });

  router.get("/", async (_req, res) => {
    const flags = await prisma.reviewFlag.findMany({
      orderBy: [{ isbn13: "asc" }, { authorId: "asc" }, { id: "asc" }],
      select: {
        id: true,
        reason: true,
        review: {
          select: {
            reviewText: true,
            book: { select: { isbn13: true, title: true } },
            account: { select: { email: true } },
          },
        },
      },
    });
    res.json(flags.map(({ id, reason, review }) => ({
      id, reason, reviewText: review.reviewText, reviewerEmail: review.account.email, book: review.book,
    })));
  });

  router.post("/:flagId/dismiss", async (req, res) => {
    const { count } = await prisma.reviewFlag.deleteMany({ where: { id: req.params.flagId } });
    if (count) res.sendStatus(204);
    else res.status(404).json({ error: "This flag is no longer open." });
  });

  router.post("/:flagId/hide", async (req, res) => {
    const { reason } = req.body ?? {};
    if (typeof reason !== "string" || !reason.trim()) {
      res.status(400).json({ error: "Enter a reason for hiding this review." });
      return;
    }
    const hidden = await prisma.$transaction(async (tx) => {
      const flag = await tx.reviewFlag.findUnique({ where: { id: req.params.flagId } });
      if (!flag) return false;
      const { authorId, isbn13 } = flag;
      const { count } = await tx.contribution.updateMany({
        where: { accountId: authorId, isbn13, hideReason: null, reviewText: { not: null } },
        data: { hideReason: reason.trim() },
      });
      if (!count) return false;
      await tx.reviewFlag.deleteMany({ where: { authorId, isbn13 } });
      return true;
    });
    if (hidden) res.sendStatus(204);
    else res.status(404).json({ error: "This flag is no longer open." });
  });

  return router;
}

import { Router } from "express";
import { prisma } from "./db.js";
import type { ReadIdentity } from "./session.js";

function calendarYear(value: unknown) {
  if (typeof value !== "string" || !/^\d{1,4}$/.test(value)) return null;
  const year = Number(value);
  return year > 0 ? year : null;
}

async function goalProgress(accountId: number, year: number) {
  const finishedInYear = {
    accountId, status: "finished", completionDate: { startsWith: `${String(year).padStart(4, "0")}-` },
  };
  const [goal, current, previous] = await prisma.$transaction([
    prisma.readingGoal.findUnique({ where: { accountId_year: { accountId, year } }, select: { target: true } }),
    prisma.shelfEntry.count({ where: finishedInYear }),
    prisma.previousRead.count({ where: finishedInYear }),
  ]);
  return { year, target: goal ? Number(goal.target) : null, finished: current + previous };
}

export function createReadingGoalRouter(readIdentity: ReadIdentity) {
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

  router.get("/", async (req, res) => {
    const year = req.query.year === undefined ? new Date().getFullYear() : calendarYear(req.query.year);
    if (year === null) {
      res.status(400).json({ error: "Enter a calendar year from 1 through 9999." });
      return;
    }
    res.json(await goalProgress(res.locals.accountId, year));
  });

  router.put("/", async (req, res) => {
    const accountId: number = res.locals.accountId;
    const year = calendarYear(req.query.year);
    if (year === null) {
      res.status(400).json({ error: "Enter a calendar year from 1 through 9999." });
      return;
    }
    const target = req.body?.target;
    if (typeof target !== "number" || !Number.isSafeInteger(target) || target < 1) {
      res.status(400).json({ error: "Enter a positive whole number of books." });
      return;
    }
    await prisma.readingGoal.upsert({
      where: { accountId_year: { accountId, year } },
      create: { accountId, year, target: BigInt(target) },
      update: { target: BigInt(target) },
    });
    res.json(await goalProgress(accountId, year));
  });

  return router;
}

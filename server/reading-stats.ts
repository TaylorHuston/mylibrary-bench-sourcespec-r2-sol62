import { Prisma } from "@prisma/client";
import { Router } from "express";
import { calendarYear, yearPrefix } from "./calendar.js";
import { prisma } from "./db.js";
import type { ReadIdentity } from "./session.js";

async function yearlyStats(accountId: number, year: number) {
  const prefix = yearPrefix(year);
  const qualifyingRead = {
    OR: [
      { status: "finished", completionDate: { startsWith: prefix } },
      { status: "dnf", OR: [{ stoppedDate: { startsWith: prefix } }, { stoppedDate: null }] },
    ],
  };
  const fields = { status: true, position: true, unit: true, completionDate: true, stoppedDate: true } as const;
  const [entries] = await prisma.$transaction([prisma.shelfEntry.findMany({
    where: { accountId, OR: [qualifyingRead, { previousReads: { some: qualifyingRead } }] },
    select: {
      ...fields,
      previousReads: { where: qualifyingRead, select: fields },
      book: {
        select: { pageCount: true, contributions: { where: { accountId }, select: { quarterStars: true } } },
      },
    },
  })]);

  let finished = 0, finishedPages = 0, ratingQuarters = 0, ratedBooks = 0;
  let dnf = 0, dnfPages = 0, hasUndatedDnf = false;
  for (const { book, previousReads, ...current } of entries) {
    let bookFinished = false;
    for (const read of [current, ...previousReads]) {
      if (read.status === "finished" && read.completionDate?.startsWith(prefix)) {
        finished++;
        finishedPages += book.pageCount;
        bookFinished = true;
      } else if (read.status === "dnf") {
        if (read.stoppedDate === null) hasUndatedDnf = true;
        else if (read.stoppedDate.startsWith(prefix)) {
          dnf++;
          if (read.position !== null) {
            // Round each percent-based stopping point, not the sum of fractional pages.
            dnfPages += read.unit === "percent"
              ? new Prisma.Decimal(read.position).times(book.pageCount).div(100).round().toNumber()
              : read.position;
          }
        }
      }
    }
    const rating = book.contributions[0]?.quarterStars;
    if (bookFinished && rating != null) {
      ratingQuarters += rating;
      ratedBooks++;
    }
  }

  return {
    year, finished, finishedPages, dnf, dnfPages, hasUndatedDnf,
    averageRating: ratedBooks ? Math.round(ratingQuarters * 25 / ratedBooks) / 100 : null,
  };
}

export function createReadingStatsRouter(readIdentity: ReadIdentity) {
  const router = Router();
  router.get("/", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const identity = await readIdentity(req);
    if (!identity) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const year = req.query.year === undefined ? new Date().getFullYear() : calendarYear(req.query.year);
    if (year === null) {
      res.status(400).json({ error: "Enter a calendar year from 1 through 9999." });
      return;
    }
    res.json(await yearlyStats(identity.id, year));
  });
  return router;
}

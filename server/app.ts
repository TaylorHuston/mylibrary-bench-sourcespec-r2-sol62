import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type Express } from "express";
import { prisma } from "./db.js";
import { createSessionRouter } from "./session.js";
import { createCatalogRouter } from "./catalog.js";
import { createShelfRouter } from "./shelf.js";
import { createReviewRouter } from "./reviews.js";
import { createModerationRouter } from "./moderation.js";
import { createReadingGoalRouter } from "./reading-goal.js";
import { createReadingStatsRouter } from "./reading-stats.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(currentDir, "..", "client");

export function createApp(): Express {
  const app = express();
  app.use(express.json());

  app.get("/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.status(200).json({ status: "ok", db: "ok" });
    } catch {
      res.status(503).json({ status: "error", db: "unavailable" });
    }
  });

  const session = createSessionRouter();
  app.use("/api/session", session.router);
  app.use("/api/books", createCatalogRouter(session.readIdentity));
  app.use("/api/shelf", createShelfRouter(session.readIdentity));
  app.use("/api/reviews", createReviewRouter(session.readIdentity));
  app.use("/api/moderation", createModerationRouter(session.readIdentity));
  app.use("/api/reading-goal", createReadingGoalRouter(session.readIdentity));
  app.use("/api/reading-stats", createReadingStatsRouter(session.readIdentity));
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found." });
  });

  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(clientDistDir, "index.html"));
    });
  }

  return app;
}

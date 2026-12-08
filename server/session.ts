import { randomBytes } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { prisma } from "./db.js";
import { matchesPassword } from "./passwords.js";

const cookieName = "mylibrary_session";
const lifetime = 8 * 60 * 60 * 1000;
const identityFields = { email: true, role: true } as const;
type Session = { accountId: number; expiresAt: number };

function sessionToken(req: Request): string | undefined {
  return req.headers.cookie?.match(/(?:^|;\s*)mylibrary_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

function cookieOptions(req: Request) {
  return { httpOnly: true, sameSite: "lax" as const, secure: req.secure, path: "/" };
}

export function createSessionRouter() {
  const router = Router();
  const sessions = new Map<string, Session>();

  function revoke(req: Request) {
    const token = sessionToken(req);
    if (token) sessions.delete(token);
  }

  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.post("/", async (req, res: Response) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== "string" || !email.trim() || typeof password !== "string" || !password.trim()) {
      res.status(400).json({ error: "Enter your email and password." });
      return;
    }

    const account = await prisma.account.findUnique({ where: { email: email.trim().toLowerCase() } });
    const valid = await matchesPassword(password, account?.passwordHash);
    if (!account || !valid) {
      res.status(401).json({ error: "Email or password is incorrect." });
      return;
    }

    revoke(req);
    const now = Date.now();
    for (const [token, session] of sessions) {
      if (session.expiresAt <= now) sessions.delete(token);
    }
    const token = randomBytes(32).toString("hex");
    sessions.set(token, { accountId: account.id, expiresAt: now + lifetime });
    res.cookie(cookieName, token, { ...cookieOptions(req), maxAge: lifetime });
    res.json({ email: account.email, role: account.role });
  });

  async function readIdentity(req: Request) {
    const token = sessionToken(req);
    const session = token ? sessions.get(token) : undefined;
    if (!session || session.expiresAt <= Date.now()) {
      revoke(req);
      return null;
    }

    const identity = await prisma.account.findUnique({
      where: { id: session.accountId },
      select: { id: true, ...identityFields },
    });
    if (!identity) revoke(req);
    return identity;
  }

  router.get("/", async (req, res) => {
    const identity = await readIdentity(req);
    if (!identity) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    res.json({ email: identity.email, role: identity.role });
  });

  router.delete("/", (req, res) => {
    revoke(req);
    res.clearCookie(cookieName, cookieOptions(req));
    res.status(204).end();
  });

  return { router, readIdentity };
}

export type ReadIdentity = ReturnType<typeof createSessionRouter>["readIdentity"];

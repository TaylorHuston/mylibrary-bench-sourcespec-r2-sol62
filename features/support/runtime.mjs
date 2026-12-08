import { After, AfterAll, Before, BeforeAll, setDefaultTimeout } from "@cucumber/cucumber";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

setDefaultTimeout(15_000);

let databaseDir, server, prisma, browser, baseURL;
const originalDatabaseUrl = process.env.DATABASE_URL;
const scenarios = [];

BeforeAll({ timeout: 60_000 }, async function () {
  databaseDir = await mkdtemp(join(tmpdir(), "mylibrary-bdd-"));
  process.env.DATABASE_URL = `file:${join(databaseDir, "app.sqlite")}`;
  execFileSync("npm", ["run", "db:reset"], { stdio: "inherit" });

  ({ prisma } = await import("../../dist/server/db.js"));
  const { createApp } = await import("../../dist/server/app.js");
  server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  baseURL = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});

Before(async function () {
  this.context = await browser.newContext({ baseURL });
  this.page = await this.context.newPage();
  this.page.setDefaultTimeout(5_000);
  this.requests = new Map();
  this.page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== baseURL || (!url.pathname.startsWith("/api/") && url.pathname !== "/health")) return;
    const method = request.method();
    this.requests.set(`${method} ${url.pathname}`, { method, path: url.pathname });
  });
});

After(async function ({ pickle }) {
  this.releaseSignIn?.();
  await this.context?.close();
  if (this.requests?.size) {
    scenarios.push({ feature: pickle.uri, scenario: pickle.name, requests: [...this.requests.values()] });
  }
});

AfterAll(async function () {
  try {
    await browser?.close();
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await prisma?.$disconnect();
    await mkdir(".sourcespec/cache", { recursive: true });
    await writeFile(".sourcespec/cache/runtime-edges.json", JSON.stringify({ version: 1, scenarios }, null, 2));
  } finally {
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
    if (databaseDir) await rm(databaseDir, { recursive: true, force: true });
  }
});

import { After, AfterAll, Before, BeforeAll, setDefaultTimeout } from "@cucumber/cucumber";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

setDefaultTimeout(15_000);

let databaseDir, server, prisma, browser, baseURL, isbnService;
const originalDatabaseUrl = process.env.DATABASE_URL;
const originalIsbnBaseUrl = process.env.ISBN_API_BASE_URL;
const isbnProvider = { requests: [], responses: new Map() };
const scenarios = [];

BeforeAll({ timeout: 60_000 }, async function () {
  databaseDir = await mkdtemp(join(tmpdir(), "mylibrary-bdd-"));
  process.env.DATABASE_URL = `file:${join(databaseDir, "app.sqlite")}`;
  execFileSync("npm", ["run", "db:reset"], { stdio: "inherit" });

  isbnService = createServer((req, res) => {
    if (req.method === "GET" && req.url === "/cover.svg") {
      res.writeHead(200, { "Content-Type": "image/svg+xml" });
      res.end('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><rect width="40" height="60" fill="navy"/></svg>');
      return;
    }
    isbnProvider.requests.push(`${req.method} ${req.url}`);
    const response = isbnProvider.responses.get(req.url);
    if (response?.status === "stall") return;
    res.writeHead(response?.status ?? 404, { "Content-Type": "application/json" });
    res.end(JSON.stringify(response?.body ?? {}));
  }).listen(0, "127.0.0.1");
  await once(isbnService, "listening");
  process.env.ISBN_API_BASE_URL = `http://127.0.0.1:${isbnService.address().port}`;

  ({ prisma } = await import("../../dist/server/db.js"));
  const { createApp } = await import("../../dist/server/app.js");
  server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  baseURL = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});

Before(async function () {
  isbnProvider.requests.length = 0;
  isbnProvider.responses.clear();
  this.isbnProvider = isbnProvider;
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
    if (isbnService) {
      isbnService.closeAllConnections();
      await new Promise((resolve, reject) => isbnService.close((error) => error ? reject(error) : resolve()));
    }
    await prisma?.$disconnect();
    await mkdir(".sourcespec/cache", { recursive: true });
    await writeFile(".sourcespec/cache/runtime-edges.json", JSON.stringify({ version: 1, scenarios }, null, 2));
  } finally {
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
    if (originalIsbnBaseUrl === undefined) delete process.env.ISBN_API_BASE_URL;
    else process.env.ISBN_API_BASE_URL = originalIsbnBaseUrl;
    if (databaseDir) await rm(databaseDir, { recursive: true, force: true });
  }
});

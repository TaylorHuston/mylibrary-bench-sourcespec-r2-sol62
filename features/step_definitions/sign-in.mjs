import { Given, Then, When } from "@cucumber/cucumber";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ProtectedPage } from "../../src/App.tsx";

const routes = { Catalog: "/catalog", "My Library": "/my-library" };
const heading = (page, name) => page.getByRole("heading", { name, exact: true });
const signInButton = (page) => page.getByRole("button", { name: "Sign in", exact: true });

async function seePage(page, name, path) {
  await page.getByRole("main").getByRole("heading", { name, exact: true }).waitFor();
  if (path) assert.equal(new URL(page.url()).pathname, path);
}

async function signIn(page, email, password) {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await signInButton(page).click();
}

When("I reopen {}", async function (name) {
  assert.ok(routes[name], `Unknown page fixture: ${name}`);
  await this.page.goto(routes[name]);
});

When("I open {} while signed out", async function (name) {
  assert.ok(routes[name], `Unknown page fixture: ${name}`);
  await this.page.goto(routes[name]);
});

Given("I am on Sign in", async function () {
  await this.page.goto("/login");
  await seePage(this.page, "Sign in", "/login");
});

Given("I am signed in as {string}", async function (email) {
  await this.page.goto("/login");
  await signIn(this.page, email, "password123");
  await seePage(this.page, "Catalog", "/catalog");
});

for (const pattern of ["I sign in with {string} and {string}", "I try to sign in with {string} and {string}"]) {
  When(pattern, async function (email, password) {
    await signIn(this.page, email, password);
  });
}

Then("I land on Catalog", async function () {
  await seePage(this.page, "Catalog", "/catalog");
});

Then("the shell identifies me as {string} with role {string}", async function (email, role) {
  await this.page.getByText(`${email} (${role})`, { exact: true }).waitFor();
  const nav = this.page.getByRole("navigation", { name: "Primary" });
  for (const [name, path] of Object.entries(routes)) {
    assert.equal(await nav.getByRole("link", { name, exact: true }).getAttribute("href"), path);
  }
  await this.page.getByRole("button", { name: "Sign out", exact: true }).waitFor();
});

When("I follow the {} link", async function (name) {
  await this.page.getByRole("link", { name, exact: true }).click();
});

When("I refresh the page", async function () {
  await this.page.reload();
});

Then(/^I (?:still )?see (My Library|Page not found)$/, async function (name) {
  await seePage(this.page, name, routes[name]);
});

Then("I am taken to Sign in without seeing {}", async function (name) {
  await seePage(this.page, "Sign in", "/login");
  assert.equal(await heading(this.page, name).count(), 0);
});

Then("I am taken to Sign in", async function () {
  await seePage(this.page, "Sign in", "/login");
});

When("I sign out", async function () {
  const cookies = await this.context.cookies();
  const session = cookies.find(({ name }) => name === "mylibrary_session");
  assert.ok(session?.httpOnly);
  assert.equal(session.sameSite, "Lax");
  this.previousSession = `${session.name}=${session.value}`;
  await this.page.getByRole("button", { name: "Sign out", exact: true }).click();
});

Then("my previous session no longer grants access", async function () {
  const response = await this.context.request.get("/api/session", { headers: { Cookie: this.previousSession } });
  assert.equal(response.status(), 401);
});

Then("I stay signed out and see {string}", async function (message) {
  const alert = this.page.getByRole("alert");
  await alert.waitFor();
  assert.equal(await alert.textContent(), message);
  await seePage(this.page, "Sign in", "/login");
  const response = await this.context.request.get("/api/session");
  assert.equal(response.status(), 401);
});

When("I submit sign-in with both fields blank", async function () {
  await signInButton(this.page).click();
});

Then("I see {string}", async function (message) {
  await this.page.getByText(message, { exact: true }).waitFor();
});

Then("only the {} field is marked missing", async function (field) {
  const otherField = field === "Email" ? "Password" : "Email";
  const marked = this.page.getByLabel(field, { exact: true });
  await this.page.getByRole("alert").waitFor();
  assert.equal(await marked.getAttribute("aria-invalid"), "true");
  assert.equal(await this.page.getByLabel(otherField, { exact: true }).getAttribute("aria-invalid"), "false");
  assert.equal(await this.page.getByRole("alert").textContent(), `Enter your ${field.toLowerCase()}.`);
});

When("I start signing in with {string} and {string} and try again while it is pending", async function (email, password) {
  this.signInAttempts = 0;
  this.page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/session") this.signInAttempts += 1;
  });
  const release = new Promise((resolve) => { this.releaseSignIn = resolve; });
  await this.page.route("**/api/session", async (route) => {
    if (route.request().method() === "POST") await release;
    await route.continue();
  });

  const pendingRequest = this.page.waitForRequest((request) =>
    request.method() === "POST" && new URL(request.url()).pathname === "/api/session");
  await Promise.all([pendingRequest, signIn(this.page, email, password)]);
  await signInButton(this.page).evaluate((button) => {
    button.click();
    button.form.requestSubmit();
  });
});

Then("I see that sign-in is underway", async function () {
  const status = this.page.getByRole("status");
  await status.waitFor();
  assert.equal(await status.textContent(), "Signing in…");
  assert.equal(await signInButton(this.page).isDisabled(), true);
});

When("the first attempt finishes", function () {
  this.releaseSignIn();
});

Then("only one sign-in attempt was made", function () {
  assert.equal(this.signInAttempts, 1);
});

When("I open an unknown page", async function () {
  await this.page.goto("/missing-page");
});

Given("a known view is limited to librarians", function () {
  // Exercise the real page component with a policy fixture, not a new public route.
  this.restrictedView = { title: "Librarian-only content", roles: ["librarian"] };
});

When("a reader is evaluated for that view", function () {
  this.result = renderToStaticMarkup(createElement(ProtectedPage, {
    page: this.restrictedView,
    account: { email: "reader1@mylibrary.local", role: "reader" },
  }));
});

Then("the view shows Access denied instead of the restricted content", function () {
  assert.match(this.result, /<h1>Access denied<\/h1>/);
  assert.ok(!this.result.includes(this.restrictedView.title));
});

Given("I am on Sign in on a narrow screen", async function () {
  await this.page.setViewportSize({ width: 320, height: 640 });
  await this.page.goto("/login");
  await seePage(this.page, "Sign in", "/login");
  assert.equal(await this.page.evaluate(() => document.documentElement.scrollWidth), 320);
});

When("I sign in by keyboard with {string} and {string}", async function (email, password) {
  const keyboard = this.page.keyboard;
  await keyboard.press("Tab");
  assert.equal(await this.page.locator(":focus").getAttribute("id"), "email");
  await keyboard.type(email);
  await keyboard.press("Tab");
  assert.equal(await this.page.locator(":focus").getAttribute("id"), "password");
  await keyboard.type(password);
  await keyboard.press("Tab");
  assert.equal(await this.page.getByRole("button", { name: "Sign in" }).evaluate((button) => button === document.activeElement), true);
  await keyboard.press("Enter");
});

Then("the shell controls fit the screen", async function () {
  const width = this.page.viewportSize().width;
  assert.equal(await this.page.evaluate(() => document.documentElement.scrollWidth), width);
  for (const locator of [
    this.page.getByRole("link", { name: "Catalog" }),
    this.page.getByRole("link", { name: "My Library" }),
    this.page.getByRole("button", { name: "Sign out" }),
  ]) {
    const box = await locator.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width);
  }
});

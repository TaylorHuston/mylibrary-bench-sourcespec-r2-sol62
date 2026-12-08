import { Given, Then, When } from "@cucumber/cucumber";
import assert from "node:assert/strict";

const library = (page) => page.getByRole("list", { name: "Your shelf" });
const filters = (page) => page.getByRole("form", { name: "Library filters" });
const goal = (page) => page.getByRole("region", { name: "Annual Reading Goal" });
const field = (scope, name) => scope.getByLabel(name, { exact: true });
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const selected = (scope, name) => field(scope, name).locator("option:checked").textContent();
const queryLabel = "Search by title or author";

Given("I have a fresh {word} account {string}", async function (role, email) {
  assert.ok(["reader", "librarian"].includes(role));
  const [{ prisma }, { hashPassword }] = await Promise.all([
    import("../../dist/server/db.js"), import("../../dist/server/passwords.js"),
  ]);
  await prisma.account.create({ data: { email, role, passwordHash: await hashPassword("password123") } });
});

Then("the library entry for {string} shows {string}", async function (title, message) {
  const books = library(this.page);
  const row = books.getByRole("listitem").filter({ has: this.page.getByRole("link", { name: title, exact: true }) });
  await row.getByText(message, { exact: true }).waitFor();
});

When("I view my library searching for {string} with status {string} and sort {string}", async function (query, status, sort) {
  const form = filters(this.page);
  await field(form, queryLabel).fill(query);
  await field(form, "Reading status").selectOption({ label: status });
  await field(form, "Sort by").selectOption({ label: sort });
  await button(form, "Apply").click();
});

Then("my library results are {string}", async function (titles) {
  const links = library(this.page).getByRole("link");
  await links.first().waitFor();
  assert.deepEqual(await links.allTextContents(), titles.split(", "));
});

When("I bookmark the library and refresh the page", async function () {
  this.libraryBookmark = this.page.url();
  await this.page.reload();
});

When("I return using the library bookmark", async function () {
  await this.page.goto(this.libraryBookmark);
});

Then("the library controls show search {string}, status {string}, and sort {string}", async function (query, status, sort) {
  const form = filters(this.page);
  assert.equal(this.page.url(), this.libraryBookmark);
  assert.equal(await field(form, queryLabel).inputValue(), query);
  assert.equal(await selected(form, "Reading status"), status);
  assert.equal(await selected(form, "Sort by"), sort);
});

Then("my library shows no matches", async function () {
  await this.page.getByText("No books match your library filters.", { exact: true }).waitFor();
  assert.equal(await library(this.page).count(), 0);
  assert.equal(await this.page.getByText("Your shelf is empty.", { exact: true }).count(), 0);
});

When("I clear my library filters", async function () {
  await filters(this.page).getByRole("link", { name: "Clear filters", exact: true }).click();
});

Then("the reading goal defaults to the current year", async function () {
  assert.equal(await field(goal(this.page), "Goal year").inputValue(), String(new Date().getFullYear()));
});

When("I view my reading goal for {int}", async function (year) {
  const picker = goal(this.page).getByRole("form", { name: "Reading goal year" });
  await field(picker, "Goal year").fill(String(year));
  await button(picker, "View year").click();
});

When("I set my reading target to {string}", async function (value) {
  const section = goal(this.page);
  await field(section, "Target books").fill(value);
  await button(section, "Save goal").click();
});

When("I set my reading target to {string} using the keyboard", async function (value) {
  const section = goal(this.page);
  await field(section, "Target books").focus();
  await this.page.keyboard.type(value);
  await this.page.keyboard.press("Tab");
  assert.equal(await button(section, "Save goal").evaluate((element) => document.activeElement === element), true);
  await this.page.keyboard.press("Enter");
});

Then("my reading goal shows {string}", async function (message) {
  await goal(this.page).getByText(message, { exact: true }).waitFor();
});

Then("my reading goal rejects the target {string}", async function (value) {
  const section = goal(this.page);
  const alert = section.getByRole("alert");
  await alert.waitFor();
  assert.equal(await alert.textContent(), "Enter a positive whole number of books.");
  assert.equal(await field(section, "Target books").inputValue(), value);
});

Then("the library and goal controls fit the screen", async function () {
  const { width } = this.page.viewportSize();
  assert.equal(await this.page.evaluate(() => document.documentElement.scrollWidth), width);
  const controls = [
    ...[queryLabel, "Reading status", "Sort by"].map((label) => field(filters(this.page), label)),
    ...["Goal year", "Target books"].map((label) => field(goal(this.page), label)),
    button(filters(this.page), "Apply"), button(goal(this.page), "View year"), button(goal(this.page), "Save goal"),
  ];
  for (const control of controls) {
    const box = await control.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width);
  }
});

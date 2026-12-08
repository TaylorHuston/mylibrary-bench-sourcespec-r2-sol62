import { Given, Then, When } from "@cucumber/cucumber";
import assert from "node:assert/strict";

const region = (page, name) => page.getByRole("region", { name, exact: true });
const privateTags = (page) => region(page, "Your private tags");
const warnings = (page) => region(page, "Content warnings");
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const field = (scope, name) => scope.getByLabel(name, { exact: true });
const filterForm = (page, name) => page.getByRole("form", { name, exact: true });
const tagSelect = (page) => field(filterForm(page, "Library filters"), "Tag");

async function expectLabels(scope, labels) {
  await scope.waitFor();
  const expected = labels ? labels.split(", ") : [];
  for (const label of expected) await scope.getByText(label, { exact: true }).waitFor();
  assert.equal(await scope.getByRole("listitem").count(), expected.length);
}

Then("I cannot tag this book until it is on my shelf", async function () {
  assert.equal(await privateTags(this.page).count(), 0);
});

When("I submit tag {string} using the keyboard", async function (label) {
  const input = field(privateTags(this.page), "Tag");
  await input.fill(label);
  await input.press("Enter");
  await input.waitFor();
  await this.page.waitForFunction(() => !document.querySelector('[aria-labelledby="shelf-tags-title"] input')?.disabled);
});

Then("my private tags on this book are {string}", async function (labels) {
  const scope = privateTags(this.page);
  await field(scope, "Tag").waitFor();
  await expectLabels(scope, labels);
});

When("I remove my tag {string}", async function (label) {
  const remove = button(privateTags(this.page), `Remove tag: ${label}`);
  await remove.click();
  await remove.waitFor({ state: "detached" });
});

Then("the tag controls fit the screen", async function () {
  const { width } = this.page.viewportSize();
  const box = await field(privateTags(this.page), "Tag").boundingBox();
  assert.ok(box && box.x >= 0 && box.x + box.width <= width);
  assert.equal(await this.page.evaluate(() => document.documentElement.scrollWidth), width);
});

When("I restrict my library to tag {string}", async function (label) {
  await tagSelect(this.page).selectOption({ label });
  await button(filterForm(this.page, "Library filters"), "Apply").click();
});

Then("my library restores tag {string} without its name in the bookmark", async function (label) {
  assert.equal(await tagSelect(this.page).locator("option:checked").textContent(), label);
  assert.ok(!decodeURIComponent(this.libraryBookmark.replaceAll("+", " ")).includes(label));
});

Then("my library does not disclose tag {string}", async function (label) {
  const select = tagSelect(this.page);
  assert.equal(await select.locator("option:checked").textContent(), "Unavailable tag");
  assert.ok(!(await this.page.getByRole("main").innerText()).includes(label));
  assert.ok(!(await select.locator("option").allTextContents()).includes(label));
});

When("I clear just the library tag filter", async function () {
  await this.page.getByRole("link", { name: "Clear tag filter", exact: true }).click();
  assert.equal(await tagSelect(this.page).inputValue(), "");
});

Then("the library still has search {string}, status {string}, and sort {string}", async function (query, status, sort) {
  const form = filterForm(this.page, "Library filters");
  assert.equal(await field(form, "Search by title or author").inputValue(), query);
  assert.equal(await field(form, "Reading status").locator("option:checked").textContent(), status);
  assert.equal(await field(form, "Sort by").locator("option:checked").textContent(), sort);
});

When("I add content warning {string}", async function (label) {
  const scope = warnings(this.page);
  await field(scope, "Content warning").fill(label);
  await Promise.all([
    this.page.waitForResponse((res) => res.request().method() === "POST" && new URL(res.url()).pathname.endsWith("/warnings")),
    button(scope, "Add content warning").click(),
  ]);
});

Then("the book's content warnings are {string}", async function (labels) {
  await expectLabels(warnings(this.page), labels);
});

When("I remove content warning {string}", async function (label) {
  const remove = button(warnings(this.page), `Remove content warning: ${label}`);
  await remove.click();
  await remove.waitFor({ state: "detached" });
});

Then("I cannot curate content warnings", async function () {
  const scope = warnings(this.page);
  assert.equal(await field(scope, "Content warning").count(), 0);
  assert.equal(await scope.getByRole("button").count(), 0);
});

Given("the warning trial books are in the catalog:", async function (table) {
  for (const { title, ISBN: isbn13, warning } of table.hashes()) {
    const added = await this.context.request.post("/api/books", {
      data: { title, isbn13, authors: ["Trial Author"], pageCount: 200, publishYear: 2000 },
    });
    assert.equal(added.status(), 201);
    if (warning) {
      const labeled = await this.context.request.post(`/api/books/${isbn13}/warnings`, { data: { label: warning } });
      assert.equal(labeled.status(), 204);
    }
  }
});

When("I exclude content warnings {string}", async function (labels) {
  const form = filterForm(this.page, "Catalog filters");
  for (const label of labels.split(", ")) await field(form, label).check();
  await button(form, "Apply").click();
});

Then("the catalog still excludes warnings {string}", async function (labels) {
  const form = filterForm(this.page, "Catalog filters");
  for (const label of labels.split(", ")) assert.ok(await field(form, label).isChecked());
});

When("I clear the catalog warning exclusions", async function () {
  await this.page.getByRole("link", { name: "Clear warning exclusions", exact: true }).click();
});

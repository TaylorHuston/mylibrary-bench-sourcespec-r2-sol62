import { Given, Then, When } from "@cucumber/cucumber";
import assert from "node:assert/strict";

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const field = (page, name) => page.getByLabel(name, { exact: true });
const shelf = (page) => page.getByRole("region", { name: "Your shelf" });
const removeDialog = (page) => page.getByRole("dialog", { name: "Remove from your shelf?" });

When("I add the book to my shelf as {string}", async function (status) {
  await field(this.page, "Reading status").selectOption({ label: status });
  await button(this.page, "Add to my shelf").click();
  await this.page.getByText(`On your shelf: ${status}`, { exact: true }).waitFor();
});

When("I change my shelf status to {string}", async function (status) {
  await field(this.page, "Reading status").selectOption({ label: status });
  await button(this.page, "Save shelf status").click();
});

Then("my shelf lists {string} as {string}", async function (title, status) {
  const row = this.page.getByRole("list", { name: "Your shelf" }).getByRole("listitem")
    .filter({ has: this.page.getByRole("link", { name: title, exact: true }) });
  await row.waitFor();
  assert.equal(await row.textContent(), `${title} — ${status}`);
});

Then("my shelf does not list {string}", async function (title) {
  const list = this.page.getByRole("list", { name: "Your shelf" });
  await list.or(this.page.getByText("Your shelf is empty.", { exact: true })).waitFor();
  assert.equal(await list.getByRole("link", { name: title, exact: true }).count(), 0);
});

When("I open {string} from my shelf", async function (title) {
  await this.page.getByRole("list", { name: "Your shelf" }).getByRole("link", { name: title, exact: true }).click();
});

When("I cancel removing the book from my shelf", async function () {
  await button(this.page, "Remove from my shelf").click();
  await button(removeDialog(this.page), "Cancel").click();
  await removeDialog(this.page).waitFor({ state: "hidden" });
  await this.page.reload();
});

async function confirmShelfRemoval(page) {
  await button(page, "Remove from my shelf").click();
  await button(removeDialog(page), "Confirm shelf removal").click();
  await removeDialog(page).waitFor({ state: "hidden" });
}

When("I confirm removing the book from my shelf", async function () {
  await confirmShelfRemoval(this.page);
});

When("I reload the details and confirm removing the book from my shelf", async function () {
  await this.page.reload();
  await confirmShelfRemoval(this.page);
});

Then("I still see the title {string}", async function (title) {
  await this.page.getByRole("main").getByRole("heading", { name: title, exact: true }).waitFor();
});

Then("I do not see {string}", async function (text) {
  await field(this.page, "Reading status").waitFor();
  assert.equal(await this.page.getByText(text, { exact: true }).count(), 0);
});

Given("I am using a narrow screen", async function () {
  await this.page.setViewportSize({ width: 320, height: 640 });
});

async function fillProgress(page, value, unit) {
  await field(page, "Progress unit").selectOption({ label: unit });
  await field(page, "Current position").fill(value);
}

When("I save progress at {string} {string}", async function (value, unit) {
  await fillProgress(this.page, value, unit);
  await button(this.page, "Save progress").click();
});

When("I save progress at {string} {string} using the keyboard", async function (value, unit) {
  await field(this.page, "Progress unit").focus();
  await this.page.keyboard.press(unit === "Pages" ? "Home" : "End");
  await this.page.keyboard.press("Tab");
  assert.equal(await field(this.page, "Current position").evaluate((input) => document.activeElement === input), true);
  await this.page.keyboard.press("ControlOrMeta+A");
  await this.page.keyboard.type(value);
  await this.page.keyboard.press("Enter");
});

Then("the shelf controls fit the screen", async function () {
  const width = this.page.viewportSize().width;
  assert.equal(await this.page.evaluate(() => document.documentElement.scrollWidth), width);
  for (const control of [field(this.page, "Reading status"), field(this.page, "Current position"), button(this.page, "Save progress")]) {
    const box = await control.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width);
  }
});

async function finish(page, date) {
  const save = await button(page, "Save shelf status").count() ? "Save shelf status" : "Add to my shelf";
  await field(page, "Reading status").selectOption({ label: "Finished" });
  await field(page, "Completion date (optional)").fill(date);
  await button(page, save).click();
}

When("I mark the book finished with date {string}", async function (date) { await finish(this.page, date); });
When("I mark the book finished with no date", async function () { await finish(this.page, ""); });

Then("I see today's completion date", async function () {
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
  await shelf(this.page).getByText(`Completion date: ${today}`, { exact: true }).waitFor();
  assert.equal(await shelf(this.page).locator("time").getAttribute("datetime"), today);
});

When("I mark the book Did Not Finish at {string} {string} with reason {string}", async function (value, unit, reason) {
  await field(this.page, "Reading status").selectOption({ label: "Did Not Finish" });
  await field(this.page, "Stopping point unit").selectOption({ label: unit });
  await field(this.page, "Stopping point").fill(value);
  await field(this.page, "Reason for Did Not Finish").fill(reason);
  const save = await button(this.page, "Save shelf status").count() ? "Save shelf status" : "Add to my shelf";
  await button(this.page, save).click();
});

Then("I see the shelf error {string}", async function (message) {
  const alert = shelf(this.page).getByRole("alert");
  await alert.waitFor();
  assert.equal(await alert.textContent(), message);
});

Then("{string} still contains {string}", async function (label, value) {
  assert.equal(await field(this.page, label).inputValue(), value);
});

When("I try to confirm deletion of the shelved book", async function () {
  await button(this.page, "Delete book").click();
  await button(this.page.getByRole("dialog", { name: "Delete book?" }), "Confirm deletion").click();
});

Then("catalog deletion is blocked without revealing shelf details", async function () {
  const dialog = this.page.getByRole("dialog", { name: "Delete book?" });
  const alert = dialog.getByRole("alert");
  await alert.waitFor();
  assert.equal(await alert.textContent(), "This book cannot be deleted while it is on a personal shelf.");
  await this.page.getByRole("heading", { name: "A Shelved Book", exact: true }).waitFor();
});

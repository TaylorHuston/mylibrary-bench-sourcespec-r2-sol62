import { Then, When } from "@cucumber/cucumber";
import assert from "node:assert/strict";

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const field = (scope, name) => scope.getByLabel(name, { exact: true });
const history = (page) => page.getByRole("region", { name: "Your read history" });
const list = (page) => history(page).getByRole("list", { name: "Your read sessions" });
const startDialog = (page) => page.getByRole("dialog", { name: "Start a re-read" });
const removeDialog = (page) => page.getByRole("dialog", { name: "Remove this read session?" });

When("I start a re-read as Reading using the keyboard", async function () {
  const start = button(history(this.page), "Start Re-Read");
  await start.press("Enter");
  const dialog = startDialog(this.page);
  assert.equal(await field(dialog, "Re-read status").inputValue(), "reading");
  const { width } = this.page.viewportSize();
  for (const control of [dialog, field(dialog, "Re-read status"), button(dialog, "Save re-read")]) {
    const box = await control.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width);
  }
  assert.equal(await this.page.evaluate(() => document.documentElement.scrollWidth), width);
  await button(dialog, "Save re-read").press("Enter");
  await dialog.waitFor({ state: "hidden" });
});

async function openReread(page, status) {
  await button(history(page), "Start Re-Read").click();
  const dialog = startDialog(page);
  await field(dialog, "Re-read status").selectOption({ label: status });
  return dialog;
}

When("I log a Finished re-read dated {string}", async function (date) {
  const dialog = await openReread(this.page, "Finished");
  await field(dialog, "Re-read completion date (optional)").fill(date);
  await button(dialog, "Save re-read").click();
  await dialog.waitFor({ state: "hidden" });
});

async function submitDnf(page, value, unit, reason) {
  const dialog = await openReread(page, "Did Not Finish");
  await field(dialog, "Re-read stopping point unit").selectOption({ label: unit });
  await field(dialog, "Re-read stopping point").fill(value);
  await field(dialog, "Re-read reason for Did Not Finish").fill(reason);
  await button(dialog, "Save re-read").click();
  return dialog;
}

When("I try to log a Did Not Finish re-read at {string} {string} with reason {string}", async function (value, unit, reason) {
  await submitDnf(this.page, value, unit, reason);
});

When("I log a Did Not Finish re-read at {string} {string} with reason {string}", async function (value, unit, reason) {
  const dialog = await submitDnf(this.page, value, unit, reason);
  await dialog.waitFor({ state: "hidden" });
});

Then("my re-read is rejected with {string}", async function (message) {
  await startDialog(this.page).getByRole("alert").getByText(message, { exact: true }).waitFor();
});

When("I cancel logging the re-read", async function () {
  const dialog = startDialog(this.page);
  await button(dialog, "Cancel").click();
  await dialog.waitFor({ state: "hidden" });
});

Then("my read history is", async function (table) {
  const expected = table.raw().map(([summary]) => summary);
  const sessions = list(this.page);
  for (const summary of expected) await sessions.getByText(summary, { exact: true }).waitFor();
  assert.deepEqual(await sessions.locator("li > p").allTextContents(), expected);
});

async function removeRead(page, summary, action) {
  const row = list(page).getByRole("listitem").filter({ has: page.getByText(summary, { exact: true }) });
  await row.getByRole("button", { name: /^Remove read \d+$/ }).click();
  const dialog = removeDialog(page);
  await dialog.getByText(summary, { exact: true }).waitFor();
  await button(dialog, action).click();
  await dialog.waitFor({ state: "hidden" });
}

When("I confirm removing read {string}", async function (summary) {
  await removeRead(this.page, summary, "Confirm session removal");
});

When("I cancel removing read {string}", async function (summary) {
  await removeRead(this.page, summary, "Cancel");
});

When("I confirm removing the whole shelf entry after its history warning", async function () {
  await button(this.page, "Remove from my shelf").click();
  const dialog = this.page.getByRole("dialog", { name: "Remove from your shelf?" });
  await dialog.getByText("This removes all your read sessions, their annual goal credit, and your private tags for this book.", { exact: false }).waitFor();
  await button(dialog, "Confirm shelf removal").click();
  await dialog.waitFor({ state: "hidden" });
});

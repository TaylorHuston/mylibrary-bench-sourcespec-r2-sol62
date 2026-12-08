import { Then, When } from "@cucumber/cucumber";
import assert from "node:assert/strict";

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const written = (page, review) => page.getByRole("list", { name: "Written reviews" }).getByRole("listitem")
  .filter({ has: page.getByText(review, { exact: true }) });
const openFlag = (page, reason) => page.getByRole("list", { name: "Open flags" }).getByRole("listitem")
  .filter({ has: page.getByText(`Flag reason: ${reason}`, { exact: true }) });
const hideDialog = (page) => page.getByRole("dialog", { name: "Hide this review?" });

When("I open the moderation page directly", async function () {
  await this.page.goto("/moderation");
});

Then("the primary navigation has no Moderation link", async function () {
  const nav = this.page.getByRole("navigation", { name: "Primary" });
  await nav.waitFor();
  assert.equal(await nav.getByRole("link", { name: "Moderation", exact: true }).count(), 0);
});

When("I start flagging {string}", async function (text) {
  this.flaggedReview = text;
  await button(written(this.page, text), "Flag review").click();
});

When("I submit a flag reason of {string} using the keyboard", async function (reason) {
  const review = written(this.page, this.flaggedReview);
  const field = review.getByLabel("Flag reason", { exact: true });
  await field.fill(reason);
  await field.press("Tab");
  assert.ok(await button(review, "Submit flag").evaluate((element) => document.activeElement === element));
  await this.page.keyboard.press("Enter");
});

When("I flag {string} for {string}", async function (text, reason) {
  const review = written(this.page, text);
  await button(review, "Flag review").click();
  await review.getByLabel("Flag reason", { exact: true }).fill(reason);
  await button(review, "Submit flag").click();
});

Then("that review has no flag control", async function () {
  const reviews = this.page.getByRole("list", { name: "Written reviews" });
  assert.equal(await reviews.getByRole("listitem").count(), 1);
  assert.equal(await button(reviews, "Flag review").count(), 0);
});

Then("the open flag {string} shows {string} for {string}", async function (reason, text, title) {
  const row = openFlag(this.page, reason);
  await row.getByRole("link", { name: title, exact: true }).waitFor();
  await row.getByText(text, { exact: true }).waitFor();
});

When("I dismiss the flag {string}", async function (reason) {
  await button(openFlag(this.page, reason), "Dismiss flag").click();
});

Then("the flag {string} is no longer open", async function (reason) {
  await openFlag(this.page, reason).waitFor({ state: "hidden" });
});

When("I open the hide confirmation for the flag {string}", async function (reason) {
  await button(openFlag(this.page, reason), "Hide review").click();
  await hideDialog(this.page).waitFor();
});

When("I submit a hide reason of {string} using the keyboard", async function (reason) {
  const dialog = hideDialog(this.page);
  const field = dialog.getByLabel("Hide reason", { exact: true });
  await field.fill(reason);
  await field.press("Tab");
  await this.page.keyboard.press("Tab");
  assert.ok(await button(dialog, "Confirm hide").evaluate((element) => document.activeElement === element));
  await this.page.keyboard.press("Enter");
});

When("I cancel hiding the review", async function () {
  const dialog = hideDialog(this.page);
  await button(dialog, "Cancel").click();
  await dialog.waitFor({ state: "hidden" });
});

async function fits(page, controls) {
  const { width } = page.viewportSize();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  for (const control of controls) {
    const box = await control.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width);
  }
}

Then("the flag form fits the screen", async function () {
  const review = written(this.page, this.flaggedReview);
  await fits(this.page, [review.getByLabel("Flag reason"), button(review, "Submit flag")]);
});

Then("the hide confirmation fits the screen", async function () {
  const dialog = hideDialog(this.page);
  await fits(this.page, [dialog.getByLabel("Hide reason"), button(dialog, "Cancel"), button(dialog, "Confirm hide")]);
});

Then("my hidden review notice gives the reason {string}", async function (reason) {
  const notice = this.page.getByRole("region", { name: "Community reviews" }).getByRole("status")
    .filter({ hasText: "Your review was hidden by moderation." });
  await notice.getByText(`Reason: ${reason}`, { exact: true }).waitFor();
});

Then("I have no controls to edit, delete, or repost my hidden review", async function () {
  const community = this.page.getByRole("region", { name: "Community reviews" });
  assert.equal(await community.getByRole("form", { name: "Your rating and review" }).count(), 0);
  for (const name of ["Save rating or review", "Update rating and review", "Delete my rating and review"]) {
    assert.equal(await button(community, name).count(), 0);
  }
});

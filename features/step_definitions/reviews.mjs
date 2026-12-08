import { Then, When } from "@cucumber/cucumber";
import assert from "node:assert/strict";

const community = (page) => page.getByRole("region", { name: "Community reviews" });
const form = (page) => page.getByRole("form", { name: "Your rating and review" });
const field = (page, label) => form(page).getByLabel(label, { exact: true });
const ratingLabel = "Rating (0.25 to 5.00)";
const reviewLabel = "Review (optional)";
const submit = (page) => form(page).getByRole("button", { name: /^(Save rating or review|Update rating and review)$/ });
const remove = (page) => form(page).getByRole("button", { name: "Delete my rating and review", exact: true });

When("I submit a rating of {string} with review {string}", async function (rating, review) {
  await field(this.page, ratingLabel).fill(rating);
  await field(this.page, reviewLabel).fill(review);
  await submit(this.page).click();
});

When("I submit a rating of {string} using the keyboard", async function (rating) {
  await field(this.page, ratingLabel).focus();
  await this.page.keyboard.type(rating);
  await this.page.keyboard.press("Tab");
  assert.equal(await field(this.page, reviewLabel).evaluate((input) => document.activeElement === input), true);
  await this.page.keyboard.press("Tab");
  assert.equal(await submit(this.page).evaluate((button) => document.activeElement === button), true);
  await this.page.keyboard.press("Enter");
});

Then("the rating and review controls fit the screen", async function () {
  const { width } = this.page.viewportSize();
  assert.equal(await this.page.evaluate(() => document.documentElement.scrollWidth), width);
  for (const control of [field(this.page, ratingLabel), field(this.page, reviewLabel), submit(this.page)]) {
    const box = await control.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width);
  }
});

Then("the book's rating summary is {string}", async function (summary) {
  await this.page.getByRole("article").getByText(summary, { exact: true }).waitFor();
});

Then("the catalog result for {string} shows {string}", async function (title, summary) {
  const row = this.page.getByRole("list", { name: "Catalog books" }).getByRole("listitem").filter({
    has: this.page.getByRole("link", { name: title, exact: true }),
  });
  await row.getByText(summary, { exact: true }).waitFor();
});

Then("there are no written reviews", async function () {
  await community(this.page).getByText("No written reviews yet.", { exact: true }).waitFor();
});

function writtenReview(page, text) {
  return community(page).getByRole("list", { name: "Written reviews" }).getByRole("listitem")
    .filter({ has: page.getByText(text, { exact: true }) });
}

Then("I see the written review {string} by {string}", async function (text, email) {
  await writtenReview(this.page, text).getByText(email, { exact: true }).waitFor();
});

Then("I see the written review {string} by {string} without a rating", async function (text, email) {
  const row = writtenReview(this.page, text);
  await row.getByText(email, { exact: true }).waitFor();
  assert.equal(await row.getByText(/out of 5/).count(), 0);
});

Then("the catalog does not show the written review {string}", async function (text) {
  assert.equal(await this.page.getByRole("main").getByText(text, { exact: true }).count(), 0);
  assert.equal(await this.page.getByRole("heading", { name: "Community reviews" }).count(), 0);
});

Then("I have no rating or review of my own to edit or delete", async function () {
  await submit(this.page).waitFor();
  assert.equal(await submit(this.page).textContent(), "Save rating or review");
  assert.equal(await field(this.page, ratingLabel).inputValue(), "");
  assert.equal(await field(this.page, reviewLabel).inputValue(), "");
  assert.equal(await remove(this.page).count(), 0);
});

Then("I see the rating error {string}", async function (message) {
  await form(this.page).getByRole("alert").getByText(message, { exact: true }).waitFor();
});

for (const [action, button] of [["cancel", "Cancel"], ["confirm", "Confirm rating and review deletion"]]) {
  When(`I ${action} deleting my rating and review`, async function () {
    await remove(this.page).click();
    const dialog = this.page.getByRole("dialog", { name: "Delete your rating and review?" });
    await dialog.getByRole("button", { name: button, exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
  });
}

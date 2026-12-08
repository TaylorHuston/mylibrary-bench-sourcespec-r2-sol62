import { Given, Then, When } from "@cucumber/cucumber";
import assert from "node:assert/strict";

const picker = (page) => page.getByRole("form", { name: "Reading stats year" });
const yearField = (page) => picker(page).getByLabel("Stats year");
const viewYear = (page) => picker(page).getByRole("button", { name: "View year" });
const restart = (page) => page.getByRole("button", { name: "Start Reading Again", exact: true });
const statsApi = "**/api/reading-stats*";

async function checkMetrics(page, heading, metrics) {
  const region = page.getByRole("region", { name: heading, exact: true });
  await region.waitFor();
  assert.deepEqual(await region.locator("dt, dd").allTextContents(), metrics.map(String));
}

function finished(page, year, count, pages, rating) {
  return checkMetrics(page, `Finished in ${year}`, [
    "Books finished", count, "Total pages finished", pages, "Average personal rating", rating,
  ]);
}

function abandoned(page, year, count, pages) {
  return checkMetrics(page, `Did Not Finish in ${year}`, ["DNF count", count, "DNF pages read", pages]);
}

Given("{string} has an undated Did Not Finish read of ISBN {string} at {int} pages with reason {string}",
  async function (email, isbn13, position, dnfReason) {
    const { prisma } = await import("../../dist/server/db.js");
    const { id: accountId } = await prisma.account.findUniqueOrThrow({ where: { email } });
    await prisma.shelfEntry.create({ data: { accountId, isbn13, status: "dnf", position, unit: "pages", dnfReason } });
  });

Given("reading stats are temporarily unavailable", async function () {
  await this.page.route(statsApi, (route) => route.fulfill({ status: 503, json: { error: "Reading stats could not load." } }));
});

When("reading stats are available again", async function () {
  await this.page.unroute(statsApi);
});

When("I select stats year {int} using the keyboard", async function (year) {
  await yearField(this.page).press("ControlOrMeta+a");
  await this.page.keyboard.type(String(year));
  await this.page.keyboard.press("Tab");
  assert.equal(await viewYear(this.page).evaluate((element) => document.activeElement === element), true);
  await this.page.keyboard.press("Enter");
  await this.page.waitForURL((url) => url.pathname === "/my-library/stats" && url.searchParams.get("year") === String(year));
});

When("I bookmark my reading stats and refresh", async function () {
  this.statsBookmark = this.page.url();
  assert.deepEqual([...new URL(this.statsBookmark).searchParams.keys()], ["year"]);
  await this.page.reload();
});

When("I return to my reading stats bookmark", async function () {
  await this.page.goto(this.statsBookmark);
});

Then("reading stats default to the current year", async function () {
  const year = new Date().getFullYear();
  await this.page.getByRole("region", { name: `Finished in ${year}` }).waitFor();
  assert.equal(await yearField(this.page).inputValue(), String(year));
});

Then("the stats year controls fit the screen", async function () {
  const { width } = this.page.viewportSize();
  assert.equal(await this.page.evaluate(() => document.documentElement.scrollWidth), width);
  for (const control of [yearField(this.page), viewYear(this.page)]) {
    const box = await control.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width);
  }
});

Then("reading stats show a load error instead of totals", async function () {
  await this.page.getByRole("alert").getByText("Reading stats could not load.", { exact: true }).waitFor();
  assert.equal(await this.page.getByRole("region", { name: /^(Finished|Did Not Finish) in / }).count(), 0);
});

Then("my stats for {int} show {int} finishes, {int} finished pages, and rating {string}",
  async function (year, count, pages, rating) {
    await finished(this.page, year, count, pages, rating);
    assert.equal(await yearField(this.page).inputValue(), String(year));
  });

Then("this year's stats show {int} finishes, {int} finished pages, and rating {string}",
  async function (count, pages, rating) {
    await finished(this.page, new Date().getFullYear(), count, pages, rating);
  });

Then("my Did Not Finish stats for {int} show {int} attempts and {int} pages", async function (year, count, pages) {
  await abandoned(this.page, year, count, pages);
});

Then("this year's Did Not Finish stats show {int} attempts and {int} pages", async function (count, pages) {
  await abandoned(this.page, new Date().getFullYear(), count, pages);
});

Then("reading stats explain that undated attempts are not included", async function () {
  await this.page.getByText("Undated attempts are kept in your read history and are not included in yearly totals.", { exact: true }).waitFor();
});

When("I choose Start Reading Again using the keyboard", async function () {
  const button = restart(this.page);
  await button.waitFor();
  const { width } = this.page.viewportSize();
  const box = await button.boundingBox();
  assert.ok(box && box.x >= 0 && box.x + box.width <= width);
  await button.press("Enter");
  await this.page.getByText("Started reading again.", { exact: true }).waitFor();
});

Then("my earlier Did Not Finish read is stopped at {string} with reason {string}", async function (position, reason) {
  await this.page.getByRole("region", { name: "Your read history" })
    .getByText(`Earlier read: Did Not Finish — stopped at ${position}. Reason: ${reason}`, { exact: true }).waitFor();
});

import { Given, Then, When } from "@cucumber/cucumber";
import assert from "node:assert/strict";

const booksPath = "/api/books";
const detailPath = (isbn) => `/books/${isbn}`;
const providerPath = (isbn) => `/isbn/${isbn}.json`;
const results = (page) => page.getByRole("list", { name: "Catalog books" }).getByRole("link");
const heading = (page, name) => page.getByRole("heading", { name, exact: true });
const button = (page, name) => page.getByRole("button", { name, exact: true });
const field = (page, name) => page.getByLabel(name, { exact: true });
const searchLabel = "Search by title, author, or ISBN";
const authorsLabel = "Authors (one per line)";

function bookData(title, isbn13) {
  return { title, isbn13, authors: ["Ada Author"], pageCount: 250, publishYear: 2000 };
}

async function filter(page, search, sort) {
  if (search !== undefined) await field(page, searchLabel).fill(search);
  if (sort !== undefined) await field(page, "Sort by").selectOption({ label: sort });
  await button(page, "Apply").click();
}

async function visibleTitles(page) {
  await results(page).first().waitFor();
  return results(page).allTextContents();
}

async function assertField(page, label, value) {
  assert.equal(await field(page, label).inputValue(), value);
}

async function expectDetail(page, title, authors, isbn, pages, year) {
  await page.waitForURL(`**${detailPath(isbn)}`);
  await heading(page, title).waitFor();
  const detail = page.getByRole("article");
  assert.deepEqual((await detail.locator("dd").allTextContents()).slice(0, 4), [authors, isbn, String(pages), String(year)]);
}

When("I browse all catalog pages", async function () {
  this.titles = [];
  this.pagesVisited = 0;
  for (let index = 0; index < 10; index += 1) {
    this.titles.push(...await visibleTitles(this.page));
    this.pagesVisited += 1;
    const next = this.page.getByRole("link", { name: "Next page", exact: true });
    if (!(await next.count())) return;
    await next.click();
  }
  assert.fail("Catalog pagination did not terminate");
});

Then("I find at least {int} distinct books including {string} and {string}", function (minimum, first, second) {
  const unique = new Set(this.titles);
  assert.ok(this.pagesVisited > 1);
  assert.equal(unique.size, this.titles.length);
  assert.ok(unique.size >= minimum && unique.has(first) && unique.has(second));
});

When("I search the catalog for {string}", async function (value) { await filter(this.page, value); });
When("I sort the catalog by {string}", async function (sort) { await filter(this.page, undefined, sort); });
When("I search for {string} and sort by {string}", async function (query, sort) { await filter(this.page, query, sort); });

Then("the catalog results are {string}", async function (titles) {
  assert.deepEqual(await visibleTitles(this.page), titles.split(", "));
});

Then("the first catalog result is {string}", async function (title) {
  assert.equal((await visibleTitles(this.page))[0], title);
});

Then("the catalog shows no matches", async function () {
  await this.page.getByText("No books match your search.", { exact: true }).waitFor();
  assert.equal(await results(this.page).count(), 0);
});

When("I clear the catalog search", async function () {
  await this.page.getByRole("link", { name: "Clear search", exact: true }).click();
});

When("I move to the next catalog page and bookmark the view", async function () {
  await this.page.getByRole("link", { name: "Next page" }).click();
  this.bookmarkedTitles = await visibleTitles(this.page);
  this.catalogBookmark = this.page.url();
});

When("I return to the catalog using the bookmark from another page", async function () {
  await this.page.getByRole("link", { name: "My Library", exact: true }).click();
  await this.page.goto(this.catalogBookmark);
});

Then("the catalog restores that view on page {int} with search {string} and sort {string}", async function (number, query, sort) {
  await this.page.getByText(new RegExp(`^Page ${number} of \\d+$`)).waitFor();
  assert.equal(this.page.url(), this.catalogBookmark);
  assert.deepEqual(await visibleTitles(this.page), this.bookmarkedTitles);
  await assertField(this.page, searchLabel, query);
  assert.equal(await field(this.page, "Sort by").locator("option:checked").textContent(), sort);
});

Given("I am viewing the catalog on a narrow screen", async function () {
  await this.page.setViewportSize({ width: 320, height: 640 });
});

When("I submit the catalog search for {string} using the keyboard", async function (query) {
  await field(this.page, searchLabel).focus();
  await this.page.keyboard.type(query);
  await this.page.keyboard.press("Enter");
});

Then("the catalog search and results fit the screen", async function () {
  assert.equal(await this.page.evaluate(() => document.documentElement.scrollWidth), 320);
});

When("I select the catalog book {string}", async function (title) {
  await results(this.page).filter({ hasText: title }).click();
});

When("I open the details for ISBN {string}", async function (isbn) { await this.page.goto(detailPath(isbn)); });

Then("I see the canonical details for {string} by {string}, ISBN {string}, {int} pages, published in {int}",
  async function (title, authors, isbn, pages, year) { await expectDetail(this.page, title, authors, isbn, pages, year); });

Then("I see that the book was not found", async function () { await heading(this.page, "Book not found").waitFor(); });

Then("no book metadata is shown", async function () {
  assert.equal(await this.page.getByRole("article").count(), 0);
  assert.equal(await this.page.getByText("Frank Herbert", { exact: true }).count(), 0);
});

Given("the ISBN service knows {string} with ISBN {string}", function (title, isbn) {
  this.isbnProvider.responses.set(providerPath(isbn), {
    status: 200,
    body: { ...bookData(title, isbn), authors: ["Ada Author", "Bea Author"], description: "A provider synopsis.",
      coverUrl: `${process.env.ISBN_API_BASE_URL}/cover.svg` },
  });
});

Given("the ISBN service reports {string} for ISBN {string}", function (result, isbn) {
  this.isbnProvider.responses.set(providerPath(isbn), { status: { "no match": 404, unavailable: 503, timeout: "stall" }[result] });
});

When("I look up ISBN {string}", async function (isbn) {
  await button(this.page, "Add book").click();
  await field(this.page, "ISBN").fill(isbn);
  await button(this.page, "Look up ISBN").click();
});

Then("the ISBN service received no requests", function () { assert.deepEqual(this.isbnProvider.requests, []); });

Then("the ISBN service received one request for ISBN {string}", async function (isbn) {
  await this.page.locator('[aria-label="Book metadata"]').waitFor();
  assert.deepEqual(this.isbnProvider.requests, [`GET ${providerPath(isbn)}`]);
});

Then("I am shown the existing catalog book {string} with ISBN {string}", async function (title, isbn) {
  const link = this.page.getByRole("region", { name: "Add by ISBN" }).getByRole("link", { name: title, exact: true });
  assert.equal(await link.getAttribute("href"), detailPath(isbn));
});

Then("I see an ISBN validation error and still have {string} entered", async function (input) {
  await this.page.getByRole("alert").filter({ hasText: "Enter a valid ISBN-10 or ISBN-13." }).waitFor();
  await assertField(this.page, "ISBN", input);
});

Then("manual entry explains {string} with ISBN {string} prefilled", async function (reason, isbn) {
  await this.page.getByRole("status").filter({ hasText: reason }).waitFor();
  await assertField(this.page, "ISBN-13", isbn);
});

When("I save the returned book", async function () {
  await heading(this.page, "Review book details").waitFor();
  await button(this.page, "Save book").click();
});

Then("the book shows the description {string} and a cover", async function (description) {
  await this.page.getByText(description, { exact: true }).waitFor();
  const cover = this.page.getByRole("img", { name: "Cover of A Found Book" });
  await cover.waitFor();
  assert.equal(await cover.getAttribute("src"), `${process.env.ISBN_API_BASE_URL}/cover.svg`);
  await this.page.waitForFunction(() => document.querySelector("article img")?.naturalWidth > 0);
});

When("I sign in as the catalog account {string}", async function (email) {
  await field(this.page, "Email").fill(email);
  await field(this.page, "Password").fill("password123");
  await button(this.page, "Sign in").click();
  await heading(this.page, "Catalog").waitFor();
});

When("I submit manual details for {string} by {string} with page count {string} and year {string}",
  async function (title, authors, count, year) {
    await field(this.page, "Title").fill(title);
    await field(this.page, authorsLabel).fill(authors);
    await field(this.page, "Page count").fill(count);
    await field(this.page, "Publication year").fill(year);
    await button(this.page, "Save book").click();
  });

Then("I see a page count error with {string}, {string}, {string}, and {string} still entered",
  async function (title, authors, count, year) {
    await this.page.getByRole("alert").filter({ hasText: "page count" }).waitFor();
    await assertField(this.page, "Title", title);
    await assertField(this.page, authorsLabel, authors);
    await assertField(this.page, "Page count", count);
    await assertField(this.page, "Publication year", year);
  });

When("I correct the page count to {string} and save the book", async function (count) {
  await field(this.page, "Page count").fill(count);
  await button(this.page, "Save book").click();
});

When("two accounts add {string} using {string} and {string}", async function (title, isbn10, isbn13) {
  const second = await this.context.browser().newContext({ baseURL: new URL(this.page.url()).origin });
  try {
    const login = await second.request.post("/api/session", { data: { email: "reader2@mylibrary.local", password: "password123" } });
    assert.equal(login.status(), 200);
    const responses = await Promise.all([
      this.context.request.post(booksPath, { data: bookData(title, isbn10) }),
      second.request.post(booksPath, { data: bookData(title, isbn13) }),
    ]);
    this.addStatuses = responses.map((response) => response.status()).sort();
  } finally {
    await second.close();
  }
});

Then("only one addition succeeds", function () { assert.deepEqual(this.addStatuses, [201, 409]); });

async function createCatalogBook(title, isbn) {
  const response = await this.context.request.post(booksPath, { data: bookData(title, isbn) });
  assert.equal(response.status(), 201);
}

Given("the catalog contains {string} with ISBN {string}", createCatalogBook);
Given("the catalog contains a new unshelved book {string} with ISBN {string}", createCatalogBook);

Then("I am not offered edit or delete controls", async function () {
  await this.page.getByRole("article").waitFor();
  assert.equal(await button(this.page, "Edit book").count(), 0);
  assert.equal(await button(this.page, "Delete book").count(), 0);
});

Then("I cannot directly change or delete the book with ISBN {string}", async function (isbn) {
  const endpoint = `${booksPath}/${isbn}`;
  const patch = await this.context.request.patch(endpoint, { data: bookData("An unauthorized edit", isbn) });
  const remove = await this.context.request.delete(endpoint);
  assert.deepEqual([patch.status(), remove.status()], [403, 403]);
});

Then("I cannot directly read or change the private catalog while signed out", async function () {
  const isbn = "9780441172719";
  const endpoint = `${booksPath}/${isbn}`;
  const fixture = bookData("A signed-out change", isbn);
  const requests = [this.context.request.get(booksPath), this.context.request.get(endpoint),
    this.context.request.post(`${booksPath}/lookup`, { data: { isbn } }),
    this.context.request.post(booksPath, { data: fixture }), this.context.request.patch(endpoint, { data: fixture }),
    this.context.request.delete(endpoint)];
  for (const response of await Promise.all(requests)) assert.equal(response.status(), 401);
  assert.deepEqual(this.isbnProvider.requests, []);
});

Then("my former session cannot read the catalog", async function () {
  const response = await this.context.request.get(booksPath, { headers: { Cookie: this.previousSession } });
  assert.equal(response.status(), 401);
});

When("I try to save {string} with no publication year", async function (title) {
  await button(this.page, "Edit book").click();
  await field(this.page, "Title").fill(title);
  await field(this.page, "Publication year").fill("");
  await button(this.page, "Save changes").click();
});

Then("I see a publication year error and still have {string} entered", async function (title) {
  await this.page.getByRole("alert").filter({ hasText: "publication year" }).waitFor();
  await assertField(this.page, "Title", title);
});

When("I correct the publication year to {string} and save the changes", async function (year) {
  await field(this.page, "Publication year").fill(year);
  await button(this.page, "Save changes").click();
});

When("I cancel deletion of the book", async function () {
  await button(this.page, "Delete book").click();
  const dialog = this.page.getByRole("dialog", { name: "Delete book?" });
  await button(dialog, "Cancel").click();
  await dialog.waitFor({ state: "hidden" });
  await this.page.reload();
});

When("I confirm deletion of the book", async function () {
  await button(this.page, "Delete book").click();
  await button(this.page.getByRole("dialog", { name: "Delete book?" }), "Confirm deletion").click();
  await heading(this.page, "Catalog").waitFor();
});

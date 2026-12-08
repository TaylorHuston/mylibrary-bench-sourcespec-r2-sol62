import { Then, When } from "@cucumber/cucumber";
import assert from "node:assert/strict";

When("I request readiness without signing in", async function () {
  this.readiness = await this.page.goto("/health");
});

Then("the app and database are reported ready", async function () {
  assert.equal(this.readiness.status(), 200);
  assert.deepEqual(await this.readiness.json(), { status: "ok", db: "ok" });
});

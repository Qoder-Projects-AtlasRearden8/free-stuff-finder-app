import assert from "node:assert/strict";
import test from "node:test";
import { buildReport, checkUrl, classify, staleEntries } from "../scripts/check-links.js";

test("only missing pages count as dead", () => {
  assert.equal(classify(200), "ok");
  assert.equal(classify(404), "dead");
  assert.equal(classify(410), "dead");
  assert.equal(classify(403), "unsure");
  assert.equal(classify(503), "unsure");
});

test("entries older than the limit are stale", () => {
  const resources = [{ lastVerified: "2026-10-01" }, { lastVerified: "2026-12-01" }];
  assert.deepEqual(staleEntries(resources, "2026-12-19"), [resources[0]]);
});

test("a network failure is retried once and reported as unsure", async () => {
  let calls = 0;
  const result = await checkUrl("https://example.invalid/", async () => {
    calls += 1;
    throw new TypeError("fetch failed");
  });
  assert.equal(calls, 2);
  assert.equal(result.state, "unsure");
});

test("the report is empty when there is nothing to do", () => {
  assert.equal(buildReport([], [], []), "");
});

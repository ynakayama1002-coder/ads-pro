import test from "node:test";
import assert from "node:assert/strict";
import { takeRateLimit, _resetRateLimitsForTests } from "./rate-limit.js";

test("同じキーは上限まで通す", () => {
  _resetRateLimitsForTests();
  assert.equal(takeRateLimit("a", { limit: 2, windowMs: 60_000 }).ok, true);
  assert.equal(takeRateLimit("a", { limit: 2, windowMs: 60_000 }).ok, true);
  assert.equal(takeRateLimit("a", { limit: 2, windowMs: 60_000 }).ok, false);
});

test("別キーは独立して数える", () => {
  _resetRateLimitsForTests();
  assert.equal(takeRateLimit("x", { limit: 1, windowMs: 60_000 }).ok, true);
  assert.equal(takeRateLimit("y", { limit: 1, windowMs: 60_000 }).ok, true);
  assert.equal(takeRateLimit("x", { limit: 1, windowMs: 60_000 }).ok, false);
});

import assert from "node:assert/strict";
import test from "node:test";
import { isPlaceholderValue } from "./security-config.js";

test("rejects common placeholder values", () => {
  for (const value of ["REPLACE_ME", "replace-with-a-long-random-secret", "change-me", "your-secret", "placeholder"]) {
    assert.equal(isPlaceholderValue(value), true, `${value} should be rejected`);
  }
});

test("accepts non-placeholder configuration values", () => {
  assert.equal(isPlaceholderValue("unique-random-production-value"), false);
  assert.equal(isPlaceholderValue(""), false);
});

import assert from "node:assert/strict";
import test from "node:test";
import { generateTrackingNumber } from "./tracking-number.js";
import { trackingNumberSchema } from "./validation.js";

test("generated tracking numbers use the readable format and retry collisions", () => {
  const candidates = [];
  const trackingNumber = generateTrackingNumber((candidate) => {
    candidates.push(candidate);
    return candidates.length === 1;
  }, new Date("2026-06-01T12:00:00.000Z"));

  assert.equal(candidates.length, 2);
  assert.notEqual(candidates[0], trackingNumber);
  assert.match(trackingNumber, /^ST-2026-[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(trackingNumberSchema(trackingNumber), true);
});

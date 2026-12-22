import crypto from "node:crypto";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateTrackingNumber(isTaken, date = new Date()) {
  if (typeof isTaken !== "function") throw new TypeError("A tracking-number lookup is required.");
  let number;
  do {
    const suffix = Array.from(crypto.randomBytes(6), (byte) => alphabet[byte % alphabet.length]).join("");
    number = `ST-${date.getFullYear()}-${suffix}`;
  } while (isTaken(number));
  return number;
}

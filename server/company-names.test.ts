import assert from "node:assert/strict";
import test from "node:test";
import { getCompanyName } from "./company-names.js";

test("looks up company names without depending on ticker casing or whitespace", () => {
  assert.equal(getCompanyName(" Aapl "), "Apple Inc.");
});

test("returns no guessed company name for an unrecognized ticker", () => {
  assert.equal(getCompanyName("UNKNOWN"), undefined);
  assert.equal(getCompanyName("CONSTRUCTOR"), undefined);
});

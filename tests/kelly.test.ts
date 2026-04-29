import { describe, expect, test } from "bun:test";
import { impliedProbabilityFromDecimalOdds, kellyFraction } from "../src/core/kelly";

describe("kelly math", () => {
  test("computes implied probability from decimal odds", () => {
    expect(impliedProbabilityFromDecimalOdds(2)).toBe(0.5);
  });

  test("returns positive Kelly when edge exists", () => {
    const fraction = kellyFraction(0.6, 2.1);
    expect(fraction).toBeGreaterThan(0);
  });

  test("floors negative Kelly at zero", () => {
    const fraction = kellyFraction(0.45, 2.0);
    expect(fraction).toBe(0);
  });
});


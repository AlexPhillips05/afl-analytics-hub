import { describe, expect, test } from "vitest";

import { isPale } from "@/lib/color";

describe("isPale", () => {
  test("white clash colours are pale: they need an ink edge against chalk", () => {
    expect(isPale("#FFFFFF")).toBe(true);
  });

  test("yellows and golds are not: they hold against chalk on their own", () => {
    for (const colour of ["#FFD200", "#FFD100", "#FBBF15", "#F2A900"]) expect(isPale(colour)).toBe(false);
  });

  test("dark club colours are not pale", () => {
    expect(isPale("#000000")).toBe(false);
    expect(isPale("#1C3C63")).toBe(false);
  });
});

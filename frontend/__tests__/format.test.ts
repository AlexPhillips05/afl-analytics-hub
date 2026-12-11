import { expect, test } from "vitest";

import { capitalise, gameTime, longDate, percent, percentOneDp, signedBits, tipMarginText } from "@/lib/format";

test("percentages", () => {
  expect(percent(0.6151)).toBe("62%");
  expect(percent(0.5)).toBe("50%");
  expect(percentOneDp(0.7202)).toBe("72.0%");
});

test("tip margin reads from the tipped team's side", () => {
  expect(tipMarginText(9.11, true)).toBe("by 9 pts"); // Sydney (home) tipped
  expect(tipMarginText(-5.38, false)).toBe("by 5 pts"); // Brisbane (away) tipped
  expect(tipMarginText(1.2, true)).toBe("by 1 pt");
});

test("when tip and margin point different ways (coin flips), say so instead of a negative", () => {
  expect(tipMarginText(-1.38, true)).toBe("a point either way");
  expect(tipMarginText(0.3, true)).toBe("a point either way");
});

test("longDate writes a calendar date without shifting it by time zone", () => {
  expect(longDate("2026-09-26")).toBe("26 September 2026");
});

test("bits are signed with a true minus sign", () => {
  expect(signedBits(0.1658)).toBe("+0.17");
  expect(signedBits(-0.6999)).toBe("−0.70");
  expect(signedBits(-0.0049)).toBe("+0.00");
});

test("game time in a given zone, with its abbreviation", () => {
  const opener = "2027-03-17T08:30:00Z"; // Sydney v Geelong, 2027 Round 1
  expect(gameTime(opener, "Australia/Melbourne")).toBe("Wed 17 Mar · 7:30pm AEDT");
  expect(gameTime(opener, "Australia/Perth")).toBe("Wed 17 Mar · 4:30pm AWST");
  expect(gameTime("2026-09-26T04:30:00Z", "Australia/Melbourne")).toBe("Sat 26 Sept · 2:30pm AEST"); // 2026 GF
});

test("a projection run late in the evening in Perth is still that day in Perth", async () => {
  const { dayMonth } = await import("@/components/local-date");
  const tenPmPerth = "2026-12-09T14:02:00Z"; // 10:02pm AWST on 9 Dec = 1:02am AEDT on 10 Dec
  expect(dayMonth(tenPmPerth, "Australia/Perth")).toBe("9 Dec");
  expect(dayMonth(tenPmPerth, "Australia/Melbourne")).toBe("10 Dec");
});

test("capitalise starts a phrase with a capital: the tip marker's margin line", () => {
  expect(capitalise("by 9 pts")).toBe("By 9 pts");
  expect(capitalise("a point either way")).toBe("A point either way");
  expect(capitalise("")).toBe("");
});

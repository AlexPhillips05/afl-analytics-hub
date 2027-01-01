import { expect, test } from "vitest";

import { capitalise, gameTime, longDate, marginRangeText, percent, percentOneDp, predictedScore, signedBits, tipMarginText } from "@/lib/format";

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

test("a predicted score is always the printed margin apart", () => {
  expect(predictedScore(170, 14, true)).toEqual({ home: 92, away: 78 });
  expect(predictedScore(170, -14, false)).toEqual({ home: 78, away: 92 });   // away tipped: its score on the right
  for (let total = 140; total < 200; total += 0.7) {
    for (let margin = 0.5; margin < 90; margin += 3.3) {
      const s = predictedScore(total, -margin, false);
      if ("each" in s) throw new Error("expected two scores");
      expect(tipMarginText(-margin, false)).toMatch(new RegExp(`^by ${s.away - s.home} pts?$`));
      expect(Math.abs(s.home + s.away - total)).toBeLessThanOrEqual(1);
    }
  }
});

test("a near coin-flip has the same score each", () => {
  expect(predictedScore(170.4, 0.3, true)).toEqual({ each: 85 });
  expect(predictedScore(170.4, -1.2, true)).toEqual({ each: 85 });
});

test("the margin range reads from the other club to the tipped one", () => {
  expect(marginRangeText(14, 43, "Geelong", "Collingwood", true)).toBe("Collingwood by 29 and Geelong by 57");
  expect(marginRangeText(-14, 43, "Geelong", "Collingwood", false)).toBe("Collingwood by 29 and Geelong by 57");
  expect(marginRangeText(50, 43, "Geelong", "Collingwood", true)).toBe("Geelong by 7 and Geelong by 93");
  expect(marginRangeText(43, 43, "Geelong", "Collingwood", true)).toBe("a draw and Geelong by 86");
});

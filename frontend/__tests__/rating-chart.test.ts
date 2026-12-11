import { describe, expect, test } from "vitest";

import { labelStep, linear, linePath, nearest, niceStep, showSlotLabel, slotX, yAxis } from "@/lib/rating-chart";

describe("value axis", () => {
  test("nice steps are 1, 2 or 5 times a power of ten", () => {
    expect(niceStep(58.9)).toBe(20);
    expect(niceStep(460)).toBe(100);
    expect(niceStep(4)).toBe(1);
  });

  test("points: round ticks either side of the average, signed, with a true minus", () => {
    const axis = yAxis(1213.5, 1673.5, "points", 0.128);

    expect(axis.ticks.map((t) => t.label)).toEqual(["−40", "−20", "0", "+20", "+40"]);
    expect(axis.ticks[2].elo).toBe(1500);
    expect(axis.min).toBeCloseTo(1500 - 40 / 0.128);
    expect(axis.max).toBeCloseTo(1500 + 40 / 0.128);
  });

  test("Elo: round ticks in Elo", () => {
    expect(yAxis(1213.5, 1673.5, "elo", 0.128).ticks.map((t) => t.label)).toEqual(
      ["1200", "1300", "1400", "1500", "1600", "1700"]);
  });

  test("without a points scale the axis is in Elo even when points are asked for", () => {
    expect(yAxis(1213.5, 1673.5, "points", null).ticks.map((t) => t.label)).toEqual(
      ["1200", "1300", "1400", "1500", "1600", "1700"]);
  });

  test("the average is always on the axis", () => {
    expect(yAxis(1550, 1600, "elo", null).ticks[0].elo).toBe(1500);
  });
});

describe("plot geometry", () => {
  test("linear maps a domain onto a range, flipping when asked", () => {
    const y = linear(1400, 1600, 400, 0);
    expect(y(1400)).toBe(400);
    expect(y(1500)).toBe(200);
  });

  test("slots spread edge to edge; a single slot sits in the middle", () => {
    expect(slotX(0, 3, 40, 240)).toBe(40);
    expect(slotX(2, 3, 40, 240)).toBe(240);
    expect(slotX(0, 1, 40, 240)).toBe(140);
  });

  test("a line path through the points", () => {
    expect(linePath([{ x: 0, y: 10 }, { x: 5.25, y: 2 }])).toBe("M0.0 10.0 L5.3 2.0");
  });

  test("nearest point within the radius, or none", () => {
    const pts = [{ team: "A", slot: 0, x: 0, y: 0 }, { team: "B", slot: 1, x: 30, y: 0 }];
    expect(nearest(pts, 20, 2)?.team).toBe("B");
    expect(nearest(pts, 100, 100)).toBeNull();
  });

  test("every slot is labelled when there's room (a desktop chart); labels thin out on narrow ones", () => {
    expect(labelStep(31, 700)).toBe(1);
    expect(labelStep(31, 600)).toBe(1);
    expect(labelStep(31, 400)).toBe(2);
    expect(labelStep(31, 260)).toBe(3);
  });

  test("the last slot is always labelled; a stepped label too close to it is dropped", () => {
    expect([28, 29, 30].map((i) => showSlotLabel(i, 31, 2))).toEqual([true, false, true]);
    expect([28, 29].map((i) => showSlotLabel(i, 30, 2))).toEqual([false, true]);
    expect(showSlotLabel(0, 31, 2)).toBe(true);
    expect(showSlotLabel(1, 31, 2)).toBe(false);
  });
});

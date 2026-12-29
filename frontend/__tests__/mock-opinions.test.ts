import { expect, test } from "vitest";

import { LEAN, NOISE_LIMIT, opinions, random, spread } from "@/lib/mock/opinions";

import { draftOf } from "./mock-fixtures";

const { market } = draftOf();

test("the generator repeats for a seed and stays in [0, 1)", () => {
  const a = random(3), b = random(3), values = Array.from({ length: 200 }, () => a());
  expect(values).toEqual(Array.from({ length: 200 }, () => b()));
  expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
});

test("the same seed gives the same opinions; another seed or team doesn't", () => {
  expect(opinions(market, 3, 5)).toEqual(opinions(market, 3, 5));
  expect(opinions(market, 3, 5)[0]).not.toEqual(opinions(market, 3, 6)[0]);
  const [one, two] = opinions(market, 3, 5);
  expect(one).not.toEqual(two);
});

test("no score strays further than the noise limit and the lean allow", () => {
  for (const scores of opinions(market, 10, 9)) {
    market.forEach((p, i) => {
      const rank = i + 1, far = NOISE_LIMIT * spread(rank);
      expect(scores.get(p.id)!).toBeLessThanOrEqual((rank + far) * (1 + LEAN));
      expect(scores.get(p.id)!).toBeGreaterThanOrEqual(Math.min((rank - far) * (1 + LEAN), (rank - far) * (1 - LEAN)));
    });
  }
});

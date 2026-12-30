import { expect, test } from "vitest";

import { type Moment, soundFor } from "@/lib/mock/sound";

const at = (over: Partial<Moment> = {}): Moment =>
  ({ id: "a", picks: 4, starting: false, paused: false, yours: false, over: false, secondsLeft: null, ...over });

test("a new draft opens with the siren; Resume sounds it again; then it may be the user's turn", () => {
  const starting = at({ picks: 0, starting: true });
  expect(soundFor(null, starting)).toBe("start");
  expect(soundFor(at({ id: "old", over: true }), starting)).toBe("start");       // Draft again
  expect(soundFor(starting, starting)).toBeNull();
  expect(soundFor(starting, { ...starting, paused: true })).toBeNull();
  expect(soundFor({ ...starting, paused: true }, starting)).toBe("start");
  expect(soundFor(starting, at({ picks: 0 }))).toBeNull();
  expect(soundFor(starting, at({ picks: 0, yours: true }))).toBe("turn");
});

test("a pick, the user's turn and the end each have their own", () => {
  expect(soundFor(at(), at({ picks: 5 }))).toBe("pick");
  expect(soundFor(at(), at({ picks: 9, yours: true }))).toBe("turn");
  expect(soundFor(at(), at({ picks: 5, over: true }))).toBe("end");
});

test("the user's clock is heard for its last five seconds", () => {
  const clock = (a: number, b: number) => soundFor(at({ yours: true, secondsLeft: a }), at({ yours: true, secondsLeft: b }));
  expect(clock(7, 6)).toBeNull();
  expect(clock(6, 5)).toBe("clock");
  expect(clock(2, 1)).toBe("clock");
  expect(clock(1, 0)).toBeNull();
});

test("opening a saved draft, undo and no change are silent", () => {
  expect(soundFor(null, at())).toBeNull();
  expect(soundFor(at(), at({ picks: 1, yours: true }))).toBeNull();
  expect(soundFor(at(), at())).toBeNull();
});

"use client";

import { useEffect, useRef } from "react";

import { hush, loadSiren, type Moment, play, soundFor, unlock } from "@/lib/mock/sound";

/** Plays the draft's sounds while `on`. `now` is null while there is no draft to hear. */
export function useDraftSounds(now: Moment | null, on: boolean) {
  const before = useRef<Moment | null>(null);
  useEffect(() => {
    if (now === null) return;
    const sound = soundFor(before.current, now);
    before.current = now;
    if (sound !== null && on) play(sound);
  });

  useEffect(() => {
    if (!on) return;
    void loadSiren();
    const wake = () => void unlock().catch(() => {});
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    return () => {
      hush();
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
    };
  }, [on]);
}

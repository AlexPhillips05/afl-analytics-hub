import type { Metadata } from "next";
import Link from "@/components/link";

import { AboutHeader, Section } from "@/components/about-section";

export const metadata: Metadata = {
  title: "About the projected ladder",
  description: "How the projected ladder is simulated, and how its chances were tested against past seasons.",
};

export default function AboutLadderPage() {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-10 px-4 pt-8 pb-16 sm:px-8 sm:pt-12 lg:px-12">
      <AboutHeader title="About the projected ladder">
        Where each club is likely to finish, from playing out the rest of the season thousands of times with the
        model&apos;s tips.
      </AboutHeader>

      <Section id="how-the-ladder-is-projected" title="How the ladder is projected">
        <p>
          The projected ladder plays out every remaining home-and-away game 10,000 times. In each run, a game&apos;s
          winner is drawn using that game&apos;s tip (a 62% tip wins 62 times in 100), and its margin and score are
          drawn around the predicted margin, so percentage moves the way it does in a real season. Each run ends with
          a full ladder; across all 10,000, the page shows how often each club finished in each place.
        </p>
        <p>
          The table itself follows the real ladder: points, then percentage. Before the first game every club is
          level, so until then clubs are listed in projected order, by expected points and then expected percentage. Every column heading sorts the table; the dividers and rank stay with the real ladder.
        </p>
        <p>
          A rating is only the model&apos;s best guess, and early in a season it can be well off. So each run also
          allows for the model having misjudged each club: before the run starts, every club&apos;s strength is
          nudged up or down by a random amount and stays that way for the whole run. Some runs give a top club a
          bad year, the way real seasons sometimes do. The nudge is the same size all season, but it matters less as
          the season goes on: with fewer games left, even a misjudged club can only move a place or two. The projection
          is re-run every time the tips are updated.
        </p>
        <p>
          How big the nudges are was fitted by projecting the ladder at every round of 2010 to 2021 and checking it
          against how those seasons finished, then tested on 2022 to 2026, where it beat the fixed-strength
          projection, before being refitted on every season (2016 and 2020 are left out as unusual seasons). Without
          the nudges the projection was too sure of itself: before 2027 it put the five top-rated clubs at 94 to 98%
          to make the top 10, yet from 2010 to 2026 such clubs made it 87% of the time (65 of 75).
          Run back over those same seasons with the nudges, the projection gives them about 86%.
        </p>
      </Section>

      <Section id="finals-chances" title="Finals chances and the flag">
        <p>
          Every simulated season carries on into September. Its top 10 (top 8 before 2026) play the real finals draw, from
          the Wildcard round to the Grand Final, and the page counts how often each club gets to each week and how often it
          wins the flag. The{" "}
          <Link href="/ladder/chances" className="font-semibold underline">
            Season chances
          </Link>{" "}
          page shows how those chances moved after every round.
        </p>
        <p>
          Each final&apos;s win chance comes from the two clubs&apos; ratings, lineups and the ground. The club that finished
          higher hosts at its usual finals ground, which is the MCG for every Victorian club, and the Grand Final is at the
          MCG. A club that a run has nudged up or down keeps that nudge through the finals. Once finals start, games already
          played are fixed and the chances are worked out again each week.
        </p>
        <p>
          Run back over 15 past seasons (2010 to 2026, without 2016 and 2020), the eventual premier was given{" "}
          <strong>15%</strong>{" "}before the season on average, 20% around Round 15 and <strong>27%</strong>{" "}once the
          ladder was final; picking a club from a hat gives about 6%. Our favourite before finals won the flag in 8 of the 15.
          Across all those rounds, clubs given 10 to 20% won it 12% of the time and clubs given 30% or more won it 45%. Fifteen
          premiers is a small sample, so this shows the chances are sensible, not that they are exact.
        </p>
      </Section>

      <Section id="past-seasons" title="Past seasons">
        <p>
          From 2022, any season can be replayed round by round with the &ldquo;After round&rdquo; menu above the ladder: the table shows
          the ladder as it stood after that round and the projection made from it, with each club&apos;s actual finish
          beside it and each club&apos;s rating as it stood at that round. For 2022 to 2026 these projections are reconstructed: ratings are frozen at each round from a
          version of the model that never saw those seasons, and each game is adjusted for the team selections that
          could have been expected then, as live tips are: the teams that took the field in the next round, and for later games each
          player&apos;s chance of playing as it stood that round. From 2027 the ladder keeps each round&apos;s live projection exactly as it was
          shown.
        </p>
      </Section>

      <p className="text-sm">
        <Link href="/ladder" className="font-semibold underline">
          Back to the ladder
        </Link>
      </p>
    </main>
  );
}

// A stand-in for the API in the browser tests of the weekly trades, which need a season under way. Everything comes
// from the real API except the Classic squad board: that one is moved on to after Round 5, with made-up scores and
// prices for the rounds skipped. NONE OF ITS SCORES OR PRICE MOVES ARE REAL. It serves nothing but these tests.
//   node e2e/standin/classic-board.mjs 8099 8098     one board per port, so that desktop and phone don't share a round
//   GET /round            {"first": 6, "now": 6}: the round it starts at, and the one it is at
//   POST /round with 7    moves it on
import { createServer } from "node:http";

const API = process.env.STANDIN_API ?? "http://localhost:8000";
const BOARD = "/api/fantasy/classic/squad";
const FIRST = 6;                       // the first round left to play
const MOVE = 30;                       // the most a price moves in a round, in $000
const AHEAD = 6, RECENT = 4, SIDE = 23;

/** 0 to 1, the same for the same words. */
function chance(...words) {
  let h = 2166136261;
  for (const c of words.join(" ")) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}
const mean = (all) => (all.length ? all.reduce((t, n) => t + n, 0) / all.length : null);

/** The club that plays last in the round, with its team sheet out early: its two dearest players are left off. */
function sheetOf(real, k) {
  const starts = Object.entries(real.fixtures)
    .flatMap(([club, games]) => (games[k] ? [[club, Date.parse(games[k].start)]] : []));
  const [club] = starts.sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))[0];
  const men = real.players.filter((p) => p.team === club).sort((a, b) => b.price - a.price);
  const off = men.slice(0, 2).map((p) => p.player_id);
  const named = men.filter((p) => !off.includes(p.player_id))
    .sort((a, b) => (b.games[k]?.[0] ?? 0) - (a.games[k]?.[0] ?? 0)).slice(0, SIDE).map((p) => p.player_id);
  return { club, named: new Set(named) };
}

/** The real board as it would be with `now` the next round to play. */
function moveTo(real, first, now) {
  const k = real.rounds.indexOf(now);
  const gone = real.rounds.slice(0, k);
  const rounds = real.rounds.slice(k);
  const sheet = sheetOf(real, k);
  // Prices are AFL Fantasy's at `first`; before and after it they walk up to $30k a round.
  const move = (id, round) => Math.round((chance(id, round, "price") * 2 - 1) * MOVE) * 1000;
  const price = (p, round) => {
    let at = p.price;
    for (let r = first; r < round; r += 1) at += move(p.player_id, r);
    for (let r = round; r < first; r += 1) at -= move(p.player_id, r);
    return at;
  };
  const players = real.players.map((p) => {
    const id = p.player_id;
    const made = gone.map((round, i) => {
      const game = p.games[i];
      const played = game !== null && chance(id, round, "plays") < game[0];
      const scored = played ? Math.max(1, Math.round(game[1] + (chance(id, round, "score") * 2 - 1) * 35)) : null;
      return [price(p, round), price(p, round + 1) - price(p, round), game && game[1], scored, played ? 80 : null];
    });
    const past = [...(p.past ?? []), ...made];
    const scores = past.flatMap((r) => (r[3] === null ? [] : [r[3]])).reverse();
    const games = p.games.slice(k).map((g, i) =>
      (g && i === 0 && p.team === sheet.club ? [sheet.named.has(id) ? 1 : 0, g[1]] : g));
    return {
      ...p, price: price(p, now), last_change: k ? made.at(-1)[1] : p.last_change, games, past,
      recent: scores.slice(0, RECENT), season_avg: mean(scores) ?? p.season_avg,
      gains: p.gains.slice(0, rounds.length), gain: p.gains.slice(0, rounds.length).at(-1) ?? null,
    };
  });
  const clubs = (from, to) =>
    Object.fromEntries(Object.entries(real.fixtures).map(([c, all]) => [c, all.slice(from, to)]));
  const starts = Object.values(real.fixtures).flatMap((f) => f[k]?.start ?? []);
  const earlier = real.past?.fixtures ?? {};
  return {
    ...real, round: now - 1, old: false, rounds, trades: real.trades.slice(k),
    rules: { ...real.rules, bye_rounds: real.rules.bye_rounds.filter((r) => r >= now) },
    next_start: starts.sort((a, b) => Date.parse(a) - Date.parse(b))[0],
    avg_season: k ? real.season : real.avg_season,
    ahead: real.ahead === null ? null : rounds[Math.min(AHEAD, rounds.length) - 1],
    magic: k && real.magic_ahead.length ? real.magic_ahead[k - 1] : real.magic, magic_ahead: real.magic_ahead.slice(k),
    sheets: [sheet.club], fixtures: clubs(k), players,
    past: {
      rounds: [...(real.past?.rounds ?? []),
        ...gone.map((round) => ({ round, bye: real.rules.bye_rounds.includes(round), scored: true }))],
      fixtures: Object.fromEntries(Object.entries(clubs(0, k)).map(([c, all]) => [c, [...(earlier[c] ?? []), ...all]])),
    },
  };
}

const key = process.env.API_KEY;
const ask = (path) => fetch(API + path, key ? { headers: { "X-API-Key": key } } : {});
let board = null;                      // the real one, read once: a run sees the same figures throughout
async function real() {
  if (board) return board;
  const reply = await ask(BOARD);
  if (!reply.ok) throw new Error(`${API}${BOARD} returned ${reply.status}`);
  return (board = await reply.json());
}

function serve(port) {
  let now = null;
  return createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    };
    try {
      const { pathname } = new URL(req.url, "http://standin");
      if (pathname === "/round" || pathname === BOARD) {
        const from = await real();
        // Later in the season the real board is already past Round 5.
        const first = Math.max(FIRST, from.rounds[0] ?? Infinity);
        if (!from.rounds.includes(first + 1)) throw new Error("Too few rounds left this season to test trades.");
        now ??= first;
        if (pathname === BOARD) return send(200, moveTo(from, first, now));
        if (req.method === "POST") {
          let text = "";
          for await (const part of req) text += part;
          const to = Number(text);
          if (!from.rounds.includes(to) || to < first) return send(400, { detail: `No such round: ${text}` });
          now = to;
        }
        return send(200, { first, now });
      }
      if (req.method !== "GET") return send(405, { detail: "Only reads are passed on" });
      const reply = await ask(req.url);
      res.writeHead(reply.status, { "Content-Type": reply.headers.get("content-type") ?? "application/json" });
      res.end(Buffer.from(await reply.arrayBuffer()));
    } catch (e) {
      console.error(String(e));
      send(502, { detail: String(e) });
    }
  }).listen(port, "127.0.0.1");
}

for (const port of process.argv.slice(2)) serve(Number(port));

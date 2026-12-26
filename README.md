# BotArena — 8 bots, 60-order seat-swapped duels, 280-duel league, seed+hash replay

![make.fun competition](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)
![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/israeladewumi/botarena-makefun/rank.svg)
![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/israeladewumi/botarena-makefun/reward.svg)

[![make.fun bounty](https://img.shields.io/badge/make.fun-BotArena%20bounty-ff5a5f)](https://make.fun/c/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![MIT license](https://img.shields.io/badge/license-MIT-00a896)](./LICENSE)
[![israeladewumi/botarena-makefun](https://img.shields.io/badge/GitHub-israeladewumi%2Fbotarena--makefun-17233b)](https://github.com/israeladewumi/botarena-makefun)

A complete static browser app where autonomous bot strategies compete in
replayable sealed-bid delivery duels: **8 deterministic built-in bots**,
**30 orders played twice with seats swapped (60 orders per duel)**, a
**280-duel round-robin league** (560 legs, 16,800 orders over 10 seeds),
version comparison on identical tasks (24 duels each, 1,440 orders compared),
a "what bid would have flipped this order?" counterfactual on every order,
and seed + duel-log-hash replay with an on-screen determinism proof
(the seed is re-run twice and all 60 orders compared).

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders** per leg. Each order needs **1–5
  capacity units** and pays at most **8–28 points** (the price ceiling).
- Each bot starts each leg with **24 capacity units**. Cost is **3 points per
  capacity unit**.
- On every order both bots submit one hidden integer bid, or pass. A bid is
  valid only if it is **above cost**, **at or below the ceiling**, and the bot
  has enough capacity left.
- The **lowest valid bid wins**. Equal bids go to the fixed seat priority
  (**Seat 1**, shown in the UI and named in every replay reason). No valid bid
  means the order goes to nobody.
- The winner spends the capacity and earns **bid − cost**.
- The same 30 orders are played **twice with the seats swapped**, fresh 24
  capacity each leg. Higher combined total wins; equal totals are a draw.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play order by order
   with both sealed bids, the winner, capacity left (24-segment bars) and
   running score visible; play, pause, step forward and back, or click any
   order chip in either leg.
2. **Replay** — open any finished duel from its seed and step through all 60
   orders; every order shows *why* it was won or lost, including explicit
   seat-priority tie-breaks. Seed and short duel-log hash are shown large.
3. **Leaderboard** — round-robin of all 8 bots (each pair, both seat orders,
   10 league seeds = 280 duels) with wins/draws/losses, league points
   (3/1/0), average score, score diff, orders won, last-5 form, plus a
   head-to-head matrix and the full bot catalog.
4. **Compare versions** — run version X and version Y against the same three
   opponents (Sprint, Marge, Sniper) on the same eight seeds (24 duels each);
   see the total difference and the orders where the result changed, biggest
   swing first.
5. **Developer** — the bot interface, a worked example bot, and JSON
   export/import of a full duel log with hash verification and seed replay.

Built-in bots: **Sprint** (cost+1 volume), **Marge** (margin, passes thin
orders), **Taktik** (adapts to capacity/orders left), **Taktik-2** (guarded undercut of the
predicted opponent bid, only at a fat margin), **Zufall-fix** (seeded pseudo-random),
**Sniper** (fat margin per unit only), **Wall** (refuses big low loads),
**Tempo** (front-loads, then guards capacity).

## Determinism

Orders come from the seed alone; each bot's random stream is seeded by
seed + leg + seat + bot id. No clock, no network, no `Math.random`. The same
seed and the same two bots always produce exactly the same duel log, and the
replay screen shows the seed and a short hash of that log. The hash covers
every bid and every tie-break reason, so changing one order changes the hash.

## How to open the app

No build step and no network. Serve the `game/` folder with any static HTTP
server (Chrome does not load ES modules from a double-clicked file), then open
it in desktop Chrome:

```sh
cd game
python3 -m http.server 8080
# open http://localhost:8080
```

Deep links stage any screen, e.g.
`?screen=replay&a=taktik2&b=marge&seed=251&step=31`.

## Bot interface

A bot is a JavaScript function (or module) that receives the visible state of
one order and returns an integer bid, or `null` to pass:

```js
export const myBot = {
  id: 'my-bot', name: 'My Bot',
  bid(state, rng) {
    if (state.capacityLeft < state.size) return null; // cannot carry it
    const marginRoom = state.ceiling - state.cost;
    if (marginRoom < 3) return null;                  // too thin, pass
    return state.cost + 2;                            // keen but profitable
  },
};
```

`state` is `{ orderIndex, ordersLeft, size, ceiling, cost, capacityLeft,
score, seat, history }`, where `history` holds the revealed past orders
(`size, ceiling, myBid, oppBid, iWon`). `rng()` is a seeded random stream in
`[0, 1)` — use it instead of `Math.random` so your bot stays replayable.
A bid counts only when `cost < bid <= ceiling` and `capacityLeft >= size`.

## How to add a bot

1. Add your bot object to `game/src/builtin-bots.js` (id, name, colour,
   glyph, tagline, `bid(state, rng)`), or keep it in its own module and call
   `registerBot(BUILTIN_BOTS, myBot)` from `game/src/bot-interface.js`.
2. Reload the app: your bot appears in every picker, the round-robin league
   and version comparison automatically.
3. Use **Compare versions** against your previous version on identical seeds
   to see exactly which orders your change flipped, then **Export** a duel
   log from the Developer screen to share a replayable proof.

## Entry program

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to `/output` and writes `dossier.json` with the vendored make.fun library, as
the kit requires. Locally: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

## License

MIT — see [LICENSE](./LICENSE).

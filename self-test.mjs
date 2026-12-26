// BotArena self-test: rules fidelity, determinism, league and comparison
// numbers, counterfactual and replay proof. Run: node self-test.mjs
import { readFileSync } from 'node:fs';
import { playDuel, duelTimeline, ordersForSeed } from './game/src/duel-engine.js';
import { BUILTIN_BOTS, botById } from './game/src/builtin-bots.js';
import { roundRobinLeaderboard, compareVersions, LEAGUE_SEEDS, COMPARE_SEEDS } from './game/src/league-and-compare.js';
import { whatBidWouldHaveFlippedThisOrder, verifySeedReplayTwiceIdenticalHash } from './game/src/counterfactual-and-replay-proof.js';
import { exportDuelLogJson, importDuelLogJson, verifyImportedLog } from './game/src/duel-log-export-import.js';

let checks = 0;
function assert(condition, label) {
  checks++;
  if (!condition) throw new Error(`FAIL: ${label}`);
  console.log(`ok ${checks} - ${label}`);
}
const title = readFileSync(new URL('./game/index.html', import.meta.url), 'utf8');
assert(BUILTIN_BOTS.length === 8 && title.includes('8 bots'), 'title: 8 bots');
assert(title.includes('60-order'), 'title: 60-order duels');
const league = roundRobinLeaderboard(BUILTIN_BOTS);
assert(league.duels === 280 && title.includes('280-duel'), 'title: 280-duel league');
assert(league.legs === 560 && league.orders === 16800, 'league: 560 legs, 16,800 orders');
assert(LEAGUE_SEEDS.length === 10 && league.rows.every((r) => r.played === 70), 'league: 10 seeds, 70 played each');
assert(league.rows[0].bot.id === 'taktik2' && league.rows[0].leaguePoints === 198, 'league: Taktik-2 tops on 198 pts');
let violations = 0;
for (let seed = 1; seed <= 50; seed++) {
  if (ordersForSeed(seed).length !== 30) violations++;
  for (const a of BUILTIN_BOTS) for (const b of BUILTIN_BOTS) {
    if (a === b) continue;
    const log = playDuel(seed, a, b);
    if (log.legs[0].rows.length !== 30 || log.legs[1].rows.length !== 30) violations++;
    for (const leg of log.legs) for (const r of leg.rows) {
      if (r.size < 1 || r.size > 5 || r.ceiling < 8 || r.ceiling > 28 || r.cost !== r.size * 3) violations++;
      if (r.winnerSeat === 1 && !(r.seat1Valid && (!r.seat2Valid || r.seat1Bid <= r.seat2Bid))) violations++;
      if (r.winnerSeat === 2 && !(r.seat2Valid && (!r.seat1Valid || r.seat2Bid < r.seat1Bid))) violations++;
      if (r.winnerSeat === 0 && (r.seat1Valid || r.seat2Valid)) violations++;
      if (r.seat1CapacityAfter < 0 || r.seat2CapacityAfter < 0) violations++;
    }
  }
}
assert(violations === 0, 'rules sweep: 50 seeds x 56 pairs, 0 violations');
const log = playDuel('251', botById('taktik2'), botById('marge'));
assert(log.hash === '2d658265' && log.totalA === 194 && log.totalB === 174, 'cover duel seed 251: hash and final');
const proof = verifySeedReplayTwiceIdenticalHash('251', botById('taktik2'), botById('marge'));
assert(proof.identical && proof.ordersIdentical === 60, 'replay proof: 60/60 orders identical');
const timeline = duelTimeline(log);
const flip = whatBidWouldHaveFlippedThisOrder(timeline[43]);
assert(flip.flipBid === 13 && flip.flipEarned === 7, 'counterfactual order 44: bid 13 flips it for +7');
const tieFlip = whatBidWouldHaveFlippedThisOrder(timeline[30]);
assert(timeline[30].seat1Bid === 18 && timeline[30].seat2Bid === 18 && tieFlip.flipBid === 17,
  'tie-break order 31: tied at 18, Seat 2 needed 17');
const imported = importDuelLogJson(exportDuelLogJson(log));
assert(verifyImportedLog(imported, botById('taktik2'), botById('marge')).ok, 'log export/import + seed replay verifies');
const cmp = compareVersions(botById('taktik'), botById('taktik2'),
  ['sprint', 'marge', 'sniper'].map(botById));
assert(COMPARE_SEEDS.length === 8 && cmp.duelsEach === 24, 'compare: 8 seeds, 24 duels each');
assert(cmp.totalX === 3170 && cmp.totalY === 3312 && cmp.diff === 142, 'compare: Taktik-2 +142 over Taktik');
assert(cmp.changedOrders.length === 221, 'compare: 221 of 1,440 orders changed');
console.log(`\nAll ${checks} checks passed.`);

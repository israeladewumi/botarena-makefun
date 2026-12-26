// Round-robin leaderboard and version comparison, both driven by the real engine.
// League: every pair of built-in bots duels on each league seed; a duel already
// plays both seat orders (two legs), so no seat is an advantage. 3/1/0 league points.
import { playDuel } from './duel-engine.js';

export const LEAGUE_SEEDS = [101, 202, 303, 404, 505, 606, 707, 808, 909, 1010]; // 10 seeds x 28 pairs = 280 duels
export const COMPARE_SEEDS = [11, 22, 33, 44, 55, 66, 77, 88]; // 8 seeds x 3 opponents = 24 duels each

export function roundRobinLeaderboard(bots, seeds = LEAGUE_SEEDS) {
  const table = new Map(bots.map((bot) => [bot.id, {
    bot, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, scoreFor: 0, scoreAgainst: 0, ordersWon: 0, form: [], // W/D/L in the order duels were played
  }]));
  const matrix = {}; // matrix[a][b] = league points a took from b across the seeds
  let duels = 0;

  for (const a of bots) {
    matrix[a.id] = matrix[a.id] || {};
    for (const b of bots) if (a.id !== b.id) matrix[a.id][b.id] = 0;
  }
  // Seed rounds outer, pairs inner: a bot's form reads chronologically by round.
  for (const seed of seeds) {
    for (let i = 0; i < bots.length; i++) {
      for (let j = i + 1; j < bots.length; j++) {
        const a = bots[i];
        const b = bots[j];
        {
        const log = playDuel(seed, a, b);
        duels += 1;
        const rowA = table.get(a.id);
        const rowB = table.get(b.id);
        rowA.played += 1; rowB.played += 1;
        rowA.scoreFor += log.totalA; rowA.scoreAgainst += log.totalB;
        rowB.scoreFor += log.totalB; rowB.scoreAgainst += log.totalA;
        rowA.ordersWon += log.legs[0].seat1Won + log.legs[1].seat2Won;
        rowB.ordersWon += log.legs[0].seat2Won + log.legs[1].seat1Won;
        if (log.winner === a.id) {
          rowA.wins += 1; rowB.losses += 1; rowA.leaguePoints += 3; matrix[a.id][b.id] += 3;
          rowA.form.push('W'); rowB.form.push('L');
        } else if (log.winner === b.id) {
          rowB.wins += 1; rowA.losses += 1; rowB.leaguePoints += 3; matrix[b.id][a.id] += 3;
          rowA.form.push('L'); rowB.form.push('W');
        } else {
          rowA.draws += 1; rowB.draws += 1;
          rowA.leaguePoints += 1; rowB.leaguePoints += 1;
          matrix[a.id][b.id] += 1; matrix[b.id][a.id] += 1;
          rowA.form.push('D'); rowB.form.push('D');
        }
        }
      }
    }
  }

  const rows = [...table.values()]
    .map((row) => ({ ...row, avgScore: row.scoreFor / row.played, diff: row.scoreFor - row.scoreAgainst }))
    .sort((x, y) => y.leaguePoints - x.leaguePoints || y.diff - x.diff || y.avgScore - x.avgScore);
  return { rows, matrix, duels, seeds, legs: duels * 2, orders: duels * 60 };
}

// Version comparison: X and Y face the same 3 opponents on the same seeds.
// Reports the score difference and every order whose result changed between versions.
export function compareVersions(botX, botY, opponents, seeds = COMPARE_SEEDS) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let winsX = 0;
  let winsY = 0;

  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let oppScoreVsX = 0;
    let oppScoreVsY = 0;
    for (const seed of seeds) {
      const logX = playDuel(seed, botX, opponent);
      const logY = playDuel(seed, botY, opponent);
      scoreX += logX.totalA; oppScoreVsX += logX.totalB;
      scoreY += logY.totalA; oppScoreVsY += logY.totalB;
      if (logX.winner === botX.id) winsX += 1;
      if (logY.winner === botY.id) winsY += 1;
      // Order-by-order diff: same seed, same leg, same order, same opponent.
      for (let leg = 0; leg < 2; leg++) {
        for (let o = 0; o < 30; o++) {
          const rx = logX.legs[leg].rows[o];
          const ry = logY.legs[leg].rows[o];
          const xWon = rx.winnerBot === botX.id;
          const yWon = ry.winnerBot === botY.id;
          const xBid = leg === 0 ? rx.seat1Bid : rx.seat2Bid;
          const yBid = leg === 0 ? ry.seat1Bid : ry.seat2Bid;
          if (xWon !== yWon || (xWon && rx.earned !== ry.earned)) {
            changedOrders.push({
              opponent: opponent.id, seed, leg: leg + 1, order: o + 1,
              size: rx.size, ceiling: rx.ceiling, cost: rx.cost,
              xBid, yBid, xWon, yWon,
              xEarned: xWon ? rx.earned : 0, yEarned: yWon ? ry.earned : 0,
              swing: (yWon ? ry.earned : 0) - (xWon ? rx.earned : 0),
            });
          }
        }
      }
    }
    totalX += scoreX;
    totalY += scoreY;
    perOpponent.push({
      opponent, scoreX, scoreY, diff: scoreY - scoreX,
      oppScoreVsX, oppScoreVsY, duels: seeds.length,
    });
  }

  changedOrders.sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing));
  return {
    botX, botY, opponents, seeds, perOpponent, changedOrders,
    totalX, totalY, diff: totalY - totalX, winsX, winsY,
    duelsEach: opponents.length * seeds.length,
  };
}

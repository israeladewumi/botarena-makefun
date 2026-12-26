// Counterfactuals and replay proof, both computed from the real engine.
// whatBidWouldHaveFlippedThisOrder answers the developer's first question after
// a loss: exactly what sealed bid would have taken this order instead?
// verifySeedReplayTwiceIdenticalHash re-runs a duel from its seed twice and
// compares every order, so the replay screen can show determinism, not claim it.
import { playDuel, duelTimeline } from './duel-engine.js';

// For one revealed order row, work out the bid that would have flipped it.
// Seat 1 holds the fixed tie priority, so a Seat 1 loser only needed to tie
// the winning bid, while a Seat 2 loser needed to beat it by one. The flip
// bid still has to be legal: above cost, at or below the ceiling, and the
// bot must have held enough capacity before the order.
export function whatBidWouldHaveFlippedThisOrder(row) {
  const seatBid = [row.seat1Bid, row.seat2Bid];
  const seatValid = [row.seat1Valid, row.seat2Valid];
  const capacityBefore = [
    row.seat1CapacityAfter + (row.winnerSeat === 1 ? row.size : 0),
    row.seat2CapacityAfter + (row.winnerSeat === 2 ? row.size : 0),
  ];
  if (row.winnerSeat === 0) {
    // Nobody won: the cheapest legal bid would have taken the whole order.
    const flipBid = row.cost + 1;
    const seat = capacityBefore[0] >= row.size ? 1 : capacityBefore[1] >= row.size ? 2 : 0;
    return {
      flipSeat: seat,
      flipBid: seat ? flipBid : null,
      flipEarned: seat ? flipBid - row.cost : 0,
      possible: seat > 0 && flipBid <= row.ceiling,
      reason: seat
        ? `either bot takes it with any legal bid; cheapest is ${flipBid} (cost ${row.cost} + 1)`
        : 'neither bot held enough capacity to carry this order',
    };
  }
  const loserSeat = row.winnerSeat === 1 ? 2 : 1;
  const winnerBid = seatBid[row.winnerSeat - 1];
  const flipBid = loserSeat === 1 ? winnerBid : winnerBid - 1;
  const legal = flipBid > row.cost && flipBid <= row.ceiling
    && capacityBefore[loserSeat - 1] >= row.size;
  const tieNote = loserSeat === 1
    ? 'tying is enough: Seat 1 holds the tie priority'
    : 'Seat 2 must beat the winning bid outright, a tie loses';
  return {
    flipSeat: loserSeat,
    flipBid: legal ? flipBid : null,
    flipEarned: legal ? flipBid - row.cost : 0,
    possible: legal,
    reason: legal
      ? `${tieNote}; that bid earns ${flipBid} - cost ${row.cost} = +${flipBid - row.cost} pts`
      : flipBid <= row.cost
        ? `no legal flip: beating ${winnerBid} means bidding ${flipBid}, which is not above cost ${row.cost}`
        : `no legal flip: Seat ${loserSeat} held only ${capacityBefore[loserSeat - 1]} capacity for a ${row.size}-unit order`,
    loserBid: seatBid[loserSeat - 1],
    loserWasValid: seatValid[loserSeat - 1],
    winnerBid,
  };
}

// Re-run the duel from its seed twice and compare all 60 orders and the hash.
// Returns the proof the replay screen prints: both hashes and the match count.
export function verifySeedReplayTwiceIdenticalHash(seed, botA, botB) {
  const first = playDuel(seed, botA, botB);
  const second = playDuel(seed, botA, botB);
  const firstRows = duelTimeline(first);
  const secondRows = duelTimeline(second);
  let ordersIdentical = 0;
  for (let i = 0; i < firstRows.length; i++) {
    if (JSON.stringify(firstRows[i]) === JSON.stringify(secondRows[i])) ordersIdentical++;
  }
  return {
    seed: String(seed),
    firstHash: first.hash,
    secondHash: second.hash,
    ordersIdentical,
    ordersTotal: firstRows.length,
    identical: first.hash === second.hash && ordersIdentical === firstRows.length,
  };
}

// Momentum over the revealed orders: who took each of the last N, oldest first.
export function recentOrderMomentum(timeline, step, botAId, botBId, count = 10) {
  return timeline.slice(Math.max(0, step - count), step).map((row) => (
    row.winnerBot === botAId ? 'A' : row.winnerBot === botBId ? 'B' : '-'
  ));
}

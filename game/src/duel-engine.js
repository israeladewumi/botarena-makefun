// BotArena duel engine: sealed-bid delivery orders, played twice with seats swapped.
// Rules (brief, verbatim in effect): 30 orders, size 1-5, price ceiling 8-28 points,
// each bot starts each leg with 24 capacity, cost is 3 points per capacity unit,
// a bid is valid only above cost and at or below the ceiling with capacity to cover it,
// the lowest valid bid wins, equal bids go to the fixed seat priority (Seat 1),
// the winner spends the capacity and earns bid minus cost, no valid bid = nobody wins.

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 1; // Seat 1 wins every tied bid, in both legs. Shown in the UI.

// Deterministic string seed -> 32-bit state (xmur3-style), then mulberry32 stream.
export function seedToState(seed) {
  let h = 1779033703 ^ String(seed).length;
  const text = String(seed);
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

export function makeRng(seed) {
  let state = seedToState(seed);
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 delivery orders of a seed: identical for both legs and for every replay.
export function ordersForSeed(seed) {
  const rng = makeRng(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const size = 1 + Math.floor(rng() * 5); // 1..5 capacity units
    const ceiling = 8 + Math.floor(rng() * 21); // 8..28 points
    orders.push({ index: i + 1, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

// Why a submitted bid did or did not count. Pass is null; anything else must be an integer.
export function judgeBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not an integer bid' };
  if (capacityLeft < order.size) return { valid: false, reason: `only ${capacityLeft} capacity left, order needs ${order.size}` };
  if (bid <= order.cost) return { valid: false, reason: `bid ${bid} is not above cost ${order.cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `bid ${bid} is above ceiling ${order.ceiling}` };
  return { valid: true, reason: 'valid' };
}

// One leg: seat1Bot holds the tie priority, seat2Bot does not. Both start on 24 capacity.
export function playLeg(seed, seat1Bot, seat2Bot, legNumber) {
  const orders = ordersForSeed(seed);
  const sides = [
    { bot: seat1Bot, seat: 1, capacityLeft: START_CAPACITY, score: 0, won: 0, history: [] },
    { bot: seat2Bot, seat: 2, capacityLeft: START_CAPACITY, score: 0, won: 0, history: [] },
  ];
  // Each bot gets its own seeded stream, so Zufall-fix is random-looking yet replayable.
  const rngs = sides.map((side) => makeRng(`bot:${seed}:leg${legNumber}:seat${side.seat}:${side.bot.id}`));
  const rows = [];

  for (const order of orders) {
    const bids = sides.map((side, i) => {
      const state = {
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_LEG - order.index + 1,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        capacityLeft: side.capacityLeft,
        score: side.score,
        seat: side.seat,
        history: side.history.slice(),
      };
      const raw = side.bot.bid(state, rngs[i]);
      return raw === undefined ? null : raw;
    });

    const judged = bids.map((bid, i) => judgeBid(bid, order, sides[i].capacityLeft));
    let winnerSeat = 0;
    let why = '';
    if (judged[0].valid && judged[1].valid) {
      if (bids[0] < bids[1]) { winnerSeat = 1; why = `Seat 1 bid lower (${bids[0]} < ${bids[1]}), lowest valid bid wins`; }
      else if (bids[1] < bids[0]) { winnerSeat = 2; why = `Seat 2 bid lower (${bids[1]} < ${bids[0]}), lowest valid bid wins`; }
      else { winnerSeat = SEAT_PRIORITY; why = `tied at ${bids[0]} — fixed seat priority gives it to Seat ${SEAT_PRIORITY}`; }
    } else if (judged[0].valid || judged[1].valid) {
      winnerSeat = judged[0].valid ? 1 : 2;
      const loser = winnerSeat === 1 ? 2 : 1;
      why = `only Seat ${winnerSeat} bid valid; Seat ${loser} ${judged[loser - 1].reason}`;
    } else {
      why = `no valid bid (Seat 1 ${judged[0].reason}; Seat 2 ${judged[1].reason}) — order goes to nobody`;
    }

    let earned = 0;
    if (winnerSeat > 0) {
      const side = sides[winnerSeat - 1];
      earned = bids[winnerSeat - 1] - order.cost;
      side.capacityLeft -= order.size;
      side.score += earned;
      side.won += 1;
    }

    const row = {
      leg: legNumber,
      order: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      seat1Bot: seat1Bot.id,
      seat2Bot: seat2Bot.id,
      seat1Bid: bids[0],
      seat2Bid: bids[1],
      seat1Valid: judged[0].valid,
      seat2Valid: judged[1].valid,
      winnerSeat,
      winnerBot: winnerSeat === 1 ? seat1Bot.id : winnerSeat === 2 ? seat2Bot.id : null,
      earned,
      why,
      seat1CapacityAfter: sides[0].capacityLeft,
      seat2CapacityAfter: sides[1].capacityLeft,
      seat1ScoreAfter: sides[0].score,
      seat2ScoreAfter: sides[1].score,
    };
    rows.push(row);
    sides.forEach((side, i) => {
      side.history.push({
        order: order.index, size: order.size, ceiling: order.ceiling,
        myBid: bids[i], oppBid: bids[1 - i], iWon: winnerSeat === i + 1,
      });
    });
  }

  return {
    leg: legNumber,
    seat1Bot: seat1Bot.id,
    seat2Bot: seat2Bot.id,
    rows,
    seat1Score: sides[0].score,
    seat2Score: sides[1].score,
    seat1Won: sides[0].won,
    seat2Won: sides[1].won,
    seat1CapacityLeft: sides[0].capacityLeft,
    seat2CapacityLeft: sides[1].capacityLeft,
  };
}

// A duel: the same 30 orders twice, seats swapped, fresh 24 capacity each leg.
// Higher combined total wins the duel; equal totals are a draw.
export function playDuel(seed, botA, botB) {
  const leg1 = playLeg(seed, botA, botB, 1); // A in Seat 1 (tie priority)
  const leg2 = playLeg(seed, botB, botA, 2); // B in Seat 1, A in Seat 2
  const totalA = leg1.seat1Score + leg2.seat2Score;
  const totalB = leg1.seat2Score + leg2.seat1Score;
  const log = {
    game: 'botarena-sealed-bid-v1',
    seed: String(seed),
    botA: botA.id,
    botB: botB.id,
    seatPriority: SEAT_PRIORITY,
    ordersPerLeg: ORDERS_PER_LEG,
    startCapacity: START_CAPACITY,
    costPerUnit: COST_PER_UNIT,
    legs: [leg1, leg2],
    totalA,
    totalB,
    winner: totalA > totalB ? botA.id : totalB > totalA ? botB.id : null, // null = draw
  };
  log.hash = hashDuelLog(log);
  return log;
}

// Short readable hash of the whole duel log (FNV-1a over its canonical JSON).
// The tie-break reason is part of every row, so a seat-priority flip changes the hash.
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = canonicalJson(rest);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

// Flatten both legs into one 60-step timeline for arena play and replay stepping.
export function duelTimeline(log) {
  const steps = [];
  for (const leg of log.legs) {
    for (const row of leg.rows) steps.push(row);
  }
  return steps;
}

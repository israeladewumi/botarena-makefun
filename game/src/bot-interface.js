// Developer interface: a bot is a JavaScript function that receives the visible
// state of one order and returns an integer bid, or null to pass.
//   bid(state, rng) -> integer | null
// state = { orderIndex, ordersLeft, size, ceiling, cost, capacityLeft, score, seat, history }
// rng   = seeded random stream for this bot in this leg (deterministic per seed)
// A bid counts only when cost < bid <= ceiling and capacityLeft >= size.

export const BOT_INTERFACE_FIELDS = [
  ['state.orderIndex', '1..30, which order of the leg this is'],
  ['state.ordersLeft', 'orders remaining including this one'],
  ['state.size', 'capacity units this order needs (1..5)'],
  ['state.ceiling', 'price ceiling in points (8..28); bid at or below it'],
  ['state.cost', 'your cost: size x 3 points; bid strictly above it'],
  ['state.capacityLeft', 'your remaining capacity (starts at 24 each leg)'],
  ['state.score', 'your running score in this leg'],
  ['state.seat', '1 or 2; Seat 1 holds the fixed tie priority'],
  ['state.history', 'revealed past orders: size, ceiling, myBid, oppBid, iWon'],
  ['rng()', 'seeded random in [0,1); same seed = same stream'],
  ['return', 'integer bid, or null to pass'],
];

export const EXAMPLE_BOT_SOURCE = `export const myBot = {
  id: 'my-bot', name: 'My Bot',
  bid(state, rng) {
    if (state.capacityLeft < state.size) return null; // cannot carry it
    const marginRoom = state.ceiling - state.cost;
    if (marginRoom < 3) return null;                  // too thin, pass
    return state.cost + 2;                            // keen but profitable
  },
};`;

// Register a developer bot so it appears in every picker, league and comparison.
export function registerBot(registry, bot) {
  if (!bot || typeof bot.bid !== 'function') {
    throw new Error('A bot needs a bid(state, rng) function.');
  }
  if (!bot.id || !bot.name) throw new Error('A bot needs an id and a name.');
  const entry = { colour: '#334155', glyph: bot.name.slice(0, 2).toUpperCase(), tagline: 'Developer bot.', ...bot };
  const existing = registry.findIndex((b) => b.id === entry.id);
  if (existing >= 0) registry[existing] = entry;
  else registry.push(entry);
  return entry;
}

// Dry-run a bot function against one visible state before entering it in a duel.
export function testBotBid(bot, state) {
  const bid = bot.bid(state, () => 0.5);
  const valid = Number.isInteger(bid) && bid > state.cost && bid <= state.ceiling
    && state.capacityLeft >= state.size;
  return { bid: bid ?? null, valid, passes: bid === null || bid === undefined };
}

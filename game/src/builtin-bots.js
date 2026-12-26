// The 8 built-in deterministic bots. Every bot is a plain function:
// bid(visibleState, seededRng) -> integer bid, or null to pass.
// Same seed + same bots always produce the same bids, so every duel replays exactly.

function clampBid(want, state) {
  // Keep a wanted bid inside the valid window (cost, ceiling], or pass if none exists.
  if (state.capacityLeft < state.size) return null;
  const low = state.cost + 1;
  if (low > state.ceiling) return null;
  return Math.max(low, Math.min(state.ceiling, Math.round(want)));
}

export const BOT_SPRINT = {
  id: 'sprint', name: 'Sprint', colour: '#ff5a5f', glyph: 'SP',
  tagline: 'Bids cost+2 on everything it can carry — wins volume, thin margin.',
  bid(state) {
    return clampBid(state.cost + 2, state);
  },
};

export const BOT_MARGE = {
  id: 'marge', name: 'Marge', colour: '#7c4dff', glyph: 'MA',
  tagline: 'Bids near the ceiling and passes thin orders — margin over volume.',
  bid(state) {
    if (state.ceiling - state.cost < 5) return null;
    return clampBid(Math.max(state.cost + 5, state.ceiling - 2), state);
  },
};

export const BOT_TAKTIK = {
  id: 'taktik', name: 'Taktik', colour: '#00a896', glyph: 'TA',
  tagline: 'Adapts margin to remaining capacity and orders left — scarce capacity bids dear.',
  bid(state) {
    const scarcity = state.capacityLeft / Math.max(1, state.ordersLeft); // units per order left
    const marginRoom = state.ceiling - state.cost;
    if (marginRoom < 2) return null;
    // Plenty of capacity per order: bid keen. Tight: hold out for fat margins.
    const wantMargin = scarcity > 1.6 ? 2 : scarcity > 1.0 ? 4 : scarcity > 0.6 ? 6 : 9;
    if (marginRoom < wantMargin && state.ordersLeft > 4) return null;
    return clampBid(state.cost + Math.min(wantMargin, marginRoom), state);
  },
};

export const BOT_TAKTIK2 = {
  id: 'taktik2', name: 'Taktik-2', colour: '#0e7c86', glyph: 'T2',
  tagline: 'Taktik v2: undercuts the predicted opponent bid by 1, only at a fat margin.',
  bid(state) {
    const past = state.history.filter((h) => Number.isInteger(h.oppBid));
    const marginRoom = state.ceiling - state.cost;
    if (marginRoom < 1) return null;
    if (past.length >= 3) {
      const avgOppMargin = past.reduce((sum, h) => sum + (h.oppBid - h.size * 3), 0) / past.length;
      const predicted = state.cost + Math.max(1, Math.round(avgOppMargin));
      const undercut = predicted - 1;
      // Guarded undercut: only steal the order when the margin is fat in total
      // (cost+5) and per unit (2.5). Unguarded undercutting won thin orders and
      // starved capacity later; at a fat margin, paying over Taktik's own bid
      // to take the order off the opponent is exactly the point.
      const floor = state.cost + Math.max(5, Math.ceil(2.5 * state.size));
      if (undercut >= floor && undercut <= state.ceiling) {
        return clampBid(undercut, state);
      }
    }
    return BOT_TAKTIK.bid(state);
  },
};

export const BOT_ZUFALL = {
  id: 'zufall-fix', name: 'Zufall-fix', colour: '#f59e0b', glyph: 'ZF',
  tagline: 'Seeded pseudo-random bids inside the valid window — same seed, same chaos.',
  bid(state, rng) {
    if (state.capacityLeft < state.size) return null;
    const low = state.cost + 1;
    if (low > state.ceiling) return null;
    if (rng() < 0.12) return null; // occasional seeded pass
    return low + Math.floor(rng() * (state.ceiling - low + 1));
  },
};

export const BOT_SNIPER = {
  id: 'sniper', name: 'Sniper', colour: '#111827', glyph: 'SN',
  tagline: 'Only fires when margin per unit is fat (>= 2.2 pts), then bids mid-window.',
  bid(state) {
    const marginPerUnit = (state.ceiling - state.cost) / state.size;
    if (marginPerUnit < 2.2) return null;
    return clampBid(state.cost + Math.ceil((state.ceiling - state.cost) * 0.55), state);
  },
};

export const BOT_WALL = {
  id: 'wall', name: 'Wall', colour: '#2563eb', glyph: 'WA',
  tagline: 'Refuses big low-ceiling loads; small orders at cost+3, capacity always guarded.',
  bid(state) {
    if (state.size >= 4 && state.ceiling < state.cost + 8) return null;
    if (state.capacityLeft - state.size < 4 && state.ordersLeft > 8) return null;
    return clampBid(state.cost + 3, state);
  },
};

export const BOT_TEMPO = {
  id: 'tempo', name: 'Tempo', colour: '#db2777', glyph: 'TE',
  tagline: 'Front-loads: cost+2 for the first 10 orders, then guards what is left.',
  bid(state) {
    if (state.orderIndex <= 10) return clampBid(state.cost + 2, state);
    if (state.orderIndex <= 20) return clampBid(state.cost + 4, state);
    if (state.ceiling - state.cost < 5) return null;
    return clampBid(state.cost + 5, state);
  },
};

export const BUILTIN_BOTS = [
  BOT_SPRINT, BOT_MARGE, BOT_TAKTIK, BOT_TAKTIK2,
  BOT_ZUFALL, BOT_SNIPER, BOT_WALL, BOT_TEMPO,
];

export function botById(id) {
  return BUILTIN_BOTS.find((bot) => bot.id === id) || BUILTIN_BOTS[0];
}

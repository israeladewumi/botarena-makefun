// BotArena app: five screens over one real engine — Arena (live duel), Replay
// (seed + log hash, step every order, why won/lost), Leaderboard (round-robin),
// Version comparison (X vs Y, same opponents, same seeds), Developer (bot
// interface + duel-log JSON export/import). No network, no build step.
import { playDuel, duelTimeline, ORDERS_PER_LEG } from './duel-engine.js';
import { BUILTIN_BOTS, botById } from './builtin-bots.js';
import { roundRobinLeaderboard, compareVersions, LEAGUE_SEEDS, COMPARE_SEEDS } from './league-and-compare.js';
import { BOT_INTERFACE_FIELDS, EXAMPLE_BOT_SOURCE } from './bot-interface.js';
import { exportDuelLogJson, importDuelLogJson, verifyImportedLog, downloadDuelLog } from './duel-log-export-import.js';
import { whatBidWouldHaveFlippedThisOrder, verifySeedReplayTwiceIdenticalHash, recentOrderMomentum } from './counterfactual-and-replay-proof.js';

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get('screen') || 'arena',
  botA: params.get('a') || 'taktik2',
  botB: params.get('b') || 'marge',
  seed: params.get('seed') || '251',
  step: Math.min(60, Math.max(1, parseInt(params.get('step') || '44', 10))),
  playing: false,
  timer: null,
  compareX: params.get('x') || 'taktik',
  compareY: params.get('y') || 'taktik2',
  importedNote: '',
};
let log = playDuel(state.seed, botById(state.botA), botById(state.botB));
const app = document.getElementById('app');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const bidText = (bid) => (bid === null || bid === undefined ? 'PASS' : bid);

function refreshDuel() {
  log = playDuel(state.seed, botById(state.botA), botById(state.botB));
}

// Cumulative view of the duel after `step` revealed orders (1..60).
function viewAt(step) {
  const timeline = duelTimeline(log);
  const row = timeline[step - 1];
  const leg1 = log.legs[0];
  const inLeg2 = row.leg === 2;
  const scoreA = inLeg2 ? leg1.seat1Score + row.seat2ScoreAfter : row.seat1ScoreAfter;
  const scoreB = inLeg2 ? leg1.seat2Score + row.seat1ScoreAfter : row.seat2ScoreAfter;
  const capA = inLeg2 ? row.seat2CapacityAfter : row.seat1CapacityAfter;
  const capB = inLeg2 ? row.seat1CapacityAfter : row.seat2CapacityAfter;
  let wonA = 0; let wonB = 0; let nobody = 0;
  for (let i = 0; i < step; i++) {
    if (timeline[i].winnerBot === state.botA) wonA++;
    else if (timeline[i].winnerBot === state.botB) wonB++;
    else nobody++;
  }
  return { row, timeline, scoreA, scoreB, capA, capB, wonA, wonB, nobody };
}

function header() {
  const tabs = [
    ['arena', 'Arena'], ['replay', 'Replay'], ['leaderboard', 'Leaderboard'],
    ['compare', 'Compare versions'], ['developer', 'Developer'],
  ];
  return `<header class="topbar">
    <div class="logo">BOT<span>ARENA</span></div>
    <div class="tagline">8 bots · 60-order duels · 280-duel league</div>
    <nav class="tabs">${tabs.map(([id, label]) =>
      `<button data-screen="${id}" class="${state.screen === id ? 'active' : ''}">${label}</button>`).join('')}</nav>
    <div class="seedpill">seed <b>${esc(state.seed)}</b> · log <span class="hash">#${log.hash}</span></div>
  </header>`;
}

function botOptions(selected) {
  return BUILTIN_BOTS.map((bot) =>
    `<option value="${bot.id}" ${bot.id === selected ? 'selected' : ''}>${bot.name}</option>`).join('');
}

function capacityBar(left, colour) {
  let cells = '';
  for (let i = 0; i < 24; i++) cells += `<i class="${i < left ? 'full' : ''}"></i>`;
  return `<div class="cap-bar" style="--bot:${colour}">${cells}</div>`;
}

// A face per bot, drawn from its id so every strategy looks like a character:
// antenna style and eyes vary, the glyph stays readable under the face.
function botFace(bot) {
  const code = [...bot.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  const antenna = code % 3 === 0
    ? '<line x1="20" y1="8" x2="20" y2="2" stroke="#17233b" stroke-width="2.5"/><circle cx="20" cy="3" r="3" fill="#ffc53d" stroke="#17233b"/>'
    : code % 3 === 1
      ? '<line x1="12" y1="9" x2="8" y2="3" stroke="#17233b" stroke-width="2.5"/><line x1="28" y1="9" x2="32" y2="3" stroke="#17233b" stroke-width="2.5"/>'
      : '<rect x="15" y="1" width="10" height="6" rx="2" fill="#17233b"/>';
  const eyes = code % 2 === 0
    ? '<circle cx="14" cy="19" r="3.4" fill="#17233b"/><circle cx="26" cy="19" r="3.4" fill="#17233b"/>'
    : '<rect x="10" y="16" width="8" height="5" rx="2.5" fill="#17233b"/><rect x="22" y="16" width="8" height="5" rx="2.5" fill="#17233b"/>';
  return `<svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">${antenna}`
    + `<rect x="6" y="8" width="28" height="24" rx="8" fill="#ffffff" stroke="#17233b" stroke-width="2.5"/>${eyes}`
    + '<path d="M14 27 Q20 31 26 27" fill="none" stroke="#17233b" stroke-width="2.5" stroke-linecap="round"/></svg>';
}

function botCard(bot, seat, isPriority, score, capLeft, won, bid, isWinner, valid, note) {
  return `<section class="card bot-card" style="--bot:${bot.colour}">
    <div class="bot-head">
      <div class="avatar">${botFace(bot)}<span class="avatar-glyph">${bot.glyph}</span></div>
      <div>
        <div class="bot-name">${bot.name}</div>
        <div class="seat-badge">Seat ${seat}${isPriority ? ' · <span class="priority">tie priority</span>' : ''}</div>
      </div>
    </div>
    <p class="bot-tag">${bot.tagline}</p>
    <div class="score-row">
      <div class="big-score">${score}</div>
      <div class="score-meta">points so far<br>${won} orders won</div>
    </div>
    <div class="cap-label"><span>Capacity</span><span class="num">${capLeft} / 24 units</span></div>
    ${capacityBar(capLeft, bot.colour)}
    <div class="bid-bubble ${isWinner ? 'winner' : 'loser'}">
      <div><div class="bid-word">Sealed bid</div><div class="bid-value">${bidText(bid)}</div></div>
      <div class="bid-note">${note}</div>
      ${isWinner ? '<div class="win-flag">WINS ORDER</div>' : ''}
    </div>
  </section>`;
}

function bidNote(bid, valid, row, isWinner) {
  if (bid === null || bid === undefined) return 'passed this order';
  if (!valid) return 'invalid — does not count';
  if (isWinner) return `earns ${bid} − cost ${row.cost} = <b>+${row.earned} pts</b>`;
  return row.seat1Bid === row.seat2Bid ? 'tied — seat priority decides' : 'valid, but not the lowest';
}

function orderCard(row) {
  const scale = (v) => Math.max(2, Math.min(98, (v / 30) * 100));
  const markers = [
    { v: row.cost, label: `cost ${row.cost}`, colour: '#ff5a5f', below: true },
    { v: row.ceiling, label: `ceiling ${row.ceiling}`, colour: '#ffc53d', below: true },
  ];
  if (Number.isInteger(row.seat1Bid)) markers.push({ v: row.seat1Bid, label: `S1 ${row.seat1Bid}`, colour: botById(row.seat1Bot).colour });
  if (Number.isInteger(row.seat2Bid)) markers.push({ v: row.seat2Bid, label: `S2 ${row.seat2Bid}`, colour: botById(row.seat2Bot).colour, stagger: true });
  const boxes = Array.from({ length: 5 }, (_, i) =>
    `<i class="${i < row.size ? '' : 'empty'}">${i < row.size ? '▣' : ''}</i>`).join('');
  return `<section class="card order-card">
    <div class="order-top">
      <div>
        <h2>Delivery order</h2>
        <div class="order-no">${row.order}<span style="font-size:20px;color:#a9bcd8">/${ORDERS_PER_LEG}</span></div>
      </div>
      <div class="leg-badge">LEG ${row.leg} OF 2 · ${row.leg === 1 ? 'A in Seat 1' : 'seats swapped'}</div>
      <div class="boxes">${boxes}</div>
    </div>
    <div class="order-facts">
      <div class="fact"><div class="k">Size</div><div class="v">${row.size} units</div></div>
      <div class="fact"><div class="k">Ceiling</div><div class="v">${row.ceiling} pts</div></div>
      <div class="fact"><div class="k">Cost 3/unit</div><div class="v">${row.cost} pts</div></div>
      <div class="fact"><div class="k">Margin room</div><div class="v">${row.ceiling - row.cost} pts</div></div>
    </div>
    <div class="bid-scale">
      <div class="scale-track"></div>
      ${markers.map((m) => `<div class="scale-marker ${m.below ? 'below' : ''} ${m.stagger ? 'stagger' : ''}" style="left:${scale(m.v)}%">
        <div class="pin-label" style="color:${m.colour}">${m.label}</div>
        <div class="pin" style="background:${m.colour}"></div></div>`).join('')}
    </div>
    <div class="why-banner">Why: ${esc(row.why)}${row.winnerSeat ? ` <span class="earned">(+${row.earned} pts, −${row.size} capacity)</span>` : ''}</div>
  </section>`;
}

function orderStrips(step, timeline) {
  const strip = (leg) => {
    const chips = timeline.filter((r) => r.leg === leg).map((r) => {
      const idx = (leg - 1) * 30 + r.order;
      const winner = r.winnerBot ? botById(r.winnerBot) : null;
      const future = idx > step;
      const bg = future ? '#ffffff' : winner ? winner.colour : '#e5e7eb';
      return `<button class="chip ${future ? 'future' : ''} ${idx === step ? 'now' : ''}"
        data-step="${idx}" title="${future ? `Leg ${leg} order ${r.order}: not played yet` : `Leg ${leg} order ${r.order}: ${esc(r.why)}`}"
        style="background:${bg};color:${!future && winner ? '#fff' : '#5b6b84'}">${r.order}</button>`;
    }).join('');
    return `<div class="strip-row"><div class="strip-label">Leg ${leg} ${leg === 1 ? '· A seat 1' : '· B seat 1'}</div>
      <div class="order-strip">${chips}</div></div>`;
  };
  return strip(1) + strip(2);
}

function controls(step) {
  return `<div class="controls">
    <button data-act="back" ${step <= 1 ? 'disabled' : ''}>◀ Step back</button>
    <button data-act="play" class="primary">${state.playing ? '❚❚ Pause' : '▶ Play duel'}</button>
    <button data-act="fwd" ${step >= 60 ? 'disabled' : ''}>Step forward ▶</button>
    <span class="step-read">order ${step} / 60</span>
    <span class="spacer"></span>
    <span class="small"><span class="legend-dot" style="background:${botById(state.botA).colour}"></span>${botById(state.botA).name} won
    &nbsp;<span class="legend-dot" style="background:${botById(state.botB).colour}"></span>${botById(state.botB).name} won
    &nbsp;<span class="legend-dot" style="background:#e5e7eb"></span>nobody
    &nbsp;<span class="legend-dot" style="background:#fff"></span>not played yet</span>
  </div>`;
}

function logTable(step, timeline, count) {
  const from = Math.max(0, step - count);
  const rows = timeline.slice(from, from + count).map((r, i) => {
    const idx = from + i + 1;
    const winner = r.winnerBot ? botById(r.winnerBot).name : 'nobody';
    return `<tr class="${idx === step ? 'now' : ''}">
      <td class="num">L${r.leg} #${r.order}</td><td class="num">${r.size}u · ceil ${r.ceiling}</td>
      <td class="num">${bidText(r.seat1Bid)}</td><td class="num">${bidText(r.seat2Bid)}</td>
      <td>${winner}</td><td class="num">${r.winnerSeat ? '+' + r.earned : '—'}</td>
      <td class="num">${r.seat1ScoreAfter}–${r.seat2ScoreAfter}</td></tr>`;
  }).join('');
  return `<table><thead><tr><th>Order</th><th>Size · ceiling</th><th>Seat 1 bid</th>
    <th>Seat 2 bid</th><th>Winner</th><th>Earned</th><th>Leg score</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function flipPanel(row) {
  const flip = whatBidWouldHaveFlippedThisOrder(row);
  const flipBot = flip.flipSeat ? botById(flip.flipSeat === 1 ? row.seat1Bot : row.seat2Bot) : null;
  if (!flip.possible || !flipBot) {
    return `<p class="flip-line">No legal bid flips it — <b>${esc(flip.reason)}</b>.</p>`;
  }
  return `<p class="flip-line"><span class="mini-avatar" style="background:${flipBot.colour}">${flipBot.glyph}</span>
    <b>${flipBot.name}</b> takes it by bidding <span class="flip-bid">${flip.flipBid}</span>
    instead of ${flip.loserBid === null || flip.loserBid === undefined ? 'passing' : flip.loserBid}
    — ${esc(flip.reason)}.</p>`;
}

function momentumDots(timeline) {
  const botA = botById(state.botA);
  const botB = botById(state.botB);
  return recentOrderMomentum(timeline, state.step, botA.id, botB.id, 10).map((m) =>
    `<i style="background:${m === 'A' ? botA.colour : m === 'B' ? botB.colour : '#e5e7eb'}"></i>`).join('');
}

function arenaScreen() {
  const v = viewAt(state.step);
  const row = v.row;
  const botA = botById(state.botA);
  const botB = botById(state.botB);
  const seat1Bot = botById(row.seat1Bot);
  const seat2Bot = botById(row.seat2Bot);
  const aIsSeat1 = row.leg === 1;
  const cardA = botCard(botA, aIsSeat1 ? 1 : 2, aIsSeat1, v.scoreA, v.capA, v.wonA,
    aIsSeat1 ? row.seat1Bid : row.seat2Bid, row.winnerBot === botA.id,
    aIsSeat1 ? row.seat1Valid : row.seat2Valid,
    bidNote(aIsSeat1 ? row.seat1Bid : row.seat2Bid, aIsSeat1 ? row.seat1Valid : row.seat2Valid, row, row.winnerBot === botA.id));
  const cardB = botCard(botB, aIsSeat1 ? 2 : 1, !aIsSeat1, v.scoreB, v.capB, v.wonB,
    aIsSeat1 ? row.seat2Bid : row.seat1Bid, row.winnerBot === botB.id,
    aIsSeat1 ? row.seat2Valid : row.seat1Valid,
    bidNote(aIsSeat1 ? row.seat2Bid : row.seat1Bid, aIsSeat1 ? row.seat2Valid : row.seat1Valid, row, row.winnerBot === botB.id));
  const done = state.step >= 60;
  const verdict = done
    ? (log.winner ? `${botById(log.winner).name} wins the duel ${log.totalA}–${log.totalB}` : `Draw ${log.totalA}–${log.totalB}`)
    : `Live: ${botA.name} ${v.scoreA} — ${v.scoreB} ${botB.name} · ${v.nobody} orders to nobody`;
  return `
  <div class="pickers">
    <label>Bot A</label><select id="pick-a">${botOptions(state.botA)}</select>
    <label>Seed</label><input id="pick-seed" type="text" value="${esc(state.seed)}">
    <label>Bot B</label><select id="pick-b">${botOptions(state.botB)}</select>
    <button id="new-duel" class="primary">New duel</button>
    <div class="rules-strip">Lowest valid bid wins · cost 3/unit · bid &gt; cost, ≤ ceiling · Seat 1 wins ties · 24 capacity/leg</div>
  </div>
  <div class="duel-grid">${cardA}${orderCard(row)}${cardB}</div>
  <section class="card strip-card">${orderStrips(state.step, v.timeline)}${controls(state.step)}</section>
  <div class="bottom-grid">
    <section class="card"><h2>Duel log <span class="accent">· ${verdict}</span></h2>${logTable(state.step, v.timeline, 3)}</section>
    <section class="card flip-card"><h2>What flips this order?</h2>
      ${flipPanel(row)}
      <div class="progression">
        <span>Leg 1 final <b>${log.legs[0].seat1Score}–${log.legs[0].seat2Score}</b></span>
        <span>Leg 2 live <b>${row.leg === 2 ? `${row.seat1ScoreAfter}–${row.seat2ScoreAfter}` : 'not started'}</b></span>
        <span><b>${60 - state.step}</b> orders left</span>
        <span class="momentum" title="Last 10 orders, oldest first">${momentumDots(v.timeline)}</span>
      </div>
      <p class="small" style="font-size:12.5px;line-height:1.45;margin-top:5px">
      Same <b>30 orders twice, seats swapped</b>, fresh <b>24 capacity</b> each leg.
      Seed <b>${esc(state.seed)}</b> + hash <span class="mono"><b>#${log.hash}</b></span> replay every bid.</p></section>
  </div>`;
}

function proofText() {
  const proof = verifySeedReplayTwiceIdenticalHash(state.seed, botById(state.botA), botById(state.botB));
  return `<span>Determinism proof</span> re-ran seed <b>${esc(proof.seed)}</b> twice just now:
    hash <b>#${proof.firstHash}</b> = <b>#${proof.secondHash}</b> ·
    <b>${proof.ordersIdentical}/${proof.ordersTotal}</b> orders identical, every bid and tie-break`;
}

function replayScreen() {
  const v = viewAt(state.step);
  const row = v.row;
  const botA = botById(state.botA);
  const botB = botById(state.botB);
  // Cumulative score chart across all 60 orders (SVG polyline per bot).
  let cumA = 0; let cumB = 0;
  const ptsA = ['0,118']; const ptsB = ['0,118'];
  v.timeline.forEach((r, i) => {
    if (r.winnerBot === botA.id) cumA += r.earned;
    if (r.winnerBot === botB.id) cumB += r.earned;
    const x = ((i + 1) / 60) * 560;
    ptsA.push(`${x.toFixed(1)},${(118 - (cumA / Math.max(1, log.totalA, log.totalB)) * 108).toFixed(1)}`);
    ptsB.push(`${x.toFixed(1)},${(118 - (cumB / Math.max(1, log.totalA, log.totalB)) * 108).toFixed(1)}`);
  });
  const nowX = (state.step / 60) * 560;
  const cell = (bot, seat, bid, valid, isWinner) => `<div class="versus-cell ${isWinner ? 'winner' : ''}">
    <div class="bot-cell"><span class="mini-avatar" style="background:${bot.colour}">${bot.glyph}</span>${bot.name}
      <span class="small">Seat ${seat}${seat === 1 ? ' · tie priority' : ''}</span></div>
    <div class="bid-value" style="margin:4px 0">${bidText(bid)}</div>
    <div class="small">${bidNote(bid, valid, row, isWinner)}</div></div>`;
  return `
  <div class="replay-banner">
    <div><div class="k">Replay seed</div><div class="seed-big">${esc(state.seed)}</div></div>
    <div><div class="k">Duel-log hash</div><div class="hash-big">#${log.hash}</div></div>
    <div class="note">Same seed + same bots always reproduce this exact 60-order log.
      The hash covers every bid and every tie-break reason — change one order, the hash changes.</div>
  </div>
  <div class="pickers">
    <label>Bot A</label><select id="pick-a">${botOptions(state.botA)}</select>
    <label>Seed</label><input id="pick-seed" type="text" value="${esc(state.seed)}">
    <label>Bot B</label><select id="pick-b">${botOptions(state.botB)}</select>
    <button id="new-duel" class="primary">Open replay</button>
    <div class="rules-strip">Final: ${botA.name} <b>${log.totalA}</b> — <b>${log.totalB}</b> ${botB.name}
      · ${log.winner ? botById(log.winner).name + ' wins' : 'draw'} · legs ${log.legs[0].seat1Score}–${log.legs[0].seat2Score} / ${log.legs[1].seat1Score}–${log.legs[1].seat2Score}</div>
  </div>
  <div class="replay-grid">
    <section class="card">
      <h2>Order ${state.step} of 60 <span class="accent">· leg ${row.leg}, order ${row.order}/30 · size ${row.size} · ceiling ${row.ceiling} · cost ${row.cost}</span></h2>
      <div class="versus-row" style="margin-top:10px">
        ${cell(botById(row.seat1Bot), 1, row.seat1Bid, row.seat1Valid, row.winnerSeat === 1)}
        <div class="versus-vs">VS</div>
        ${cell(botById(row.seat2Bot), 2, row.seat2Bid, row.seat2Valid, row.winnerSeat === 2)}
      </div>
      <div class="why-big">Why: ${esc(row.why)}${row.winnerSeat ? ` — earns +${row.earned} pts, capacity ${row.winnerSeat === 1 ? row.seat1CapacityAfter : row.seat2CapacityAfter}/24 left.` : '.'}
        <div class="flip-sub">${flipPanel(row)}</div></div>
      <div class="small" style="font-size:13px">Running total after this order:
        <b>${botA.name} ${v.scoreA}</b> — <b>${v.scoreB} ${botB.name}</b> ·
        orders won ${v.wonA}–${v.wonB} · ${v.nobody} to nobody</div>
    </section>
    <section class="card">
      <h2>Score race <span class="accent">· both legs</span></h2>
      <svg viewBox="0 0 560 128" width="100%" height="104" style="margin-top:4px">
        <line x1="280" y1="4" x2="280" y2="118" stroke="#d8c9a8" stroke-dasharray="4 4"/>
        <text x="276" y="127" font-size="10" fill="#5b6b84" text-anchor="end">leg 1</text>
        <text x="284" y="127" font-size="10" fill="#5b6b84">leg 2 · seats swapped</text>
        <polyline points="${ptsA.join(' ')}" fill="none" stroke="${botA.colour}" stroke-width="3.5"/>
        <polyline points="${ptsB.join(' ')}" fill="none" stroke="${botB.colour}" stroke-width="3.5"/>
        <line x1="${nowX}" y1="4" x2="${nowX}" y2="118" stroke="#17233b" stroke-width="2"/>
      </svg>
      <div class="small"><span class="legend-dot" style="background:${botA.colour}"></span>${botA.name} ${log.totalA}
        &nbsp;<span class="legend-dot" style="background:${botB.colour}"></span>${botB.name} ${log.totalB}
        &nbsp;· black line = replay position</div>
    </section>
  </div>
  <div class="proof-strip">${proofText()}</div>
  <section class="card strip-card">${orderStrips(state.step, v.timeline)}${controls(state.step)}</section>
  <section class="card"><h2>Log around this order</h2>${logTable(state.step, v.timeline, 3)}</section>`;
}

function leaderboardScreen() {
  const league = roundRobinLeaderboard(BUILTIN_BOTS);
  const rows = league.rows.map((r, i) => `<tr>
    <td><span class="rank-badge ${i === 0 ? 'gold' : ''}">${i + 1}</span></td>
    <td><div class="bot-cell"><span class="mini-avatar" style="background:${r.bot.colour}">${r.bot.glyph}</span>${r.bot.name}</div></td>
    <td class="num">${r.played}</td><td class="num">${r.wins}</td><td class="num">${r.draws}</td><td class="num">${r.losses}</td>
    <td class="num" style="font-size:17px">${r.leaguePoints}</td>
    <td class="num">${r.avgScore.toFixed(1)}</td><td class="num">${r.diff > 0 ? '+' : ''}${r.diff}</td>
    <td class="num">${r.ordersWon}</td>
    <td><span class="form-dots">${r.form.slice(-5).map((f) =>
      `<i class="form-${f.toLowerCase()}" title="${f}">${f}</i>`).join('')}</span></td></tr>`).join('');
  const head = BUILTIN_BOTS.map((b) => `<th title="${b.name}">${b.glyph}</th>`).join('');
  const matrixRows = BUILTIN_BOTS.map((a) => `<tr><th style="text-align:left">${a.glyph}</th>${
    BUILTIN_BOTS.map((b) => a.id === b.id
      ? '<td class="self">·</td>'
      : `<td class="${league.matrix[a.id][b.id] >= 24 ? 'hot' : ''}">${league.matrix[a.id][b.id]}</td>`).join('')}</tr>`).join('');
  const catalog = BUILTIN_BOTS.map((bot) => `<div class="catalog-card" style="--bot:${bot.colour}">
    <div class="nm">${bot.name}</div><div class="tg">${bot.tagline}</div></div>`).join('');
  return `
  <div class="stat-row">
    <div class="card stat"><div class="v">8</div><div class="k">built-in bots</div></div>
    <div class="card stat"><div class="v">${league.duels}</div><div class="k">round-robin duels</div></div>
    <div class="card stat"><div class="v">${league.legs}</div><div class="k">seat-swapped legs</div></div>
    <div class="card stat"><div class="v">${league.orders.toLocaleString('en-GB')}</div><div class="k">orders judged</div></div>
    <div class="card stat"><div class="v">3/1/0</div><div class="k">league points W/D/L</div></div>
  </div>
  <div class="league-grid">
    <section class="card"><h2>Leaderboard <span class="accent">· every pair, both seat orders, ${LEAGUE_SEEDS.length} seeds (${LEAGUE_SEEDS[0]}–${LEAGUE_SEEDS[LEAGUE_SEEDS.length - 1]})</span></h2>
      <table><thead><tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>
      <th>Pts</th><th>Avg score</th><th>Diff</th><th>Orders won</th><th>Form</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="small" style="margin-top:7px">A duel already plays both seat orders, so the tie priority can never decide a league place.
      <b>${league.rows[0].bot.name}</b> tops the league on ${league.rows[0].leaguePoints} pts,
      ${league.rows[0].leaguePoints - league.rows[1].leaguePoints} clear of ${league.rows[1].bot.name};
      <b>${[...league.rows].sort((x, y) => y.avgScore - x.avgScore)[0].bot.name}</b> banks the fattest average score.</p></section>
    <section class="card"><h2>Head-to-head <span class="accent">· league pts taken</span></h2>
      <table class="matrix"><thead><tr><th></th>${head}</tr></thead><tbody>${matrixRows}</tbody></table>
      <p class="small" style="margin-top:7px">Row bot's points against column bot across ${LEAGUE_SEEDS.length} seeds (max ${LEAGUE_SEEDS.length * 3}). Gold = 24+.</p></section>
  </div>
  <section class="card"><h2>Bot catalog <span class="accent">· 8 deterministic strategies, one interface</span></h2>
    <div class="catalog" style="margin-top:9px">${catalog}</div></section>`;
}

function compareScreen() {
  const opponents = ['sprint', 'marge', 'sniper'].map(botById);
  const cmp = compareVersions(botById(state.compareX), botById(state.compareY), opponents);
  const maxScore = Math.max(...cmp.perOpponent.flatMap((p) => [p.scoreX, p.scoreY]));
  const bars = cmp.perOpponent.map((p) => `
    <div class="bar-row"><span>vs ${p.opponent.name}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${(p.scoreX / maxScore) * 100}%;background:${cmp.botX.colour}"></div></div>
      <span class="num">${p.scoreX}</span></div>
    <div class="bar-row"><span></span>
      <div class="bar-track"><div class="bar-fill" style="width:${(p.scoreY / maxScore) * 100}%;background:${cmp.botY.colour}"></div></div>
      <span class="num">${p.scoreY}</span></div>`).join('');
  const changed = cmp.changedOrders.slice(0, 7).map((c) => `<tr>
    <td>vs ${botById(c.opponent).name}</td><td class="num">seed ${c.seed}</td>
    <td class="num">L${c.leg} #${c.order}</td><td class="num">${c.size}u · ceil ${c.ceiling}</td>
    <td class="num">${bidText(c.xBid)}${c.xWon ? ' ✓' : ''}</td>
    <td class="num">${bidText(c.yBid)}${c.yWon ? ' ✓' : ''}</td>
    <td class="num" style="color:${c.swing >= 0 ? '#0e7c86' : '#c2410c'}">${c.swing > 0 ? '+' : ''}${c.swing}</td></tr>`).join('');
  const head = (bot, total, wins, label) => `<section class="card bot-card" style="--bot:${bot.colour}">
    <div class="bot-head"><div class="avatar">${bot.glyph}</div>
      <div><div class="bot-name">${bot.name}</div><div class="seat-badge">${label}</div></div>
      <div style="margin-left:auto;text-align:right"><div class="big-score" style="font-size:40px">${total}</div>
      <div class="small">${wins} of ${cmp.duelsEach} duels won</div></div></div>
    <p class="bot-tag" style="min-height:0;margin-bottom:0">${bot.tagline}</p></section>`;
  return `
  <div class="pickers">
    <label>Version X</label><select id="pick-x">${botOptions(state.compareX)}</select>
    <label>Version Y</label><select id="pick-y">${botOptions(state.compareY)}</select>
    <div class="rules-strip">Same 3 opponents (Sprint · Marge · Sniper) · same ${COMPARE_SEEDS.length} seeds · ${cmp.duelsEach} duels each · ${cmp.duelsEach * 60} orders compared</div>
  </div>
  <div class="compare-head">
    ${head(cmp.botX, cmp.totalX, cmp.winsX, 'Version X')}
    <div class="diff-badge"><div class="k">Y − X difference</div><div class="v">${cmp.diff > 0 ? '+' : ''}${cmp.diff}</div>
      <div class="k">${cmp.changedOrders.length} of ${cmp.duelsEach * 60} orders changed (${Math.round((cmp.changedOrders.length / (cmp.duelsEach * 60)) * 100)}%)</div></div>
    ${head(cmp.botY, cmp.totalY, cmp.winsY, 'Version Y')}
  </div>
  <div class="league-grid">
    <section class="card"><h2>Score by opponent <span class="accent">· identical tasks</span></h2>
      <div style="margin-top:8px">${bars}</div>
      <table style="margin-top:10px"><thead><tr><th>Opponent</th><th>${cmp.botX.name} (X)</th><th>${cmp.botY.name} (Y)</th><th>Y − X</th><th>Opp vs X</th><th>Opp vs Y</th></tr></thead>
      <tbody>${cmp.perOpponent.map((p) => `<tr><td>${p.opponent.name}</td><td class="num">${p.scoreX}</td><td class="num">${p.scoreY}</td>
        <td class="num" style="color:${p.diff >= 0 ? '#0e7c86' : '#c2410c'}">${p.diff > 0 ? '+' : ''}${p.diff}</td>
        <td class="num">${p.oppScoreVsX}</td><td class="num">${p.oppScoreVsY}</td></tr>`).join('')}</tbody></table>
      <p class="small" style="margin-top:7px"><span class="legend-dot" style="background:${cmp.botX.colour}"></span>${cmp.botX.name}
      &nbsp;<span class="legend-dot" style="background:${cmp.botY.colour}"></span>${cmp.botY.name} —
      identical tasks, so every point of the ${cmp.diff > 0 ? '+' : ''}${cmp.diff} gap is the version change, not the draw.
      Biggest gain vs ${[...cmp.perOpponent].sort((x, y) => y.diff - x.diff)[0].opponent.name}
      (${[...cmp.perOpponent].sort((x, y) => y.diff - x.diff)[0].diff > 0 ? '+' : ''}${[...cmp.perOpponent].sort((x, y) => y.diff - x.diff)[0].diff}),
      biggest cost vs ${[...cmp.perOpponent].sort((x, y) => x.diff - y.diff)[0].opponent.name}
      (${[...cmp.perOpponent].sort((x, y) => x.diff - y.diff)[0].diff}).</p></section>
    <section class="card"><h2>Biggest changed orders <span class="accent">· of ${cmp.changedOrders.length}</span></h2>
      <table><thead><tr><th>Opponent</th><th>Seed</th><th>Order</th><th>Size · ceiling</th>
      <th>X bid</th><th>Y bid</th><th>Swing</th></tr></thead><tbody>${changed}</tbody></table></section>
  </div>
  <div class="dev-strip"><span>DEVELOPER</span><code>bid(state, rng) → integer | null</code>
    <span>state: size · ceiling · cost · capacityLeft · history — register your bot in
    <code>builtin-bots.js</code>, export/import the full 60-order duel-log JSON with hash
    verification on the Developer screen</span></div>`;
}

function developerScreen() {
  const fields = BOT_INTERFACE_FIELDS.map(([k, v]) =>
    `<tr><td class="mono" style="font-weight:800">${k}</td><td>${v}</td></tr>`).join('');
  return `
  <div class="dev-grid">
    <section class="card"><h2>Bot interface <span class="accent">· one function</span></h2>
      <p class="small" style="font-size:13px;margin:7px 0">A bot is a JavaScript function or module that receives the
      visible state of one order and returns a bid or pass. Add it to
      <span class="mono">game/src/builtin-bots.js</span> and register it — it joins every picker, the league and comparisons.</p>
      <pre class="code">${esc(EXAMPLE_BOT_SOURCE)}</pre>
      <table style="margin-top:9px"><tbody>${fields}</tbody></table></section>
    <section class="card"><h2>Duel-log JSON <span class="accent">· export / import</span></h2>
      <p class="small" style="font-size:13px;margin:7px 0">Current duel: ${botById(state.botA).name} vs ${botById(state.botB).name},
      seed <b>${esc(state.seed)}</b>, hash <span class="mono"><b>#${log.hash}</b></span>, final ${log.totalA}–${log.totalB}.
      Export the full 60-order log, or paste one back — import re-checks the hash and replays the seed.</p>
      <textarea class="logbox" id="logbox" placeholder="Paste a duel-log JSON here, or press Export current duel…"></textarea>
      <div class="controls">
        <button id="export-log" class="primary">Export current duel</button>
        <button id="download-log">Download .json</button>
        <button id="import-log">Import + verify</button>
      </div>
      <p class="small" id="import-note" style="font-size:13px;margin-top:8px">${esc(state.importedNote)}</p>
      <h2 style="margin-top:14px">Determinism contract</h2>
      <p class="small" style="font-size:13px;line-height:1.55;margin-top:6px">Orders come from the seed alone;
      each bot's <span class="mono">rng</span> stream is seeded by seed + leg + seat + bot id.
      No clock, no network, no Math.random — the same seed and bots reproduce the identical log and hash, every time.</p>
    </section>
  </div>`;
}

function render() {
  const screens = {
    arena: arenaScreen, replay: replayScreen, leaderboard: leaderboardScreen,
    compare: compareScreen, developer: developerScreen,
  };
  app.innerHTML = header() + (screens[state.screen] || arenaScreen)()
    + `<div class="footer-note">BotArena · 8 bots · 30 orders × 2 seat-swapped legs · 280-duel league · seed + hash replay · static files, no network</div>`;
  bind();
}

function stopPlaying() {
  state.playing = false;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

function bind() {
  app.querySelectorAll('[data-screen]').forEach((btn) => btn.addEventListener('click', () => {
    stopPlaying();
    state.screen = btn.dataset.screen;
    render();
  }));
  app.querySelectorAll('[data-step]').forEach((chip) => chip.addEventListener('click', () => {
    stopPlaying();
    state.step = parseInt(chip.dataset.step, 10);
    render();
  }));
  app.querySelectorAll('[data-act]').forEach((btn) => btn.addEventListener('click', () => {
    const act = btn.dataset.act;
    if (act === 'back') { stopPlaying(); state.step = Math.max(1, state.step - 1); render(); }
    if (act === 'fwd') { stopPlaying(); state.step = Math.min(60, state.step + 1); render(); }
    if (act === 'play') {
      if (state.playing) { stopPlaying(); render(); return; }
      if (state.step >= 60) state.step = 1;
      state.playing = true;
      render();
      state.timer = setInterval(() => {
        if (state.step >= 60) { stopPlaying(); render(); return; }
        state.step += 1;
        render();
      }, 650);
    }
  }));
  const newDuel = document.getElementById('new-duel');
  if (newDuel) newDuel.addEventListener('click', () => {
    stopPlaying();
    state.botA = document.getElementById('pick-a').value;
    state.botB = document.getElementById('pick-b').value;
    state.seed = document.getElementById('pick-seed').value.trim() || '1012';
    state.step = state.screen === 'replay' ? state.step : 1;
    refreshDuel();
    render();
  });
  const pickX = document.getElementById('pick-x');
  if (pickX) pickX.addEventListener('change', () => { state.compareX = pickX.value; render(); });
  const pickY = document.getElementById('pick-y');
  if (pickY) pickY.addEventListener('change', () => { state.compareY = pickY.value; render(); });

  const exportBtn = document.getElementById('export-log');
  if (exportBtn) exportBtn.addEventListener('click', () => {
    document.getElementById('logbox').value = exportDuelLogJson(log);
    state.importedNote = `Exported seed ${log.seed} log #${log.hash} (${exportDuelLogJson(log).length} chars, 60 orders).`;
    document.getElementById('import-note').textContent = state.importedNote;
  });
  const downloadBtn = document.getElementById('download-log');
  if (downloadBtn) downloadBtn.addEventListener('click', () => downloadDuelLog(log));
  const importBtn = document.getElementById('import-log');
  if (importBtn) importBtn.addEventListener('click', () => {
    try {
      const imported = importDuelLogJson(document.getElementById('logbox').value);
      const check = verifyImportedLog(imported, botById(imported.botA), botById(imported.botB));
      state.botA = imported.botA;
      state.botB = imported.botB;
      state.seed = imported.seed;
      state.step = 60;
      refreshDuel();
      state.importedNote = check.ok
        ? `Import verified: hash #${check.importedHash} matches, seed replay reproduces it exactly (${check.totalA}–${check.totalB}). Open Replay to step it.`
        : `Hash ok but seed replay differs (#${check.replayedHash}) — bots may have changed since export.`;
    } catch (err) {
      state.importedNote = `Import refused: ${err.message}`;
    }
    render();
  });
}

render();

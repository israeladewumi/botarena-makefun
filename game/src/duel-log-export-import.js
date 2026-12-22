// Duel-log JSON export and import. The exported log is the full record of a duel:
// seed, both bots, both seat-swapped legs, every bid, every why-won reason, totals,
// and the short log hash. Importing re-checks the hash, so a tampered log is caught.
import { hashDuelLog, playDuel } from './duel-engine.js';

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (log.game !== 'botarena-sealed-bid-v1') {
    throw new Error('Not a BotArena duel log (game field mismatch).');
  }
  if (!Array.isArray(log.legs) || log.legs.length !== 2) {
    throw new Error('Duel log must hold exactly 2 legs (seats swapped).');
  }
  const rows = log.legs.reduce((sum, leg) => sum + leg.rows.length, 0);
  if (rows !== 60) throw new Error(`Duel log must hold 60 order rows, found ${rows}.`);
  const recomputed = hashDuelLog(log);
  if (recomputed !== log.hash) {
    throw new Error(`Hash mismatch: log says ${log.hash}, contents hash to ${recomputed}.`);
  }
  return log;
}

// Strongest check: replay the duel from its seed and bots and compare hashes.
// Same seed + same bots must reproduce the imported log byte for byte in meaning.
export function verifyImportedLog(log, botA, botB) {
  const replayed = playDuel(log.seed, botA, botB);
  return {
    ok: replayed.hash === log.hash,
    importedHash: log.hash,
    replayedHash: replayed.hash,
    totalA: replayed.totalA,
    totalB: replayed.totalB,
  };
}

export function downloadDuelLog(log) {
  const blob = new Blob([exportDuelLogJson(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `botarena-duel-seed-${log.seed}-${log.hash}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

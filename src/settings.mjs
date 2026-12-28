// The new-game sheet's choices, remembered between games, and the saved game. Pure (no DOM).
import { RULES } from './engine.mjs';

export const SETUP = {
  key: 'pinochle.setup.v1',
  saveKey: 'pinochle.game.v1',
  nameMax: 12,
  personNames: ['Player 1', 'Player 2', 'Player 3'],
  computerNames: ['Ada', 'Bea', 'Cal'],
  mustBeat: [
    { id: 'trump', label: 'Trump leads', note: 'Beat the best card if you can only when trump is led. The usual three-handed rule.' },
    { id: 'always', label: 'Every lead', note: 'Beat the best card whenever you can, whatever is led.' },
  ],
};

export function defaultSetup() {
  return { players: [{ name: '', ai: false }, { name: '', ai: true }, { name: '', ai: true }], target: RULES.defaultTarget, mustBeat: RULES.mustBeat };
}

export const seatName = (p, i) => p.name.trim() || (p.ai ? SETUP.computerNames : SETUP.personNames)[i];

// The three names for a game; a repeat gets its seat number, so "Pass to Ann" is never ambiguous.
export function gameNames(players) {
  const names = players.map(seatName);
  return names.map((n, i) => (names.indexOf(n) === i ? n : `${n} (${i + 1})`));
}

function read(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

// Anything missing or unreadable falls back to the default; at least one seat is always a person.
export function parseSetup(raw) {
  const out = defaultSetup();
  const v = read(raw);
  if (!v || typeof v !== 'object') return out;
  if (Array.isArray(v.players) && v.players.length === RULES.seats) {
    out.players = v.players.map((p) => ({ name: typeof p?.name === 'string' ? p.name.slice(0, SETUP.nameMax) : '', ai: p?.ai === true }));
    if (out.players.every((p) => p.ai)) out.players[0].ai = false;
  }
  if (RULES.targets.includes(v.target)) out.target = v.target;
  if (SETUP.mustBeat.some((o) => o.id === v.mustBeat)) out.mustBeat = v.mustBeat;
  return out;
}

const PHASES = ['bid', 'trump', 'bury', 'meld', 'play', 'trick', 'handEnd', 'gameEnd'];

// A saved game, or null if it isn't one: every one of the 48 cards must be accounted for exactly once.
export function parseGame(raw) {
  const s = read(raw);
  try {
    if (!PHASES.includes(s.phase) || s.players.length !== RULES.seats || s.scores.length !== RULES.seats) return null;
    if (![0, 1, 2].includes(s.turn) || s.players.every((p) => p.ai)) return null;
    const cards = [...s.hands.flat(), ...s.plays.map((p) => p.card), ...(s.phase === 'bid' ? s.kitty : s.buried)];
    const whole = cards.length === 48 && new Set(cards).size === 48 && cards.every((c) => Number.isInteger(c) && c >= 0 && c < 48);
    return whole ? s : null;
  } catch { return null; }
}

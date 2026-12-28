// Three-handed pinochle rules. Pure: no DOM, no clock, no Math.random. A state is plain JSON, so it can be saved.
// Cards are numbers 0-47: suit = floor(c / 12), rank = floor((c % 12) / 2) with 0 the strongest, copy = c % 2.

export const RULES = {
  seats: 3,
  handSize: 15,
  kittySize: 3,
  minBid: 200,
  bidStep: 10,
  targets: [500, 1000, 1500],
  defaultTarget: 1000,
  mustBeat: 'trump', // 'trump': a trump lead must be beaten if you can. 'always': every lead must be.
  counter: 10, // each ace, ten and king taken in tricks
  counterRanks: 3, // the three strongest ranks count
  lastTrick: 10,
  meld: {
    run: [0, 150, 1500], // index = how many you hold
    royalMarriage: 40,
    marriage: 20,
    dix: 10,
    around: [ // same rank in all four suits; index = how many sets
      { rank: 0, name: 'Aces around', points: [0, 100, 1000] },
      { rank: 2, name: 'Kings around', points: [0, 80, 800] },
      { rank: 3, name: 'Queens around', points: [0, 60, 600] },
      { rank: 4, name: 'Jacks around', points: [0, 40, 400] },
    ],
    pinochle: [0, 40, 300],
  },
};

export const SUITS = ['♠', '♥', '♣', '♦'];
export const SUIT_NAMES = ['Spades', 'Hearts', 'Clubs', 'Diamonds'];
export const RANKS = ['A', '10', 'K', 'Q', 'J', '9'];
export const RANK_NAMES = ['Ace', 'Ten', 'King', 'Queen', 'Jack', 'Nine'];
export const DECK = Array.from({ length: 48 }, (_, i) => i);
const [KING, QUEEN, JACK, NINE] = [2, 3, 4, 5];
const [SPADES, DIAMONDS] = [0, 3];

export const suitOf = (c) => Math.floor(c / 12);
export const rankOf = (c) => Math.floor((c % 12) / 2);
export const cardName = (c) => `${RANKS[rankOf(c)]}${SUITS[suitOf(c)]}`;
export const points = (c) => (rankOf(c) < RULES.counterRanks ? RULES.counter : 0);
export const sumPoints = (cards) => cards.reduce((n, c) => n + points(c), 0);

// ---------- Random (seeded, so a hand can be replayed in a test) ----------

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(cards, rand) {
  const a = [...cards];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- Meld ----------

// Every meld in a hand. A card may count in melds of different kinds; a run's king and queen are not also a marriage.
export function meldOf(hand, trump) {
  const at = Array.from({ length: 4 }, () => Array.from({ length: 6 }, () => []));
  for (const c of hand) at[suitOf(c)][rankOf(c)].push(c);
  const M = RULES.meld;
  const items = [];
  const add = (name, pts, cards) => items.push({ name, points: pts, cards });

  const runs = Math.min(...[0, 1, 2, 3, 4].map((r) => at[trump][r].length));
  if (runs) add(runs > 1 ? 'Double run' : 'Run', M.run[runs], [0, 1, 2, 3, 4].flatMap((r) => at[trump][r].slice(0, runs)));
  for (let s = 0; s < 4; s++) {
    const pairs = Math.min(at[s][KING].length, at[s][QUEEN].length);
    for (let i = s === trump ? runs : 0; i < pairs; i++) {
      add(s === trump ? 'Royal marriage' : `Marriage ${SUITS[s]}`, s === trump ? M.royalMarriage : M.marriage, [at[s][KING][i], at[s][QUEEN][i]]);
    }
  }
  for (const a of M.around) {
    const n = Math.min(...at.map((suit) => suit[a.rank].length));
    if (n) add(n > 1 ? `Double ${a.name.toLowerCase()}` : a.name, a.points[n], at.flatMap((suit) => suit[a.rank].slice(0, n)));
  }
  const p = Math.min(at[SPADES][QUEEN].length, at[DIAMONDS][JACK].length);
  if (p) add(p > 1 ? 'Double pinochle' : 'Pinochle', M.pinochle[p], [...at[SPADES][QUEEN].slice(0, p), ...at[DIAMONDS][JACK].slice(0, p)]);
  for (const c of at[trump][NINE]) add('Dix', M.dix, [c]);
  return { items, total: items.reduce((n, m) => n + m.points, 0) };
}

// ---------- Tricks ----------

export function beats(a, b, trump) {
  if (suitOf(a) === suitOf(b)) return rankOf(a) < rankOf(b); // the first of two identical cards wins
  return suitOf(a) === trump;
}

export function winning(trick, trump) {
  let w = trick[0];
  for (const p of trick) if (beats(p.card, w.card, trump)) w = p;
  return w;
}

export function legalCards(hand, trick, trump, mustBeat = RULES.mustBeat) {
  if (!trick.length) return hand;
  const led = suitOf(trick[0].card);
  const top = winning(trick, trump).card;
  const follow = hand.filter((c) => suitOf(c) === led);
  const best = (cards, forced) => {
    const over = forced ? cards.filter((c) => beats(c, top, trump)) : [];
    return over.length ? over : cards;
  };
  if (follow.length) return best(follow, mustBeat === 'always' || led === trump);
  const trumps = hand.filter((c) => suitOf(c) === trump);
  if (trumps.length) return best(trumps, mustBeat === 'always');
  return hand;
}

// ---------- Scoring a hand ----------

// Meld only counts if you take a trick. The bidder scores everything on making the bid and loses the bid otherwise.
export function scoreHand({ bid, bidder, melds, trickPoints, tricksWon, buriedPoints }) {
  return trickPoints.map((taken, s) => {
    const meld = tricksWon[s] ? melds[s] : 0;
    const tricks = taken + (s === bidder ? buriedPoints : 0);
    const total = meld + tricks;
    const set = s === bidder && total < bid;
    return { meld, tricks, total, set, delta: set ? -bid : total };
  });
}

// ---------- The game ----------

const next = (seat) => (seat + 1) % RULES.seats;
const zeros = () => Array(RULES.seats).fill(0);

export function newGame({ players, target = RULES.defaultTarget, mustBeat = RULES.mustBeat, seed, dealer = 2 }) {
  if (!Array.isArray(players) || players.length !== RULES.seats) throw new Error('pinochle needs three players');
  if (players.every((p) => p.ai)) throw new Error('at least one player must be a person');
  const state = {
    players: players.map((p) => ({ name: p.name, ai: Boolean(p.ai) })), target, mustBeat, seed: seed >>> 0,
    handNo: 0, dealer, scores: zeros(), winner: null,
  };
  return deal(state);
}

function deal(s) {
  const deck = shuffle(DECK, rng((s.seed + Math.imul(s.handNo + 1, 0x9e3779b1)) >>> 0));
  const n = RULES.handSize;
  return Object.assign(s, {
    phase: 'bid', turn: next(s.dealer),
    hands: [0, 1, 2].map((i) => deck.slice(i * n, (i + 1) * n)), kitty: deck.slice(3 * n), buried: [],
    bid: 0, bidder: null, passed: [false, false, false], bids: [null, null, null], forced: false,
    trump: null, melds: null, plays: [], trick: [], trickPoints: zeros(), tricksWon: zeros(), result: null,
  });
}

export const nextBid = (s) => (s.bid ? s.bid + RULES.bidStep : RULES.minBid);
export const currentLegal = (s) => legalCards(s.hands[s.turn], s.trick, s.trump, s.mustBeat);

function winAuction(s, seat, amount, forced) {
  Object.assign(s, { bidder: seat, bid: amount, forced, phase: 'trump', turn: seat });
  s.bids[seat] = amount;
  s.hands[seat] = [...s.hands[seat], ...s.kitty];
}

const ACTIONS = {
  bid(s, { amount }) {
    if (!Number.isInteger(amount) || amount < nextBid(s) || amount % RULES.bidStep) throw new Error(`bid must be at least ${nextBid(s)}, in steps of ${RULES.bidStep}`);
    s.bid = amount;
    s.bidder = s.turn;
    s.bids[s.turn] = amount;
    advanceAuction(s);
  },
  pass(s) {
    s.passed[s.turn] = true;
    advanceAuction(s);
  },
  trump(s, { suit }) {
    if (![0, 1, 2, 3].includes(suit)) throw new Error('no such suit');
    s.trump = suit;
    s.phase = 'bury';
  },
  bury(s, { cards }) {
    const hand = s.hands[s.turn];
    if (!Array.isArray(cards) || cards.length !== RULES.kittySize || new Set(cards).size !== cards.length || !cards.every((c) => hand.includes(c))) throw new Error(`bury exactly ${RULES.kittySize} of your cards`);
    s.buried = [...cards];
    s.hands[s.turn] = hand.filter((c) => !cards.includes(c));
    s.melds = s.hands.map((h) => meldOf(h, s.trump));
    s.phase = 'meld';
  },
  startPlay(s) {
    s.phase = 'play';
    s.turn = s.bidder;
  },
  play(s, { card }) {
    if (!currentLegal(s).includes(card)) throw new Error('that card is not allowed on this trick');
    s.hands[s.turn] = s.hands[s.turn].filter((c) => c !== card);
    s.trick.push({ seat: s.turn, card });
    s.plays.push({ seat: s.turn, card });
    if (s.trick.length === RULES.seats) s.phase = 'trick';
    else s.turn = next(s.turn);
  },
  collect(s) {
    const { seat } = winning(s.trick, s.trump);
    const last = s.hands.every((h) => !h.length);
    s.trickPoints[seat] += sumPoints(s.trick.map((p) => p.card)) + (last ? RULES.lastTrick : 0);
    s.tricksWon[seat] += 1;
    s.trick = [];
    s.turn = seat;
    if (last) finishHand(s);
    else s.phase = 'play';
  },
  nextHand(s) {
    s.dealer = next(s.dealer);
    s.handNo += 1;
    deal(s);
  },
};
const PHASE = { bid: 'bid', pass: 'bid', trump: 'trump', bury: 'bury', startPlay: 'meld', play: 'play', collect: 'trick', nextHand: 'handEnd' };

function advanceAuction(s) {
  const live = [0, 1, 2].filter((i) => !s.passed[i]);
  if (live.length === 1 && s.bidder !== null) return winAuction(s, s.bidder, s.bid, false);
  if (live.length === 1) return winAuction(s, live[0], RULES.minBid, true); // nobody bid: the dealer is stuck with it
  do s.turn = next(s.turn); while (s.passed[s.turn]);
}

function finishHand(s) {
  s.result = scoreHand({
    bid: s.bid, bidder: s.bidder, melds: s.melds.map((m) => m.total), trickPoints: s.trickPoints, tricksWon: s.tricksWon, buriedPoints: sumPoints(s.buried),
  });
  s.scores = s.scores.map((n, i) => n + s.result[i].delta);
  s.winner = findWinner(s);
  s.phase = s.winner === null ? 'handEnd' : 'gameEnd';
}

// The bidder goes out first; otherwise the highest score at or over the target. A tie at the top plays another hand.
export function findWinner({ scores, target, bidder }) {
  if (scores[bidder] >= target) return bidder;
  const top = Math.max(...scores);
  if (top < target) return null;
  const at = scores.flatMap((n, i) => (n === top ? [i] : []));
  return at.length === 1 ? at[0] : null;
}

// Returns a new state; the old one is untouched. Throws on anything the rules don't allow.
export function act(state, action) {
  if (!Object.hasOwn(PHASE, action.type)) throw new Error(`unknown action ${action.type}`);
  if (state.phase !== PHASE[action.type]) throw new Error(`cannot ${action.type} during ${state.phase}`);
  const s = structuredClone(state);
  ACTIONS[action.type](s, action);
  return s;
}

// What one player is allowed to know. The computer players decide from this and nothing else.
export function viewFor(s, seat) {
  const shown = s.phase !== 'bid';
  return {
    seat, phase: s.phase, turn: s.turn, dealer: s.dealer, handNo: s.handNo, target: s.target, mustBeat: s.mustBeat, scores: [...s.scores],
    hand: [...s.hands[seat]], kitty: shown ? [...s.kitty] : null, buried: seat === s.bidder ? [...s.buried] : null,
    bid: s.bid, bidder: s.bidder, passed: [...s.passed], minNext: nextBid(s), trump: s.trump,
    melds: s.melds ? structuredClone(s.melds) : null, plays: structuredClone(s.plays), trick: structuredClone(s.trick),
    trickPoints: [...s.trickPoints], tricksWon: [...s.tricksWon],
  };
}

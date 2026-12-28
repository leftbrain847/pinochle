// The computer players. decide(view) sees only what viewFor() allows: its own hand and what is on the table.
// Bidding averages over possible kitties; card play deals the unseen cards many ways and plays each one out.
import { DECK, RULES, beats, legalCards, meldOf, points, rankOf, rng, scoreHand, shuffle, suitOf, sumPoints, winning } from './engine.mjs';

export const AI = {
  kittySamples: 40, // possible kitties looked at before bidding
  playSamples: 36, // ways of dealing the unseen cards tried per card played
  bidMargin: -15, // points added (negative) or held back from the estimate; -15 makes about 4 bids in 5 in self-play
  rivalWeight: 0.5, // how much the other two players' gains count against a card
  dealTries: 25, // attempts to respect every known void before giving up on them
  // Points a bidder can expect from tricks and the kitty, by what the final 15 cards hold (fitted by self-play).
  tricks: { base: -40, trump: 14, trumpAce: 16, trumpTen: 11, ace: 16, ten: 2, void: 10 },
};

export function features(hand, trump) {
  const f = { base: 1, trump: 0, trumpAce: 0, trumpTen: 0, ace: 0, ten: 0, void: 0 };
  const len = [0, 0, 0, 0];
  for (const c of hand) {
    const t = suitOf(c) === trump;
    len[suitOf(c)]++;
    if (t) f.trump++;
    if (rankOf(c) === 0) f[t ? 'trumpAce' : 'ace']++;
    if (rankOf(c) === 1) f[t ? 'trumpTen' : 'ten']++;
  }
  f.void = len.filter((n, s) => !n && s !== trump).length;
  return f;
}

export function trickEstimate(hand, trump) {
  const f = features(hand, trump);
  return Object.entries(AI.tricks).reduce((n, [k, w]) => n + w * f[k], 0);
}

const worth = (hand, trump) => meldOf(hand, trump).total + trickEstimate(hand, trump);

// Best three cards to put away, given 18 cards and a trump suit. Cards doing nothing in a meld go first.
export function chooseBury(hand, trump) {
  const melded = new Set(meldOf(hand, trump).items.flatMap((m) => m.cards));
  const spare = hand.filter((c) => !melded.has(c) && suitOf(c) !== trump);
  const pool = spare.length >= RULES.kittySize ? spare : hand;
  let best = null;
  for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) for (let k = j + 1; k < pool.length; k++) {
    const cards = [pool[i], pool[j], pool[k]];
    const value = worth(hand.filter((c) => !cards.includes(c)), trump) + sumPoints(cards);
    if (!best || value > best.value) best = { cards, value };
  }
  return best;
}

export function chooseTrump(hand) {
  return [0, 1, 2, 3].map((suit) => ({ suit, value: chooseBury(hand, suit).value })).reduce((a, b) => (b.value > a.value ? b : a));
}

export function handValue(hand, rand) {
  const unseen = DECK.filter((c) => !hand.includes(c));
  let sum = 0;
  for (let i = 0; i < AI.kittySamples; i++) {
    const full = [...hand, ...shuffle(unseen, rand).slice(0, RULES.kittySize)];
    sum += Math.max(...[0, 1, 2, 3].map((t) => worth(full, t)));
  }
  return sum / AI.kittySamples;
}

// ---------- Card play ----------

// A quick, sensible card for playing a deal out: take points cheaply, throw away nothing worth having.
export function quickCard(hand, trick, trump, mustBeat) {
  const legal = legalCards(hand, trick, trump, mustBeat);
  if (legal.length === 1) return legal[0];
  const low = (cards) => cards.reduce((a, b) => (keep(b, trump) < keep(a, trump) ? b : a));
  if (!trick.length) return legal.find((c) => rankOf(c) === 0) ?? low(legal);
  const top = winning(trick, trump).card;
  const over = legal.filter((c) => beats(c, top, trump));
  const under = legal.filter((c) => !over.includes(c));
  if (over.length && trick.length === RULES.seats - 1) {
    const counters = over.filter((c) => points(c));
    return counters.length ? counters.reduce((a, b) => (rankOf(b) > rankOf(a) ? b : a)) : low(over);
  }
  if (over.length) return over.find((c) => rankOf(c) === 0) ?? (under.length ? low(under) : low(over));
  return low(under);
}
const keep = (c, trump) => points(c) + (5 - rankOf(c)) + (suitOf(c) === trump ? 8 : 0);

// Suits each player has shown they don't hold.
export function knownVoids(plays, trump) {
  const out = [0, 1, 2].map(() => new Set());
  for (let i = 0; i < plays.length; i++) {
    const led = suitOf(plays[i - (i % RULES.seats)].card);
    const { seat, card } = plays[i];
    if (suitOf(card) === led) continue;
    out[seat].add(led);
    if (suitOf(card) !== trump) out[seat].add(trump);
  }
  return out;
}

// One way the unseen cards could lie. Slot 3 is the buried pile, for players who didn't bury it.
export function dealUnseen(view, rand) {
  const { seat, bidder, trump, plays, melds, kitty } = view;
  const played = new Set(plays.map((p) => p.card));
  const mine = new Set([...view.hand, ...(view.buried ?? [])]);
  const left = [0, 1, 2].map((s) => (s === seat ? 0 : RULES.handSize - plays.filter((p) => p.seat === s).length));
  left.push(view.buried ? 0 : RULES.kittySize);
  const fixed = new Map();
  melds.forEach((m, s) => { if (s !== seat) for (const it of m.items) for (const c of it.cards) if (!played.has(c)) fixed.set(c, s); });
  const voids = knownVoids(plays, trump);
  const unseen = DECK.filter((c) => !played.has(c) && !mine.has(c));
  const can = (c, slot, strict) => {
    if (slot === 3) return true;
    if (kitty.includes(c) && slot !== bidder) return false;
    return !strict || !voids[slot].has(suitOf(c));
  };
  for (let t = 0; t <= AI.dealTries; t++) {
    const strict = t < AI.dealTries;
    const hands = [[], [], [], []];
    const room = [...left];
    for (const [c, s] of fixed) { hands[s].push(c); room[s]--; }
    const slots = (c) => [0, 1, 2, 3].filter((s) => room[s] > 0 && can(c, s, strict));
    const free = shuffle(unseen.filter((c) => !fixed.has(c)), rand).map((c) => ({ c, n: slots(c).length })).sort((a, b) => a.n - b.n);
    let ok = true;
    for (const { c } of free) {
      let open = slots(c);
      if (!open.length) {
        if (strict) { ok = false; break; }
        open = [0, 1, 2, 3].filter((s) => room[s] > 0);
      }
      let r = rand() * open.reduce((n, s) => n + room[s], 0);
      const s = open.find((x) => (r -= room[x]) < 0) ?? open.at(-1);
      hands[s].push(c);
      room[s]--;
    }
    if (ok) return { hands: hands.slice(0, 3).map((h, s) => (s === seat ? [...view.hand] : h)), buried: view.buried ?? hands[3] };
  }
  throw new Error('unseen cards do not add up');
}

export function playOut({ hands, trick, turn, trump, mustBeat, trickPoints, tricksWon }, first) {
  const h = hands.map((x) => [...x]);
  const pts = [...trickPoints];
  const won = [...tricksWon];
  let t = [...trick];
  let card = first;
  while (true) {
    card ??= quickCard(h[turn], t, trump, mustBeat);
    h[turn].splice(h[turn].indexOf(card), 1);
    t.push({ seat: turn, card });
    card = undefined;
    if (t.length < RULES.seats) { turn = (turn + 1) % RULES.seats; continue; }
    const w = winning(t, trump).seat;
    pts[w] += sumPoints(t.map((p) => p.card));
    won[w]++;
    t = [];
    turn = w;
    if (!h[w].length) { pts[w] += RULES.lastTrick; return { trickPoints: pts, tricksWon: won }; }
  }
}

export function chooseCard(view, rand) {
  const legal = legalCards(view.hand, view.trick, view.trump, view.mustBeat);
  const options = legal.filter((c) => !(c % 2 && legal.includes(c - 1))); // identical twins: try one
  if (options.length === 1) return options[0];
  const totals = options.map(() => 0);
  const melds = view.melds.map((m) => m.total);
  for (let i = 0; i < AI.playSamples; i++) {
    const { hands, buried } = dealUnseen(view, rand);
    options.forEach((card, k) => {
      const end = playOut({ ...view, hands }, card);
      const r = scoreHand({ bid: view.bid, bidder: view.bidder, melds, ...end, buriedPoints: sumPoints(buried) });
      r.forEach((x, s) => { totals[k] += s === view.seat ? x.delta : -AI.rivalWeight * x.delta; });
    });
  }
  return options[totals.indexOf(Math.max(...totals))];
}

export function decide(view) {
  const rand = rng(Math.imul(view.handNo + 1, 7919) + view.plays.length * 31 + view.seat + view.hand.reduce((n, c) => n * 3 + c, 0));
  if (view.phase === 'bid') {
    return handValue(view.hand, rand) - AI.bidMargin >= view.minNext ? { type: 'bid', amount: view.minNext } : { type: 'pass' };
  }
  if (view.phase === 'trump') return { type: 'trump', suit: chooseTrump(view.hand).suit };
  if (view.phase === 'bury') return { type: 'bury', cards: chooseBury(view.hand, view.trump).cards };
  if (view.phase === 'play') return { type: 'play', card: chooseCard(view, rand) };
  throw new Error(`nothing to decide during ${view.phase}`);
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DECK, RANKS, RULES, SUITS, act, findWinner, legalCards, meldOf, newGame, nextBid, scoreHand, sumPoints, viewFor, winning } from '../src/engine.mjs';

// 'A♠ 10♠ A♠' -> card numbers; a repeat takes the second copy
const cards = (text) => {
  const seen = new Set();
  return text.split(' ').map((t) => {
    const base = SUITS.indexOf(t.at(-1)) * 12 + RANKS.indexOf(t.slice(0, -1)) * 2;
    const c = seen.has(base) ? base + 1 : base;
    seen.add(c);
    return c;
  });
};
const [S, H, C, D] = [0, 1, 2, 3];
const players = [{ name: 'Ann' }, { name: 'Bo', ai: true }, { name: 'Cy', ai: true }];
const game = (o = {}) => newGame({ players, seed: 7, dealer: 2, ...o });
const total = (text, trump) => meldOf(cards(text), trump).total;
const trick = (text) => cards(text).map((card, seat) => ({ seat, card }));

test('deals 15 cards each and a 3-card kitty from 48 distinct cards; same seed, same deal', () => {
  const g = game();
  assert.deepEqual(g.hands.map((h) => h.length), [15, 15, 15]);
  assert.deepEqual([...g.hands.flat(), ...g.kitty].sort((a, b) => a - b), DECK);
  assert.deepEqual(game().hands, g.hands);
  assert.notDeepEqual(game({ seed: 8 }).hands, g.hands);
});

test('counts every meld', () => {
  assert.equal(total('A♠ 10♠ K♠ Q♠ J♠', S), 150);
  assert.equal(total('A♠ 10♠ K♠ Q♠ J♠', H), 20);
  assert.equal(total('A♠ 10♠ K♠ Q♠ J♠ K♠ Q♠', S), 190, 'a second king and queen are a royal marriage');
  assert.equal(total('A♠ 10♠ K♠ Q♠ J♠ K♠', S), 150, 'a lone extra king is nothing');
  assert.equal(total('A♠ A♠ 10♠ 10♠ K♠ K♠ Q♠ Q♠ J♠ J♠', S), 1500);
  assert.equal(total('K♥ Q♥', H), 40);
  assert.equal(total('K♥ Q♥ K♥ Q♥', S), 40);
  assert.equal(total('9♣ 9♣ 9♦', C), 20);
  assert.equal(total('Q♠ J♦', H), 40);
  assert.equal(total('Q♠ Q♠ J♦ J♦', H), 300);
  assert.equal(total('A♠ A♥ A♣ A♦', S), 100);
  assert.equal(total('A♠ A♥ A♣ A♦ A♠ A♥ A♣ A♦', S), 1000);
  assert.equal(total('K♠ K♥ K♣ K♦ Q♠ Q♥ Q♣ Q♦', S), 80 + 60 + 40 + 20 * 3);
  assert.equal(total('J♠ J♥ J♣ J♦ Q♠', H), 80, 'jacks around and a pinochle share a jack');
});

test('tricks: highest of the led suit, trump over all, first of two identical cards', () => {
  assert.equal(winning(trick('K♥ 10♥ Q♥'), S).seat, 1);
  assert.equal(winning(trick('A♥ 9♠ A♥'), S).seat, 1);
  assert.equal(winning(trick('A♥ A♥ K♣'), S).seat, 0);
});

test('must follow suit, must trump when out, must beat a trump lead', () => {
  const legal = (hand, led, trump, beat) => legalCards(cards(hand), trick(led), trump, beat);
  assert.deepEqual(legal('A♥ 9♥ A♠', 'K♥', S), cards('A♥ 9♥'), 'a plain lead need not be beaten');
  assert.deepEqual(legal('A♥ 9♥ A♠', 'K♥', S, 'always'), cards('A♥'));
  assert.deepEqual(legal('9♠ A♣', 'K♥', S), cards('9♠'));
  assert.deepEqual(legal('A♣ 9♦', 'K♥', S), cards('A♣ 9♦'));
  assert.deepEqual(legal('A♠ 9♠ A♣', 'K♠', S), cards('A♠'));
  assert.deepEqual(legal('J♠ 9♠ A♣', 'K♠', S), cards('J♠ 9♠'), 'cannot beat it: any trump');
  assert.deepEqual(legal('A♥ 9♥', 'K♥ 9♠', S, 'always'), cards('A♥ 9♥'), 'already trumped: any heart');
  assert.deepEqual(legal('A♠ 9♠', 'K♥ J♠', S), cards('A♠ 9♠'), 'no need to overtrump');
  assert.deepEqual(legal('A♠ 9♠', 'K♥ J♠', S, 'always'), cards('A♠'));
});

test('auction: rises in steps, passing is final, last one in takes the kitty', () => {
  let g = game();
  assert.equal(g.turn, 0, 'left of the dealer starts');
  assert.throws(() => act(g, { type: 'bid', amount: 190 }), /at least 200/);
  assert.throws(() => act(g, { type: 'bid', amount: 205 }), /steps of 10/);
  g = act(g, { type: 'bid', amount: 200 });
  assert.equal(nextBid(g), 210);
  g = act(g, { type: 'pass' });
  g = act(g, { type: 'bid', amount: 230 });
  assert.equal(g.turn, 0, 'skips the player who passed');
  g = act(g, { type: 'pass' });
  assert.deepEqual([g.phase, g.bidder, g.bid, g.hands[2].length, g.forced], ['trump', 2, 230, 18, false]);
});

test('nobody bids: the dealer plays for the minimum', () => {
  let g = game();
  g = act(act(g, { type: 'pass' }), { type: 'pass' });
  assert.deepEqual([g.phase, g.bidder, g.bid, g.forced], ['trump', g.dealer, RULES.minBid, true]);
});

test('actions out of turn or against the rules are refused and leave the state alone', () => {
  const g = game();
  const before = JSON.stringify(g);
  assert.throws(() => act(g, { type: 'play', card: g.hands[0][0] }), /cannot play during bid/);
  assert.throws(() => act(g, { type: 'constructor' }), /unknown action/);
  let b = act(act(act(g, { type: 'bid', amount: 200 }), { type: 'pass' }), { type: 'pass' });
  b = act(b, { type: 'trump', suit: H });
  const own = b.hands[0];
  assert.throws(() => act(b, { type: 'bury', cards: own.slice(0, 2) }), /exactly 3/);
  assert.throws(() => act(b, { type: 'bury', cards: [own[0], own[0], own[1]] }), /exactly 3/);
  assert.throws(() => act(b, { type: 'bury', cards: [own[0], own[1], b.hands[1][0]] }), /exactly 3/);
  assert.equal(JSON.stringify(g), before);
});

test('scoring: made, set, buried counters, and no meld without a trick', () => {
  const base = { bid: 250, bidder: 0, melds: [100, 40, 60], trickPoints: [140, 90, 0], tricksWon: [9, 6, 0], buriedPoints: 20 };
  assert.deepEqual(scoreHand(base).map((r) => r.delta), [260, 130, 0]);
  const set = scoreHand({ ...base, bid: 270 });
  assert.equal(set[0].set, true);
  assert.equal(set[0].delta, -270);
  assert.equal(scoreHand({ ...base, bid: 260 })[0].set, false, 'exactly the bid makes it');
});

test('winning: bidder out first, else highest, a tie plays on', () => {
  assert.equal(findWinner({ scores: [1010, 1200, 0], target: 1000, bidder: 0 }), 0);
  assert.equal(findWinner({ scores: [900, 1200, 1100], target: 1000, bidder: 0 }), 1);
  assert.equal(findWinner({ scores: [900, 1100, 1100], target: 1000, bidder: 0 }), null);
  assert.equal(findWinner({ scores: [900, 990, 0], target: 1000, bidder: 0 }), null);
});

test('counters add up to 240 in the deck', () => assert.equal(sumPoints(DECK), 240));

test('a player view never holds another hand, the hidden kitty or the buried cards', () => {
  let g = game();
  assert.equal(viewFor(g, 0).kitty, null);
  assert.ok(!('hands' in viewFor(g, 0)) && !('seed' in viewFor(g, 0)));
  g = act(act(act(g, { type: 'bid', amount: 200 }), { type: 'pass' }), { type: 'pass' });
  g = act(g, { type: 'trump', suit: D });
  g = act(g, { type: 'bury', cards: g.hands[0].slice(0, 3) });
  assert.equal(viewFor(g, 1).buried, null);
  assert.equal(viewFor(g, 0).buried.length, 3);
});

test('needs three players, at least one a person', () => {
  assert.throws(() => game({ players: players.slice(1) }), /three players/);
  assert.throws(() => game({ players: players.map(() => ({ name: 'x', ai: true })) }), /a person/);
});

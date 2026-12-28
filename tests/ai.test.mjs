import { test } from 'node:test';
import assert from 'node:assert/strict';
import { act, legalCards, newGame, rng, suitOf, sumPoints, viewFor } from '../src/engine.mjs';
import { chooseBury, dealUnseen, decide, knownVoids } from '../src/ai.mjs';
import { parseGame } from '../src/settings.mjs';

const players = [{ name: 'Ann' }, { name: 'Bo', ai: true }, { name: 'Cy', ai: true }];

// Every seat is played by the computer; check() sees each state on the way.
function playGame(opts, check = () => {}, maxHands = 60) {
  let g = newGame({ players, ...opts });
  while (g.phase !== 'gameEnd') {
    check(g);
    if (g.phase === 'meld') g = act(g, { type: 'startPlay' });
    else if (g.phase === 'trick') g = act(g, { type: 'collect' });
    else if (g.phase === 'handEnd') g = act(g, { type: 'nextHand' });
    else g = act(g, decide(viewFor(g, g.turn)));
    assert.ok(g.handNo < maxHands, 'the game must end');
  }
  check(g);
  return g;
}

for (const mustBeat of ['trump', 'always']) {
  test(`whole games run from deal to winner (must beat: ${mustBeat})`, () => {
    for (let seed = 1; seed <= 4; seed++) {
      const end = playGame({ seed, mustBeat, dealer: seed % 3 }, (g) => {
        assert.ok(parseGame(JSON.stringify(g)), `a game saved during ${g.phase} loads again`);
        if (g.result) assert.equal(g.trickPoints.reduce((a, b) => a + b) + sumPoints(g.buried), 250, 'a hand is worth 250');
      });
      assert.ok(Math.max(...end.scores) >= end.target);
      assert.notEqual(end.winner, null);
    }
  });
}

test('sampled deals fit everything the player can see', () => {
  const rand = rng(1);
  playGame({ seed: 11 }, (g) => {
    if (g.phase !== 'play') return;
    const view = viewFor(g, g.turn);
    const { hands, buried } = dealUnseen(view, rand);
    assert.deepEqual(hands.map((h) => h.length), g.hands.map((h) => h.length));
    const all = [...hands.flat(), ...buried, ...g.plays.map((p) => p.card)];
    assert.equal(new Set(all).size, 48);
    assert.deepEqual(hands[g.turn], g.hands[g.turn]);
  });
});

test('known voids are true of the real hands', () => {
  playGame({ seed: 12 }, (g) => {
    if (g.phase !== 'play') return;
    knownVoids(g.plays, g.trump).forEach((suits, seat) => suits.forEach((s) => assert.ok(!g.hands[seat].some((c) => suitOf(c) === s))));
  });
});

test('no decision in a whole game changes when the hidden cards are dealt another way', () => {
  const rand = rng(3);
  playGame({ seed: 21, target: 500 }, (g) => {
    if (!['trump', 'bury', 'play'].includes(g.phase)) return;
    const view = viewFor(g, g.turn);
    const other = structuredClone(g);
    if (g.phase === 'play') Object.assign(other, dealUnseen(view, rand));
    else { const [a, b] = [0, 1, 2].filter((i) => i !== g.turn); [other.hands[a], other.hands[b]] = [other.hands[b], other.hands[a]]; }
    assert.deepEqual(decide(viewFor(other, g.turn)), decide(view));
  });
});

test('a computer player decides the same whatever the hidden cards are', () => {
  let g = newGame({ players, seed: 5 });
  const swapped = structuredClone(g);
  [swapped.hands[1], swapped.hands[2]] = [swapped.hands[2], swapped.hands[1]];
  assert.deepEqual(decide(viewFor(g, 0)), decide(viewFor(swapped, 0)));
  g = act(act(act(g, { type: 'bid', amount: 200 }), { type: 'pass' }), { type: 'pass' });
  const { cards } = chooseBury(g.hands[0], 1);
  assert.equal(new Set(cards).size, 3);
  assert.ok(cards.every((c) => g.hands[0].includes(c)));
  assert.equal(legalCards(g.hands[0], [], 1).length, 18);
});

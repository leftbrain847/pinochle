import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { build } from '../scripts/build.mjs';
import { newGame } from '../src/engine.mjs';
import { SETUP, defaultSetup, gameNames, parseGame, parseSetup, seatName } from '../src/settings.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('builds one page that fetches nothing, and a site with an offline copy', () => {
  const out = mkdtempSync(join(tmpdir(), 'pinochle-'));
  try {
    const html = readFileSync(build(root, out), 'utf8');
    const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
    new vm.Script(script); // parses as one classic script
    assert.doesNotMatch(script, /^\s*(import|export)\s/m);
    assert.doesNotMatch(html, /https?:|\bfetch\(|<link|\ssrc=|@import|url\(|serviceWorker|\/\*(STYLE|SCRIPT)\*\/|<!--HEAD-->/);
    const sw = readFileSync(join(out, 'dist/site/sw.js'), 'utf8');
    new vm.Script(sw);
    assert.match(sw, /cache: 'reload'/);
    assert.match(sw, /\$\{PREFIX\}[0-9a-f]{12}`/);
    assert.match(readFileSync(join(out, 'dist/site/index.html'), 'utf8'), /serviceWorker\.register\('sw\.js'\)/);
  } finally { rmSync(out, { recursive: true }); }
});

test('saved choices fall back one at a time, and one seat is always a person', () => {
  assert.deepEqual(parseSetup(null), defaultSetup());
  assert.deepEqual(parseSetup('{oops'), defaultSetup());
  const s = parseSetup(JSON.stringify({ players: [{ name: 'x'.repeat(50), ai: true }, { ai: true }, { ai: true }], target: 7, mustBeat: 'always' }));
  assert.deepEqual([s.players[0].ai, s.players[0].name.length, s.target, s.mustBeat], [false, SETUP.nameMax, 1000, 'always']);
  assert.equal(seatName({ name: '  ', ai: true }, 1), 'Bea');
  assert.deepEqual(gameNames([{ name: 'Ann' }, { name: 'Ann ' }, { name: '', ai: true }]), ['Ann', 'Ann (2)', 'Cal']);
});

test('a damaged save is ignored', () => {
  const g = newGame({ players: defaultSetup().players, seed: 1 });
  assert.deepEqual(parseGame(JSON.stringify(g)), g);
  assert.equal(parseGame(null), null);
  assert.equal(parseGame('{}'), null);
  g.hands[0][0] = g.hands[0][1];
  assert.equal(parseGame(JSON.stringify(g)), null);
});

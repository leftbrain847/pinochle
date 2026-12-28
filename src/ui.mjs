// The page: draws the state, takes taps, runs the computer players and hides hands when the device changes hands.
// Rules live in engine.mjs, the computer players in ai.mjs, saved choices in settings.mjs.
import { RANK_NAMES, RULES, SUITS, SUIT_NAMES, act, cardName, currentLegal, meldOf, newGame, nextBid, rankOf, suitOf, viewFor, winning } from './engine.mjs';
import { decide } from './ai.mjs';
import { SETUP, parseGame, gameNames, parseSetup, seatName } from './settings.mjs';

export const UI = {
  aiDelayMs: 650, // a computer player's pause before it acts
  trickMs: 1300, // how long a finished trick stays on the table
  settleMs: 400, // a new screen ignores taps this long, so a double tap can't skip it
  cardWidth: 52, // px; matches .card in style.css
  suitOrder: [0, 1, 2, 3], // black and red alternate
};

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage blocked: the game lasts this visit */ } },
};

// Names are typed by players, so everything goes in as text, never as HTML.
function el(tag, props = {}, ...kids) {
  const { cls, on, ...rest } = props;
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (on) n.addEventListener('click', on);
  for (const [k, v] of Object.entries(rest)) { if (k in n) n[k] = v; else n.setAttribute(k, v); }
  n.append(...kids.filter((k) => k !== null && k !== undefined && k !== false));
  return n;
}
const button = (label, on, cls = '', props = {}) => el('button', { type: 'button', cls, on, ...props }, label);

let setup = parseSetup(store.get(SETUP.key));
let game = parseGame(store.get(SETUP.saveKey));
let shown = null; // the person whose cards are face up
let picked = []; // cards lifted out of the hand
let bidAmount = 0;
let timer = 0;
let phaseAt = 0; // when the current screen appeared

const people = () => game.players.flatMap((p, i) => (p.ai ? [] : [i]));
const alone = () => people().length === 1;
const isPublic = () => ['meld', 'handEnd', 'gameEnd'].includes(game.phase);
const nameOf = (i) => game.players[i].name;

function commit(action) {
  const before = game.phase;
  game = act(game, action);
  if (game.phase !== before) phaseAt = performance.now();
  picked = [];
  bidAmount = nextBid(game);
  store.set(SETUP.saveKey, JSON.stringify(game));
  render();
}

const settled = (action) => () => { if (performance.now() - phaseAt >= UI.settleMs) commit(action); };

// ---------- Drawing ----------

function face(card, { small = false, cls = '', tag = 'div', ...rest } = {}) {
  const suit = SUITS[suitOf(card)];
  const label = `${RANK_NAMES[rankOf(card)]} of ${SUIT_NAMES[suitOf(card)]}`;
  return el(tag, { cls: `card s${suitOf(card)} ${small ? 'small' : ''} ${cls}`, 'aria-label': label, ...(tag === 'div' ? { role: 'img' } : { type: 'button' }), ...rest },
    el('span', { cls: 'r' }, cardName(card).slice(0, -1)), el('span', { cls: 's' }, suit), el('span', { cls: 'm' }, suit));
}

const sorted = (cards) => [...cards].sort((a, b) => UI.suitOrder.indexOf(suitOf(a)) - UI.suitOrder.indexOf(suitOf(b)) || a - b);

function drawSeats() {
  $('seats').replaceChildren(...game.players.map((p, i) => {
    const acting = !isPublic() && game.phase !== 'trick' && i === game.turn;
    let note = i === game.dealer ? 'Dealer' : '\u00a0';
    if (game.phase === 'bid') note = game.passed[i] ? 'Passed' : game.bids[i] ? `Bid ${game.bids[i]}` : note;
    else if (game.phase === 'play' || game.phase === 'trick') note = `${game.tricksWon[i]} trick${game.tricksWon[i] === 1 ? '' : 's'}`;
    else if (i === game.bidder) note = `Bid ${game.bid}`;
    return el('div', { cls: `seat ${acting ? 'turn' : ''}` }, el('span', {}, p.name), el('b', {}, String(game.scores[i])), el('span', {}, note));
  }));
}

function drawLine() {
  const line = $('line');
  if (game.phase === 'bid') line.replaceChildren(`Hand ${game.handNo + 1} · first to ${game.target}`);
  else line.replaceChildren(el('b', {}, nameOf(game.bidder)), ` bid ${game.bid}`, ...(game.trump === null ? [] : [' · trump ', el('b', { cls: `s${game.trump}` }, `${SUITS[game.trump]} ${SUIT_NAMES[game.trump]}`)]));
}

const center = (title, sub, ...kids) => el('div', { cls: 'center' }, el('p', { cls: 'big' }, title), sub && el('p', { cls: 'sub' }, sub), ...kids);

function drawStage() {
  const stage = $('stage');
  const who = nameOf(game.turn);
  if (game.phase === 'bid') {
    const backs = el('div', { cls: 'row' }, ...game.kitty.map(() => el('div', { cls: 'card back', role: 'img', 'aria-label': 'Kitty card' })));
    stage.replaceChildren(center(game.bid ? `${nameOf(game.bidder)} bids ${game.bid}` : 'Who wants the kitty?', `${who} to bid`, backs));
  } else if (game.phase === 'trump' || game.phase === 'bury') {
    const doing = game.phase === 'trump' ? 'names trump' : `buries ${RULES.kittySize} cards`;
    stage.replaceChildren(center(`${who} ${doing}`, game.forced ? `Everyone passed, so the dealer plays for ${game.bid}.` : 'The kitty', el('div', { cls: 'row' }, ...game.kitty.map((c) => face(c)))));
  } else if (game.phase === 'meld') {
    stage.replaceChildren(...game.melds.map((m, i) => el('div', { cls: 'meld' },
      el('div', { cls: 'meld-head' }, el('span', {}, nameOf(i)), el('span', {}, String(m.total))),
      el('div', { cls: 'meld-row' }, ...sorted([...new Set(m.items.flatMap((x) => x.cards))]).map((c) => face(c, { small: true }))),
      el('p', { cls: 'sub' }, m.items.length ? m.items.map((x) => `${x.name} ${x.points}`).join(' · ') : 'No meld'))));
  } else if (game.phase === 'play' || game.phase === 'trick') {
    // The player at the bottom holds the device; play passes to the left.
    const me = shown ?? (game.players[game.turn].ai ? people()[0] : game.turn);
    const best = game.trick.length ? winning(game.trick, game.trump).seat : -1;
    stage.replaceChildren(el('div', { cls: 'table' }, ...[1, 2, 0].map((d) => {
      const seat = (me + d) % RULES.seats;
      const p = game.trick.find((x) => x.seat === seat);
      return el('div', { cls: 'spot' }, el('span', {}, nameOf(seat)), p ? face(p.card, { cls: seat === best ? 'win' : '' }) : el('div', { cls: 'empty' }));
    })));
  } else drawResult(stage);
  stage.scrollTop = 0;
}

function drawResult(stage) {
  const bidder = game.result[game.bidder];
  const title = game.phase === 'gameEnd' ? `${nameOf(game.winner)} wins the game` : `${nameOf(game.bidder)} ${bidder.set ? 'is set' : 'makes it'}`;
  const row = (tag, cells) => el('tr', {}, ...cells.map((c) => el(tag, {}, c)));
  const table = el('table', { cls: 'score' }, row('th', ['', 'Meld', 'Tricks', 'Hand', 'Score']),
    ...game.result.map((r, i) => row('td', [nameOf(i), String(r.meld), String(r.tricks), `${r.delta < 0 ? '−' : '+'}${Math.abs(r.delta)}`, String(game.scores[i])])));
  stage.replaceChildren(el('div', { cls: 'center', style: 'width:100%' }, el('p', { cls: 'big' }, title), el('p', { cls: 'sub' }, `Bid ${game.bid}, made ${bidder.total}`), table));
}

function drawHand(covered) {
  const box = $('hand');
  box.hidden = isPublic(); // no hands on show: give the table the room
  if (isPublic()) return box.replaceChildren();
  if (covered) {
    const name = nameOf(game.turn);
    return box.replaceChildren(el('div', { cls: 'cover' }, el('p', {}, `Pass to ${name}`),
      button(`I'm ${name}, show my cards`, () => { shown = game.turn; picked = []; render(); }, 'primary', { id: 'reveal' })));
  }
  if (shown === null) return box.replaceChildren();
  const mine = game.turn === shown;
  const cards = sorted(game.hands[shown]);
  const legal = mine && game.phase === 'play' ? currentLegal(game) : cards;
  const limit = game.phase === 'bury' ? RULES.kittySize : 1;
  const canPick = mine && (game.phase === 'play' || game.phase === 'bury');
  const tap = (c) => {
    if (picked.includes(c)) picked = picked.filter((x) => x !== c);
    else if (limit === 1) picked = [c];
    else if (picked.length < limit) picked = [...picked, c];
    render();
  };
  const perRow = cards.length > 8 ? Math.ceil(cards.length / 2) : cards.length;
  const room = box.clientWidth;
  const lap = perRow > 1 ? Math.min(4, (room - UI.cardWidth) / (perRow - 1) - UI.cardWidth) : 0;
  const fan = (row) => el('div', { cls: `fan ${lap < 0 ? 'tight' : ''}`, style: `--lap:${lap}px` }, ...row.map((c) => face(c, {
    tag: 'button', cls: `${picked.includes(c) ? 'up' : ''} ${legal.includes(c) ? '' : 'no'}`, disabled: !canPick || !legal.includes(c), 'aria-pressed': String(picked.includes(c)), on: () => tap(c),
  })));
  box.replaceChildren(...[cards.slice(0, perRow), cards.slice(perRow)].filter((r) => r.length).map(fan));
}

function drawActions(covered) {
  const box = $('actions');
  const note = (text) => box.replaceChildren(el('p', { cls: 'sub' }, text));
  if (game.phase === 'meld') return box.replaceChildren(button(`${nameOf(game.bidder)} leads: start play`, settled({ type: 'startPlay' }), 'primary'));
  if (game.phase === 'handEnd') return box.replaceChildren(button('Next hand', settled({ type: 'nextHand' }), 'primary'));
  if (game.phase === 'gameEnd') return box.replaceChildren(button('New game', openSetup, 'primary'));
  if (game.phase === 'trick') return note(`${nameOf(winning(game.trick, game.trump).seat)} takes the trick`);
  if (covered) return note(`${nameOf(game.turn)}'s turn`);
  if (game.players[game.turn].ai) return note(`${nameOf(game.turn)} is thinking…`);

  if (game.phase === 'bid') {
    const min = nextBid(game);
    bidAmount = Math.max(bidAmount, min);
    const step = (d) => () => { bidAmount = Math.max(min, bidAmount + d); render(); };
    box.replaceChildren(button('Pass', () => commit({ type: 'pass' })),
      button('−', step(-RULES.bidStep), 'step', { disabled: bidAmount <= min, 'aria-label': 'Lower bid' }),
      button('+', step(RULES.bidStep), 'step', { 'aria-label': 'Raise bid' }),
      button(`Bid ${bidAmount}`, () => commit({ type: 'bid', amount: bidAmount }), 'primary'));
  } else if (game.phase === 'trump') {
    box.replaceChildren(...SUITS.map((s, i) => el('button', { type: 'button', cls: `suit s${i}`, 'aria-label': `${SUIT_NAMES[i]} trump`, on: () => commit({ type: 'trump', suit: i }) },
      s, el('small', {}, `meld ${meldOf(game.hands[game.turn], i).total}`))));
  } else if (game.phase === 'bury') {
    const left = RULES.kittySize - picked.length;
    const after = meldOf(game.hands[game.turn].filter((c) => !picked.includes(c)), game.trump).total;
    box.replaceChildren(button(left ? `Pick ${left} to bury (meld ${after})` : `Bury these (meld ${after})`, () => commit({ type: 'bury', cards: picked }), 'primary', { disabled: left > 0 }));
  } else {
    box.replaceChildren(button(picked.length ? `Play ${cardName(picked[0])}` : 'Pick a card', () => commit({ type: 'play', card: picked[0] }), 'primary', { disabled: !picked.length }));
  }
}

function render() {
  clearTimeout(timer);
  if (!game) return;
  const actor = game.players[game.turn];
  if (alone()) [shown] = people();
  else if (isPublic()) shown = null;
  const waiting = !isPublic() && game.phase !== 'trick';
  const covered = waiting && !actor.ai && shown !== game.turn;
  if (covered) shown = null;
  drawSeats();
  drawLine();
  drawStage();
  drawActions(covered);
  drawHand(covered);
  if (!$('setup').hidden || !$('rules').hidden) return; // the game holds still behind a sheet
  if (game.phase === 'trick') timer = setTimeout(() => commit({ type: 'collect' }), UI.trickMs);
  else if (waiting && actor.ai) timer = setTimeout(() => commit(decide(viewFor(game, game.turn))), UI.aiDelayMs);
}

// ---------- Sheets ----------

function segment(options, value, pick, label) {
  return el('div', { cls: 'seg', role: 'group', 'aria-label': label }, ...options.map((o) => button(o.label, () => pick(o.id), `seg-opt ${o.id === value ? 'on' : ''}`, { disabled: Boolean(o.off), 'aria-pressed': String(o.id === value) })));
}

function drawSetup() {
  const persons = setup.players.filter((p) => !p.ai).length;
  const players = setup.players.map((p, i) => {
    const input = el('input', { value: p.name, placeholder: seatName({ ...p, name: '' }, i), maxLength: SETUP.nameMax, 'aria-label': `Seat ${i + 1} name`, autocomplete: 'off' });
    input.addEventListener('input', () => { p.name = input.value; });
    const kinds = [{ id: false, label: 'Person' }, { id: true, label: 'Computer', off: !p.ai && persons === 1 }];
    return el('div', { cls: 'player' }, input, segment(kinds, p.ai, (ai) => { p.ai = ai; drawSetup(); }, `Seat ${i + 1}`));
  });
  const beat = SETUP.mustBeat.find((o) => o.id === setup.mustBeat);
  const block = (title, ...kids) => el('div', { cls: 'set-row' }, el('h3', { cls: 'set-label' }, title), ...kids);
  $('setup-body').replaceChildren(
    block('Players', ...players, el('p', { cls: 'set-blurb' }, persons > 1 ? 'Pass and play: hands stay hidden until each person taps to show theirs.' : 'You against the computer.')),
    block('Play to', segment(RULES.targets.map((t) => ({ id: t, label: String(t) })), setup.target, (t) => { setup.target = t; drawSetup(); }, 'Play to')),
    block('Must beat', segment(SETUP.mustBeat, setup.mustBeat, (m) => { setup.mustBeat = m; drawSetup(); }, 'Must beat'), el('p', { cls: 'set-blurb' }, beat.note)),
  );
}

function openSetup() {
  clearTimeout(timer);
  $('setup-close').hidden = !game;
  $('setup').hidden = false;
  drawSetup();
}

function closeSheets() {
  $('setup').hidden = true;
  $('rules').hidden = true;
  if (game) render(); else openSetup();
}

function start() {
  store.set(SETUP.key, JSON.stringify(setup));
  const names = gameNames(setup.players);
  const players = setup.players.map((p, i) => ({ name: names[i], ai: p.ai }));
  const [seed, dealer] = crypto.getRandomValues(new Uint32Array(2));
  game = newGame({ players, target: setup.target, mustBeat: setup.mustBeat, seed, dealer: dealer % RULES.seats });
  shown = null;
  picked = [];
  bidAmount = 0;
  store.set(SETUP.saveKey, JSON.stringify(game));
  closeSheets();
}

function drawRules() {
  const M = RULES.meld;
  const p = (t) => el('p', {}, t);
  const h = (t) => el('h3', {}, t);
  const melds = [
    ['Run: A 10 K Q J of trump', M.run[1], M.run[2]], ['Royal marriage: K Q of trump', M.royalMarriage], ['Marriage: K Q of another suit', M.marriage], ['Dix: 9 of trump', M.dix],
    ['Pinochle: Q♠ J♦', M.pinochle[1], M.pinochle[2]], ...M.around.map((a) => [`${a.name}: one in each suit`, a.points[1], a.points[2]]),
  ];
  $('rules-body').replaceChildren(
    p(`48 cards: two each of A, 10, K, Q, J, 9 in four suits, ranked in that order (the ten beats the king). Everyone gets ${RULES.handSize}; ${RULES.kittySize} go to the kitty.`),
    h('Bidding'), p(`Bids start at ${RULES.minBid} and rise by ${RULES.bidStep}. Pass and you are out. If nobody bids, the dealer must play for ${RULES.minBid}. The winner shows and takes the kitty, names trump, buries ${RULES.kittySize} cards and leads.`),
    h('Meld'), p('Everyone lays down meld, counted for you. A card can count in melds of different kinds.'),
    el('table', { cls: 'score' }, el('tr', {}, el('th', {}, ''), el('th', {}, 'One'), el('th', {}, 'Double')), ...melds.map(([n, a, b]) => el('tr', {}, el('td', {}, n), el('td', {}, String(a)), el('td', {}, b ? String(b) : '')))),
    h('Tricks'), p('Follow suit if you can. If you can’t, you must play trump if you have one. When trump is led you must beat the best card if you can (New game can make that every lead). The first of two identical cards wins.'),
    p(`Each ace, ten and king taken is worth ${RULES.counter}, and the last trick ${RULES.lastTrick}. Buried cards count for the bidder.`),
    h('Scoring'), p('The bidder needs meld plus tricks to reach the bid, or loses the bid. The others keep what they make, but meld only counts if you take at least one trick. If the bidder reaches the target they win, even if someone else is higher.'),
  );
}

$('new-btn').addEventListener('click', openSetup);
$('setup-close').addEventListener('click', closeSheets);
$('start').addEventListener('click', start);
$('rules-btn').addEventListener('click', () => { clearTimeout(timer); drawRules(); $('rules').hidden = false; });
$('rules-close').addEventListener('click', closeSheets);
addEventListener('resize', () => { if (game) render(); });
try {
  if (game) render(); else openSetup();
} catch { // a save that parses but can't be drawn: start over
  game = null;
  openSetup();
}

// Quick checks of the game rules (no browser needed):   node tools/check.js
global.Cards = require('../engine/cards.js');
const Crib = require('../games/cribbage-rules.js');
const Hearts = require('../games/hearts-rules.js');
const Spades = require('../games/spades-rules.js');
const assert = require('assert');

const C = (id) => { const m = id.match(/^(10|[2-9AJQK])([SHDC])$/); const r = { A: 1, J: 11, Q: 12, K: 13 }[m[1]] || +m[1]; return { id, rank: r, suit: m[2] }; };
const hand = (s) => s.split(' ').map(C);

// ---- cribbage hand scores
const cases = [
  ['5H 5D 5C JS', '5S', 29],          // the perfect hand
  ['5H 5D 5C 5S', 'JS', 28],
  ['4H 5H 6H 6D', 'KC', 4 + 8 + 2 + 2 + 0], // 15s: 4+5+6 x2 =4, double run 3x2=6, pair 2 -> actually checked below
  ['AH 2H 3H 4H', 'KH', 13],
  ['2C 4D 6S 8H', 'KD', 0],
  ['3S 3H 3D 3C', '9S', 24],
  ['7H 8H 9H 10H', 'KS', 3 + 4 + 4],
];
// fix case 3: 4-5-6-6 + K: fifteens 4+5+6 (x2)=4, 5+K=2 -> 6; pair 2; double run of 3 = 6 => 14
cases[2][2] = 14;
// 7-8-9-10 hearts + K: fifteens 7+8=2; run of 4=4; flush 4 => 10
cases[6][2] = 10;
for (const [h, s, want] of cases) {
  const got = Crib.scoreHand(hand(h), C(s)).total;
  assert.strictEqual(got, want, `${h} + ${s}: got ${got}, want ${want}`);
}
assert.strictEqual(Crib.scoreHand(hand('2H 4H 6H 8H'), C('KS'), true).total, 0, 'crib needs 5-card flush');
// pegging
assert.strictEqual(Crib.pegPoints(hand('7S 8D')).total, 2);
assert.strictEqual(Crib.pegPoints(hand('4S 4D 4H')).total, 6);
assert.strictEqual(Crib.pegPoints(hand('3S 5D 4H')).total, 3);
assert.strictEqual(Crib.pegPoints(hand('KS QD JH AC')).total, 2); // 31
console.log('cribbage scoring ok');

// ---- simulate many computer-only games and make sure every play is legal
function simHearts(n) {
  const totals = [0, 0, 0, 0];
  for (let g = 0; g < n; g++) {
    const deck = Cards.shuffle(Cards.makeDeck());
    let hands = [0, 1, 2, 3].map((i) => deck.slice(i * 13, i * 13 + 13));
    const out = hands.map((h) => Hearts.choosePass(h));
    out.forEach((cs, i) => { assert.strictEqual(new Set(cs).size, 3); hands[i] = hands[i].filter((c) => !cs.includes(c)); });
    out.forEach((cs, i) => { hands[(i + 1) % 4] = hands[(i + 1) % 4].concat(cs); });
    const st = { heartsBroken: false, firstTrick: true, played: new Set() };
    const taken = [[], [], [], []];
    let leader = hands.findIndex(Hearts.has2C);
    for (let t = 0; t < 13; t++) {
      const trick = [];
      for (let k = 0; k < 4; k++) {
        const seat = (leader + k) % 4;
        const c = Hearts.choosePlay(hands[seat], trick, st);
        assert(Hearts.legalPlays(hands[seat], trick, st).includes(c), 'illegal hearts play');
        hands[seat] = hands[seat].filter((x) => x !== c);
        trick.push({ seat, card: c }); st.played.add(c.id);
        if (c.suit === 'H') st.heartsBroken = true;
      }
      const w = trick[Hearts.winner(trick)].seat;
      taken[w].push(...trick.map((x) => x.card)); leader = w; st.firstTrick = false;
    }
    const { pts } = Hearts.handScore(taken);
    assert(pts.reduce((a, b) => a + b) === 26 || pts.reduce((a, b) => a + b) === 78);
    pts.forEach((p, i) => { totals[i] += p; });
  }
  console.log('hearts sims ok, avg points per hand per seat:', totals.map((t) => (t / n).toFixed(1)).join(' '));
}

function simSpades(n) {
  let made = 0, teams = 0, bidSum = 0;
  for (let g = 0; g < n; g++) {
    const deck = Cards.shuffle(Cards.makeDeck());
    let hands = [0, 1, 2, 3].map((i) => deck.slice(i * 13, i * 13 + 13));
    const bids = [null, null, null, null];
    for (let s = 0; s < 4; s++) bids[s] = Spades.chooseBid(hands[s], bids[(s + 2) % 4]);
    const tricks = [0, 0, 0, 0];
    const st = { spadesBroken: false, bids, tricks, played: new Set() };
    let leader = g % 4;
    for (let t = 0; t < 13; t++) {
      const trick = [];
      for (let k = 0; k < 4; k++) {
        const seat = (leader + k) % 4;
        const c = Spades.choosePlay(hands[seat], trick, st, seat);
        assert(Spades.legalPlays(hands[seat], trick, st).includes(c), 'illegal spades play');
        hands[seat] = hands[seat].filter((x) => x !== c);
        trick.push({ seat, card: c }); st.played.add(c.id);
        if (c.suit === 'S') st.spadesBroken = true;
      }
      const w = trick[Spades.winner(trick)].seat; tricks[w]++; leader = w;
    }
    for (const t of [0, 1]) {
      const b = bids[t] + bids[t + 2], w = tricks[t] + tricks[t + 2];
      teams++; bidSum += b; if (w >= b) made++;
    }
  }
  console.log(`spades sims ok, teams made their bid ${(100 * made / teams).toFixed(0)}% of the time, avg team bid ${(bidSum / teams).toFixed(1)}`);
}

function simCribPeg(n) {
  for (let g = 0; g < n; g++) {
    const deck = Cards.shuffle(Cards.makeDeck());
    const h6 = [deck.slice(0, 6), deck.slice(6, 12)];
    const rest = deck.slice(12);
    const hands = h6.map((h, i) => { const d = Crib.chooseDiscard(h, i === 0, rest); return h.filter((c) => !d.includes(c)); });
    hands.forEach((h) => assert.strictEqual(h.length, 4));
    let pile = [], turn = 1;
    while (hands[0].length || hands[1].length) {
      const c = Crib.choosePeg(hands[turn], pile);
      if (c) { pile.push(c); hands[turn] = hands[turn].filter((x) => x !== c); assert(Crib.pegPoints(pile).count <= 31); }
      else if (!Crib.canPlay(hands[1 - turn], pile.reduce((s, x) => s + Crib.val(x), 0)).length) pile = [];
      turn = 1 - turn;
    }
  }
  console.log('cribbage discard/pegging sims ok');
}

simHearts(400);
simSpades(400);
simCribPeg(100);

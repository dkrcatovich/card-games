// Cribbage scoring and computer strategy (pure logic).
//
// Card values for counting to 15/31: Ace 1, 2-10 face value, J/Q/K 10.
// In cribbage runs, the Ace is always low (A-2-3 is a run, Q-K-A is not).

const CribRules = (() => {
  const val = (c) => Math.min(c.rank, 10);

  // Score a 4-card hand plus the starter. Returns {total, items: [{what, pts, cards}]}
  function scoreHand(hand, starter, isCrib = false) {
    const all = hand.concat(starter ? [starter] : []);
    const items = [];
    const n = all.length;

    // fifteens: every combination of cards adding to 15 (like itertools.combinations over all sizes)
    for (let mask = 1; mask < 1 << n; mask++) {
      let sum = 0; const cs = [];
      for (let i = 0; i < n; i++) if (mask & (1 << i)) { sum += val(all[i]); cs.push(all[i]); }
      if (sum === 15 && cs.length >= 2) items.push({ what: 'Fifteen', pts: 2, cards: cs });
    }
    // pairs
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (all[i].rank === all[j].rank) items.push({ what: 'Pair', pts: 2, cards: [all[i], all[j]] });
    }
    // runs: find stretches of 3+ consecutive ranks; duplicates multiply (a "double run")
    const byRank = {};
    for (const c of all) (byRank[c.rank] = byRank[c.rank] || []).push(c);
    let r = 1;
    while (r <= 13) {
      if (!byRank[r]) { r++; continue; }
      let e = r;
      while (byRank[e + 1]) e++;
      const len = e - r + 1;
      if (len >= 3) {
        // every way to pick one card of each rank is a separate run
        let combos = [[]];
        for (let k = r; k <= e; k++) combos = combos.flatMap((cs) => byRank[k].map((c) => cs.concat([c])));
        for (const cs of combos) items.push({ what: `Run of ${len}`, pts: len, cards: cs });
      }
      r = e + 1;
    }
    // flush
    if (hand.length === 4 && hand.every((c) => c.suit === hand[0].suit)) {
      if (starter && starter.suit === hand[0].suit) items.push({ what: 'Flush of 5', pts: 5, cards: all });
      else if (!isCrib) items.push({ what: 'Flush of 4', pts: 4, cards: hand });
    }
    // nobs: the Jack of the starter's suit
    if (starter) for (const c of hand) {
      if (c.rank === 11 && c.suit === starter.suit) items.push({ what: 'Nobs (Jack of the starter suit)', pts: 1, cards: [c] });
    }
    return { total: items.reduce((s, i) => s + i.pts, 0), items };
  }

  // Points for the card just played during pegging. pile = cards played since the count last reset.
  function pegPoints(pile) {
    const items = [];
    const count = pile.reduce((s, c) => s + val(c), 0);
    if (count === 15) items.push({ what: 'Fifteen', pts: 2 });
    if (count === 31) items.push({ what: 'Thirty-one', pts: 2 });
    const last = pile[pile.length - 1];
    let same = 1;
    for (let i = pile.length - 2; i >= 0 && pile[i].rank === last.rank; i--) same++;
    if (same === 2) items.push({ what: 'Pair', pts: 2 });
    if (same === 3) items.push({ what: 'Three of a kind', pts: 6 });
    if (same === 4) items.push({ what: 'Four of a kind', pts: 12 });
    for (let k = pile.length; k >= 3; k--) {
      const ranks = pile.slice(-k).map((c) => c.rank);
      const set = new Set(ranks);
      if (set.size === k && Math.max(...ranks) - Math.min(...ranks) === k - 1) {
        items.push({ what: `Run of ${k}`, pts: k });
        break;
      }
    }
    return { total: items.reduce((s, i) => s + i.pts, 0), items, count };
  }

  const canPlay = (hand, count) => hand.filter((c) => count + val(c) <= 31);

  // ---- computer: which 2 cards to put in the crib
  function cribGuess(a, b) {
    let v = 0;
    if (val(a) + val(b) === 15) v += 2;
    if (a.rank === b.rank) v += 2;
    if (Math.abs(a.rank - b.rank) <= 2 && a.rank !== b.rank) v += 0.7;
    v += (a.rank === 5) + (b.rank === 5);
    return v;
  }

  function chooseDiscard(hand6, myCrib, deckLeft) {
    let best = null;
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
      const keep = hand6.filter((_, k) => k !== i && k !== j);
      let sum = 0;
      for (const s of deckLeft) sum += scoreHand(keep, s).total;
      const crib = cribGuess(hand6[i], hand6[j]);
      const v = sum / deckLeft.length + (myCrib ? crib : -crib);
      if (!best || v > best.v) best = { v, cards: [hand6[i], hand6[j]] };
    }
    return best.cards;
  }

  // ---- computer: which card to play during pegging
  function choosePeg(hand, pile) {
    const count = pile.reduce((s, c) => s + val(c), 0);
    const ok = canPlay(hand, count);
    if (!ok.length) return null;
    let best = null;
    for (const c of ok) {
      const after = pile.concat([c]);
      const nc = count + val(c);
      let v = pegPoints(after).total * 1.0;
      if (nc === 5 || nc === 21) v -= 1.6;                // opponent's ten-card makes 15 or 31
      if (nc < 15 && nc + 10 >= 15 && nc !== 5 && nc > 5) v -= 0.3;
      if (pile.length && c.rank === pile[pile.length - 1].rank) v -= 0.8;   // invites three of a kind
      if (!pile.length) {
        if (val(c) < 5) v += 0.6;                          // low leads can't be paired into 15
        if (c.rank === 5) v -= 1;
        if (hand.filter((h) => h.rank === c.rank).length > 1) v += 0.4;
      }
      v += val(c) * 0.02;                                  // tie-break: get rid of bigger cards first
      if (!best || v > best.v) best = { v, c };
    }
    return best.c;
  }

  const api = { val, scoreHand, pegPoints, canPlay, chooseDiscard, choosePeg };
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})();

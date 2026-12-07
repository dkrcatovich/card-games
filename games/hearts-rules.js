// Hearts rules and computer strategy (pure logic, no drawing, so it can be tested in Node).
//
// Each heart is 1 point, the Queen of Spades is 13. Low score wins. Taking all 26 points
// ("shooting the moon") gives everyone else 26 instead.

const HeartsRules = (() => {
  const P = Cards.power;
  const isQS = (c) => c.suit === 'S' && c.rank === 12;
  const points = (c) => (c.suit === 'H' ? 1 : isQS(c) ? 13 : 0);
  const has2C = (hand) => hand.some((c) => c.suit === 'C' && c.rank === 2);

  // trick: list of {seat, card} in play order.  st: {heartsBroken, firstTrick}
  function legalPlays(hand, trick, st) {
    if (!trick.length) {
      if (st.firstTrick) return hand.filter((c) => c.suit === 'C' && c.rank === 2);
      if (!st.heartsBroken) {
        const non = hand.filter((c) => c.suit !== 'H');
        if (non.length) return non;
      }
      return hand;
    }
    const led = trick[0].card.suit;
    const follow = hand.filter((c) => c.suit === led);
    if (follow.length) return follow;
    if (st.firstTrick) {
      const safe = hand.filter((c) => points(c) === 0);
      if (safe.length) return safe;
    }
    return hand;
  }

  // Index (into trick) of the winning play: highest card of the suit that was led.
  function winner(trick) {
    const led = trick[0].card.suit;
    let best = 0;
    trick.forEach((t, i) => { if (t.card.suit === led && P(t.card) > P(trick[best].card)) best = i; });
    return best;
  }

  // ---- computer strategy ----

  function choosePass(hand) {
    const count = (s) => hand.filter((c) => c.suit === s).length;
    const spades = count('S');
    const danger = (c) => {
      let d = P(c);
      if (c.suit === 'S') {
        if (c.rank === 12) d = spades >= 5 ? 5 : 50;
        else if (c.rank === 1 || c.rank === 13) d = spades >= 5 ? 6 : 40 + P(c) - 13;
        else d = -5;                                    // low spades help protect against the Queen
      }
      if (c.suit === 'H') d += 3;
      if (c.suit !== 'S' && count(c.suit) <= 2) d += 4;  // getting rid of a short suit makes a void
      return d;
    };
    return hand.slice().sort((a, b) => danger(b) - danger(a)).slice(0, 3);
  }

  // st also has .played (Set of card ids already played this hand)
  function choosePlay(hand, trick, st) {
    const legal = legalPlays(hand, trick, st);
    if (legal.length === 1) return legal[0];
    const qsOut = !st.played.has('QS') && !hand.some(isQS);   // someone else still holds it
    const holdQS = hand.some(isQS);
    const byPow = (a, b) => P(a) - P(b);

    if (!trick.length) {                                  // leading
      const cost = (c) => {
        let v = P(c);
        if (c.suit === 'S' && P(c) >= 12 && (qsOut || holdQS)) v += 25;
        if (c.suit === 'S' && P(c) < 12 && qsOut) v -= 4;    // try to flush out the Queen
        if (c.suit === 'H') v += 2;
        return v;
      };
      return legal.slice().sort((a, b) => cost(a) - cost(b))[0];
    }

    const led = trick[0].card.suit;
    const last = trick.length === 3;

    if (legal[0].suit === led) {                          // following suit
      const top = Math.max(...trick.filter((t) => t.card.suit === led).map((t) => P(t.card)));
      const under = legal.filter((c) => P(c) < top).sort(byPow);
      if (under.length) return under[under.length - 1];   // highest card that still loses
      const noQ = legal.filter((c) => !isQS(c)).sort(byPow);
      const pool = noQ.length ? noQ : legal;
      // Last to play and we're taking it anyway: unload the highest card we can.
      if (last) return pool[pool.length - 1];
      return pool[0];                                     // lowest, and hope someone goes over
    }

    // can't follow suit: dump the most dangerous card
    const count = (s) => hand.filter((c) => c.suit === s).length;
    const dump = (c) => {
      if (isQS(c)) return 100;
      if (c.suit === 'S' && P(c) >= 13 && !st.played.has('QS')) return 90 + P(c);
      let v = P(c);
      if (c.suit === 'H') v += 8;
      v += (13 - count(c.suit)) * 0.3;                   // prefer emptying short suits
      return v;
    };
    return legal.slice().sort((a, b) => dump(b) - dump(a))[0];
  }

  // Points per seat for a finished hand, after the shoot-the-moon rule.
  function handScore(taken) {
    const pts = taken.map((cards) => cards.reduce((s, c) => s + points(c), 0));
    const moon = pts.indexOf(26);
    if (moon >= 0) return { pts: pts.map((p, i) => (i === moon ? 0 : 26)), moon };
    return { pts, moon: -1 };
  }

  const api = { isQS, points, has2C, legalPlays, winner, choosePass, choosePlay, handScore };
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})();

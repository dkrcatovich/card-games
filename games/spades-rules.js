// Spades rules and computer strategy (pure logic).
//
// Partners sit across: seats 0 & 2 (you and North) vs 1 & 3 (West and East).
// Spades are always trump. Each player bids how many tricks they'll take; a team scores
// 10 x its combined bid if it makes it, plus 1 per extra trick ("bag"). Every 10 bags costs 100.
// A bid of 0 is "Nil": +100 if that player takes no tricks, -100 if they take any.

const SpadesRules = (() => {
  const P = Cards.power;
  const byPow = (a, b) => P(a) - P(b);

  function legalPlays(hand, trick, st) {
    if (!trick.length) {
      if (!st.spadesBroken) {
        const non = hand.filter((c) => c.suit !== 'S');
        if (non.length) return non;
      }
      return hand;
    }
    const follow = hand.filter((c) => c.suit === trick[0].card.suit);
    return follow.length ? follow : hand;
  }

  function beats(a, b, led) {          // does card a beat card b, given the suit that was led?
    if (a.suit === b.suit) return P(a) > P(b);
    if (a.suit === 'S') return true;
    if (b.suit === 'S') return false;
    return a.suit === led;
  }

  function winner(trick) {
    const led = trick[0].card.suit;
    let best = 0;
    trick.forEach((t, i) => { if (beats(t.card, trick[best].card, led)) best = i; });
    return best;
  }

  // ---- bidding

  function handStrength(hand) {
    const suit = (s) => hand.filter((c) => c.suit === s).sort((a, b) => P(b) - P(a));
    const spades = suit('S');
    let t = 0;
    for (const s of ['H', 'D', 'C']) {
      const cs = suit(s), n = cs.length;
      for (const c of cs) {
        if (c.rank === 1 && n <= 6) t += 1;
        else if (c.rank === 13 && n >= 2 && n <= 5) t += 0.75;
        else if (c.rank === 12 && n >= 3 && n <= 4) t += 0.3;
      }
    }
    const ns = spades.length;
    for (const c of spades) {
      if (c.rank === 1) t += 1;
      else if (c.rank === 13) t += ns >= 2 ? 1 : 0.5;
      else if (c.rank === 12) t += ns >= 3 ? 0.75 : 0.25;
      else if (c.rank === 11) t += ns >= 4 ? 0.5 : 0;
    }
    t += Math.max(0, ns - 3) * 0.8;                       // long trumps take extra tricks
    let spare = Math.max(0, ns - 2);
    for (const s of ['H', 'D', 'C']) {                     // short suits let you trump in
      const n = suit(s).length;
      const ruffs = n === 0 ? 2 : n === 1 ? 1 : 0;
      const use = Math.min(ruffs, spare);
      t += use * 0.7; spare -= use;
    }
    return t;
  }

  function chooseBid(hand, partnerBid) {
    const t = handStrength(hand);
    const spades = hand.filter((c) => c.suit === 'S');
    const highs = hand.filter((c) => P(c) >= 13).length;
    const nilOk = t < 1.2 && highs === 0 && spades.length <= 3 && spades.every((c) => P(c) <= 9);
    if (nilOk && partnerBid !== 0) return 0;
    return Math.max(1, Math.min(13, Math.round(t)));
  }

  // ---- playing.  st: {spadesBroken, bids[4], tricks[4], played: Set of ids}

  function choosePlay(hand, trick, st, seat) {
    const legal = legalPlays(hand, trick, st);
    if (legal.length === 1) return legal[0];
    const partner = (seat + 2) % 4;
    const sorted = legal.slice().sort(byPow);
    const lowest = sorted[0], highest = sorted[sorted.length - 1];
    const led = trick.length ? trick[0].card.suit : null;
    const wIdx = trick.length ? winner(trick) : -1;
    const top = trick.length ? trick[wIdx].card : null;
    const winners = trick.length ? sorted.filter((c) => beats(c, top, led)) : [];
    const losers = trick.length ? sorted.filter((c) => !beats(c, top, led)) : sorted;
    const nonSpadeLow = (cs) => cs.filter((c) => c.suit !== 'S').sort(byPow)[0] || cs.slice().sort(byPow)[0];

    // Is this card the best one left in its suit (nobody else can beat it without trumping)?
    const isBoss = (c) => {
      for (let r = P(c) + 1; r <= 14; r++) {
        const id = Cards.label(r === 14 ? 1 : r) + c.suit;
        if (!st.played.has(id) && !hand.some((h) => h.id === id) && !trick.some((t) => t.card.id === id)) return false;
      }
      return true;
    };

    // --- I bid Nil: try to lose every trick
    if (st.bids[seat] === 0) {
      if (!trick.length) return lowest;
      if (losers.length) {                                 // dump the highest card that still loses
        const nonS = losers.filter((c) => c.suit !== 'S');
        return (nonS.length ? nonS : losers).slice(-1)[0];
      }
      return lowest;
    }

    // --- partner bid Nil: cover them by winning tricks they might take
    if (st.bids[partner] === 0 && st.tricks[partner] === 0) {
      if (!trick.length) return highest.suit === 'S' && !st.spadesBroken ? nonSpadeLow(legal) : highest;
      const partnerPlayed = trick.some((t) => t.seat === partner);
      if (partnerPlayed && trick[wIdx].seat === partner) return winners.length ? winners[winners.length - 1] : lowest;
      if (!partnerPlayed) return winners.length ? winners[winners.length - 1] : lowest;
      return lowest;
    }

    const team = [seat, partner];
    const bid = team.reduce((s, i) => s + (st.bids[i] || 0), 0);
    const got = team.reduce((s, i) => s + st.tricks[i], 0);
    const need = got < bid;

    if (!trick.length) {
      const aces = legal.filter((c) => c.rank === 1 && c.suit !== 'S');
      if (aces.length && need) return aces[0];
      const bossS = legal.filter((c) => c.suit === 'S' && isBoss(c));
      if (bossS.length && need) return bossS[0];
      // lead low from the longest side suit
      const count = (s) => hand.filter((c) => c.suit === s).length;
      const side = legal.filter((c) => c.suit !== 'S');
      const pool = side.length ? side : legal;
      return pool.slice().sort((a, b) => count(b.suit) - count(a.suit) || P(a) - P(b))[0];
    }

    const partnerWinning = trick[wIdx].seat === partner;
    const last = trick.length === 3;
    const safePartner = partnerWinning && (last || (top.suit === 'S' ? isBoss(top) : isBoss(top) && led !== 'S'));

    if (!need) {
      // Bid is made: avoid extra tricks (bags) by playing under if possible.
      if (losers.length) {
        const nonS = losers.filter((c) => c.suit !== 'S');
        return (nonS.length ? nonS : losers).slice(-1)[0];
      }
      return lowest;
    }
    if (safePartner || (partnerWinning && !winners.length)) return nonSpadeLow(losers.length ? losers : sorted);
    if (winners.length) {
      if (last) return winners[0];
      const sameSuit = winners.filter((c) => c.suit === led);
      if (sameSuit.length) {
        const best = sameSuit[sameSuit.length - 1];
        return isBoss(best) ? best : sameSuit[0];
      }
      return winners[0];                                   // trump in as cheaply as possible
    }
    return nonSpadeLow(sorted);
  }

  // ---- scoring a hand for one team. Returns {points, bags}
  function teamScore(bids, tricks, members) {
    let points = 0, bags = 0, bid = 0, made = 0;
    for (const i of members) {
      if (bids[i] === 0) {
        points += tricks[i] === 0 ? 100 : -100;
        bags += tricks[i];
      } else { bid += bids[i]; made += tricks[i]; }
    }
    if (bid > 0) {
      if (made >= bid) { points += bid * 10 + (made - bid); bags += made - bid; }
      else points -= bid * 10;
    }
    return { points, bags };
  }

  const api = { legalPlays, winner, beats, chooseBid, choosePlay, teamScore, handStrength };
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})();

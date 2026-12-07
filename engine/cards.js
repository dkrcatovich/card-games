// Cards: the shared deck model used by every game.
//
// A card is a plain object, like a small Python dict:  {id: 'QS', rank: 12, suit: 'S'}
// rank: 1 = Ace, 11 = Jack, 12 = Queen, 13 = King.   suit: S, H, D, C.
// Games that treat the Ace as high use power(card), which turns rank 1 into 14.

const Cards = (() => {
  const SUITS = ['S', 'H', 'C', 'D'];            // also the order hands are sorted in (colors alternate)
  const SUIT_NAME = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
  const RANK_LABEL = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };

  function label(rank) { return RANK_LABEL[rank] || String(rank); }

  function makeDeck() {
    const deck = [];
    for (const suit of SUITS) for (let rank = 1; rank <= 13; rank++) {
      deck.push({ id: label(rank) + suit, rank, suit });
    }
    return deck;
  }

  // Fisher-Yates shuffle, same idea as Python's random.shuffle (shuffles in place and returns it).
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  const isRed = (c) => c.suit === 'H' || c.suit === 'D';
  const power = (c) => (c.rank === 1 ? 14 : c.rank);   // Ace high

  // Sort a hand by suit, then rank (Ace high unless aceLow). Like sorted(hand, key=...).
  function sortHand(cards, aceLow = false) {
    const r = (c) => (aceLow ? c.rank : power(c));
    return cards.slice().sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || r(a) - r(b));
  }

  function name(c) { return label(c.rank) + ' of ' + SUIT_NAME[c.suit]; }

  const api = { SUITS, SUIT_NAME, label, makeDeck, shuffle, isRed, power, sortHand, name };
  if (typeof module !== 'undefined') module.exports = api;   // lets the Node test script load it
  return api;
})();

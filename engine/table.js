// Table: draws cards on a "felt" area and slides them around.
//
// The pattern every game uses is "describe where every card should be, every time":
//     table.begin()
//     table.place(card, x, y, {up: true})   ...for each visible card
//     table.end()                            removes cards you didn't place
// Each card keeps the same HTML element between renders (looked up by card.id, like a dict),
// so when its x/y changes the browser animates it there with a CSS transition.

const Table = (() => {
  // Where pips go on number cards: [column 0-2, row 0-6]. Rows below the middle are drawn upside down.
  const PIPS = {
    2: [[1, 0], [1, 6]],
    3: [[1, 0], [1, 3], [1, 6]],
    4: [[0, 0], [2, 0], [0, 6], [2, 6]],
    5: [[0, 0], [2, 0], [1, 3], [0, 6], [2, 6]],
    6: [[0, 0], [2, 0], [0, 3], [2, 3], [0, 6], [2, 6]],
    7: [[0, 0], [2, 0], [1, 1.5], [0, 3], [2, 3], [0, 6], [2, 6]],
    8: [[0, 0], [2, 0], [1, 1.5], [0, 3], [2, 3], [1, 4.5], [0, 6], [2, 6]],
    9: [[0, 0], [2, 0], [0, 2], [2, 2], [1, 3], [0, 4], [2, 4], [0, 6], [2, 6]],
    10: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2], [0, 4], [2, 4], [1, 5], [0, 6], [2, 6]],
  };

  const pip = (suit, cls = '', style = '') =>
    `<svg class="pip ${cls}" style="${style}" viewBox="0 0 100 100"><use href="#suit-${suit}"/></svg>`;

  function faceHTML(card) {
    const lab = Cards.label(card.rank);
    const corner = `<span class="rk">${lab}</span>${pip(card.suit)}`;
    let mid;
    if (card.rank === 1) {
      mid = `<div class="ace">${pip(card.suit)}</div>`;
    } else if (card.rank > 10) {
      mid = `<div class="court"><span class="court-letter">${lab}</span>${pip(card.suit, 'court-pip')}</div>`;
    } else {
      mid = '<div class="pips">' + PIPS[card.rank].map(([cx, cy]) => {
        const left = 50 * cx, top = (100 / 6) * cy;
        return pip(card.suit, cy > 3 ? 'flip' : '', `left:${left}%;top:${top}%`);
      }).join('') + '</div>';
    }
    return `<div class="face ${Cards.isRed(card) ? 'red' : 'black'}">
      <div class="idx tl">${corner}</div>${mid}<div class="idx br">${corner}</div><div class="big">${pip(card.suit)}</div></div>
      <div class="back"></div>`;
  }

  class Table {
    constructor(felt) {
      this.felt = felt;
      this.els = new Map();       // card id -> element
      this.seen = null;
    }

    // Set the card size (width in px). Height is 1.4x, the usual card shape.
    setSize(cw) {
      this.cw = Math.round(cw);
      this.ch = Math.round(cw * 1.4);
      this.felt.style.setProperty('--cw', this.cw + 'px');
      this.felt.style.setProperty('--ch', this.ch + 'px');
    }

    get width() { return this.felt.clientWidth; }
    get height() { return this.felt.clientHeight; }

    element(card) {
      let el = this.els.get(card.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'card';
        el.dataset.id = card.id;
        el.innerHTML = faceHTML(card);
        el.style.transition = 'none';
        this.felt.appendChild(el);
        this.els.set(card.id, el);
        el._new = true;
      }
      return el;
    }

    begin() { this.seen = new Set(); }

    // opts: up (face up?), z (stacking order), rot (degrees), scale (1 = full size), from {x,y} (where a new card
    // appears from), cls (extra CSS classes like 'lift' or 'dim'), delay (ms before moving)
    place(card, x, y, opts = {}) {
      const el = this.element(card);
      this.seen.add(card.id);
      el.className = 'card' + (opts.up === false ? ' down' : '') + (opts.cls ? ' ' + opts.cls : '');
      el.style.zIndex = opts.z ?? 1;
      const extra = ` rotate(${opts.rot || 0}deg) scale(${opts.scale || 1})`;
      const t = `translate(${x}px, ${y}px)` + extra;
      if (el._new) {
        el._new = false;
        const f = opts.from || { x, y };
        el.style.transform = `translate(${f.x}px, ${f.y}px)` + (f.extra || extra);
        void el.offsetWidth;          // force the browser to "commit" the start position first
      }
      el.style.transition = '';
      el.style.transitionDelay = opts.delay ? opts.delay + 'ms' : '';
      el.style.transform = t;
      el._x = x; el._y = y;
    }

    end() {
      for (const [id, el] of this.els) {
        if (!this.seen.has(id)) { el.remove(); this.els.delete(id); }
      }
    }

    clear() { for (const el of this.els.values()) el.remove(); this.els.clear(); }
  }

  // A promise that resolves after ms milliseconds, like `await asyncio.sleep(ms / 1000)`.
  Table.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  return Table;
})();

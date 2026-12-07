// Klondike solitaire.
//
// Piles:  stock (face-down draw pile), waste (cards you've drawn), four foundations (build Ace->King
// by suit), seven tableau columns (build down, alternating colors). Win by moving all 52 to foundations.
//
// Controls: tap a card to send it to the best legal spot, or drag it. Tap the stock to draw.

(() => {
  let ctx, T, s, undo, timer, layoutInfo, drag, slots, finishing;

  // ---------- rules (pure functions on the state, no drawing) ----------

  function deal(draw) {
    const deck = Cards.shuffle(Cards.makeDeck()).map((c) => ({ ...c, up: false }));
    const tab = [];
    for (let i = 0; i < 7; i++) {
      tab.push(deck.splice(0, i + 1));
      tab[i][i].up = true;
    }
    return { stock: deck, waste: [], found: [[], [], [], []], tab, moves: 0, draw, start: null, won: false, counted: false };
  }

  const top = (pile) => pile[pile.length - 1];

  function canFound(card, f) {
    const t = top(f);
    return t ? t.suit === card.suit && card.rank === t.rank + 1 : card.rank === 1;
  }
  function canTab(card, col) {
    const t = top(col);
    return t ? t.up && Cards.isRed(t) !== Cards.isRed(card) && card.rank === t.rank - 1 : card.rank === 13;
  }

  // A "place" is where a card sits: {kind: 'tab'|'found'|'waste'|'stock', i, idx}
  function pileOf(p) {
    if (p.kind === 'tab') return s.tab[p.i];
    if (p.kind === 'found') return s.found[p.i];
    return s[p.kind];
  }

  // Cards that would move if you grab this card (it plus everything on top of it).
  function grabbable(p) {
    const pile = pileOf(p);
    if (p.kind === 'stock' || !pile[p.idx] || !pile[p.idx].up) return null;
    if (p.kind !== 'tab' && p.idx !== pile.length - 1) return null;   // only the top of waste/foundation
    return pile.slice(p.idx);
  }

  function legal(cards, to) {
    if (to.kind === 'found') return cards.length === 1 && canFound(cards[0], s.found[to.i]);
    if (to.kind === 'tab') return canTab(cards[0], s.tab[to.i]);
    return false;
  }

  function save() { undo.push(JSON.stringify(s)); if (undo.length > 300) undo.shift(); }

  function move(from, to) {
    save();
    const src = pileOf(from);
    const cards = src.splice(from.idx);
    pileOf(to).push(...cards);
    if (from.kind === 'tab' && src.length && !top(src).up) top(src).up = true;   // flip the newly exposed card
    s.moves++;
    s.start = s.start || Date.now();
  }

  function drawCards() {
    save();
    s.start = s.start || Date.now();
    if (!s.stock.length) {
      s.stock = s.waste.reverse().map((c) => ({ ...c, up: false }));
      s.waste = [];
    } else {
      for (let n = 0; n < s.draw && s.stock.length; n++) {
        const c = s.stock.pop(); c.up = true; s.waste.push(c);
      }
    }
    s.moves++;
  }

  // Best destination when a card is tapped: foundation first, then a column with cards, then an empty one.
  function bestTarget(from) {
    const cards = grabbable(from);
    if (!cards || from.kind === 'found') return null;      // foundation cards only come back down by dragging
    if (cards.length === 1) {
      for (let i = 0; i < 4; i++) if (canFound(cards[0], s.found[i])) return { kind: 'found', i };
    }
    let empty = null;
    for (let i = 0; i < 7; i++) {
      if (from.kind === 'tab' && from.i === i) continue;
      if (!canTab(cards[0], s.tab[i])) continue;
      if (s.tab[i].length) return { kind: 'tab', i };
      // Don't shuffle a King that already heads its own column into another empty column.
      if (!(from.kind === 'tab' && from.idx === 0)) empty = empty || { kind: 'tab', i };
    }
    return empty;
  }

  const allFoundations = () => s.found.every((f) => f.length === 13);
  const canAutoFinish = () => !s.stock.length && !s.waste.length && s.tab.every((col) => col.every((c) => c.up));

  // ---------- drawing ----------

  function layout() {
    const W = T.width, H = T.height;
    const gap = Math.max(4, Math.round(W * 0.012));
    const cw = Math.min((W - gap * 8) / 7, 112, (H - gap * 3) / (1.4 * 3.2));
    T.setSize(cw);
    ctx.felt.classList.toggle('small-cards', T.cw < 58);
    const x0 = (W - (T.cw * 7 + gap * 6)) / 2;
    const colX = (i) => x0 + i * (T.cw + gap);
    layoutInfo = { W, H, gap, colX, topY: gap, tabY: gap * 2 + T.ch };
    const pos = [['stock', 0], ['found', 3], ['found', 4], ['found', 5], ['found', 6]];
    pos.forEach(([kind, col], n) => {
      slots[n].style.transform = `translate(${colX(col)}px, ${gap}px)`;
    });
    for (let i = 0; i < 7; i++) slots[5 + i].style.transform = `translate(${colX(i)}px, ${layoutInfo.tabY}px)`;
  }

  function render() {
    const { colX, topY, tabY, H, gap } = layoutInfo;
    const where = new Map();    // card id -> place, used when you tap or drag
    T.begin();
    const deckFrom = { x: colX(0), y: topY };
    s.stock.forEach((c, k) => {
      T.place(c, colX(0) + Math.min(k, 6) * 0.4, topY - Math.min(k, 6) * 0.4, { up: false, z: k + 1, from: deckFrom });
      where.set(c.id, { kind: 'stock', idx: k });
    });
    slots[0].innerHTML = s.stock.length ? '' : (s.waste.length ? '&#8635;' : '');

    const shown = s.draw === 3 ? 3 : 1;
    s.waste.forEach((c, k) => {
      const fromEnd = s.waste.length - 1 - k;              // 0 = top card
      const fan = Math.max(0, shown - 1 - fromEnd);
      T.place(c, colX(1) + fan * T.cw * 0.28, topY, { z: k + 1, from: deckFrom });
      where.set(c.id, { kind: 'waste', idx: k });
    });

    s.found.forEach((f, i) => f.forEach((c, k) => {
      T.place(c, colX(3 + i), topY, { z: k + 1, from: deckFrom });
      where.set(c.id, { kind: 'found', i, idx: k });
    }));

    const avail = H - tabY - gap;
    s.tab.forEach((col, i) => {
      const downs = col.filter((c) => !c.up).length, ups = col.length - downs;
      let dOff = T.ch * 0.11, uOff = T.ch * 0.27;
      const need = downs * dOff + Math.max(0, ups - 1) * uOff + T.ch;
      if (need > avail) { const f = (avail - T.ch) / (need - T.ch); dOff *= f; uOff *= f; }
      let y = tabY;
      col.forEach((c, k) => {
        T.place(c, colX(i), y, { up: c.up, z: k + 1, from: deckFrom, delay: s.dealing ? (k * 7 + i) * 18 : 0 });
        where.set(c.id, { kind: 'tab', i, idx: k });
        y += c.up ? uOff : dOff;
      });
    });
    T.end();
    s.dealing = false;
    layoutInfo.where = where;
    document.getElementById('k-undo').disabled = !undo.length;
    showStatus();
  }

  function showStatus() {
    let t = '';
    if (s.start) {
      const sec = Math.floor(((s.wonAt || Date.now()) - s.start) / 1000);
      t = ` &middot; ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    }
    ctx.status(`Draw ${s.draw} &middot; Moves <b>${s.moves}</b>${t}`);
  }

  // ---------- input: tap or drag ----------

  function placeAt(e) {
    const el = e.target.closest('.card, .slot');
    if (!el) return null;
    if (el.classList.contains('slot')) return { kind: 'slot', n: +el.dataset.n };
    return layoutInfo.where.get(el.dataset.id);
  }

  function onDown(e) {
    if (finishing || s.won) return;
    const p = placeAt(e);
    if (!p) return;
    if (p.kind === 'stock' || (p.kind === 'slot' && p.n === 0)) { drawCards(); render(); return; }
    if (p.kind === 'slot') return;
    const cards = grabbable(p);
    if (!cards) return;
    drag = { from: p, cards, els: cards.map((c) => T.element(c)), x: e.clientX, y: e.clientY, moved: false };
    ctx.felt.setPointerCapture(e.pointerId);
  }

  function onMove(e) {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    drag.dx = dx; drag.dy = dy;
    drag.els.forEach((el, k) => {
      el.classList.add('dragging');
      el.style.zIndex = 1000 + k;
      el.style.transform = `translate(${el._x + dx}px, ${el._y + dy}px)`;
    });
  }

  function onUp() {
    if (!drag) return;
    const d = drag; drag = null;
    d.els.forEach((el) => el.classList.remove('dragging'));
    let to = null;
    if (d.moved) {
      // Pick the legal pile that the dragged card overlaps the most.
      const el = d.els[0], x = el._x + d.dx, y = el._y + d.dy;
      const { colX, topY, tabY, H } = layoutInfo;
      const rects = [];
      for (let i = 0; i < 4; i++) rects.push([{ kind: 'found', i }, colX(3 + i), topY, T.ch]);
      for (let i = 0; i < 7; i++) rects.push([{ kind: 'tab', i }, colX(i), tabY, H - tabY]);
      let best = 0;
      for (const [p, rx, ry, rh] of rects) {
        const ox = Math.min(x + T.cw, rx + T.cw) - Math.max(x, rx);
        const oy = Math.min(y + T.ch, ry + rh) - Math.max(y, ry);
        if (ox > 0 && oy > 0 && ox * oy > best && legal(d.cards, p)) { best = ox * oy; to = p; }
      }
    } else {
      to = bestTarget(d.from);
    }
    if (to) move(d.from, to);
    render();
    if (to) afterMove();
  }

  async function afterMove() {
    if (allFoundations()) return win();
    if (canAutoFinish() && !finishing) {
      finishing = true;
      while (!allFoundations() && ctx.alive()) {
        let done = false;
        // Move the lowest card that can go up, so it looks tidy.
        const order = s.tab.map((col, i) => ({ i, c: top(col) })).filter((o) => o.c).sort((a, b) => a.c.rank - b.c.rank);
        for (const { i, c } of order) {
          const f = s.found.findIndex((pile) => canFound(c, pile));
          if (f >= 0) { move({ kind: 'tab', i, idx: s.tab[i].length - 1 }, { kind: 'found', i: f }); done = true; break; }
        }
        if (!done) break;
        render();
        await Table.sleep(90);
      }
      finishing = false;
      if (allFoundations()) win();
    }
  }

  async function win() {
    if (s.won) return;
    s.won = true; s.wonAt = Date.now();
    s.counted = true;
    ctx.record(true);
    showStatus();
    // little celebration: fan the foundations
    await Table.sleep(400);
    if (!ctx.alive()) return;
    const sec = Math.floor((s.wonAt - s.start) / 1000);
    const again = await ctx.modal(`<h2>You won!</h2><p>${s.moves} moves in ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}.</p>`,
      [{ label: 'Play again', value: true }]);
    if (again && ctx.alive()) newGame(s.draw);
  }

  function newGame(draw) {
    if (s && s.moves > 0 && !s.counted) ctx.record(false);
    s = deal(draw);
    s.dealing = true;
    undo = [];
    T.clear();
    layout();
    render();
  }

  async function askNewGame() {
    const draw = await ctx.modal(`<h2>New game</h2>
      <p><b>Draw 1</b> turns over one card at a time (easier). <b>Draw 3</b> turns over three, and you can only play the top one (classic).</p>`,
    [{ label: 'Cancel', value: 0, secondary: true }, { label: 'Draw 1', value: 1 }, { label: 'Draw 3', value: 3 }]);
    if (!draw || !ctx.alive()) return;
    ctx.saveSetting('draw', draw);
    newGame(draw);
  }

  function showHelp() {
    ctx.modal(`<h2>Solitaire (Klondike)</h2><ul>
      <li>Build the four piles at the top from Ace up to King, one suit each.</li>
      <li>In the seven columns, stack cards downward in alternating colors (red 7 on black 8). You can move a run of cards together.</li>
      <li>Only a King can go into an empty column.</li>
      <li>Tap the deck to turn over cards. When it runs out, tap again to reuse them.</li>
      <li><b>Tap</b> a card to send it to the best spot, or <b>drag</b> it where you want.</li></ul>`);
  }

  App.register('klondike', {
    title: 'Solitaire',
    start(c) {
      ctx = c; T = c.table; s = null; finishing = false;
      ctx.tools([
        { label: 'Undo', id: 'k-undo', onClick: () => { if (undo.length && !finishing && !s.won) { s = JSON.parse(undo.pop()); render(); } } },
        { label: 'New', onClick: askNewGame },
        { label: '?', onClick: showHelp },
      ]);
      // empty-pile outlines: 0 stock, 1-4 foundations, 5-11 columns
      slots = [];
      for (let n = 0; n < 12; n++) {
        const d = document.createElement('div');
        d.className = 'slot'; d.dataset.n = n;
        if (n >= 1 && n <= 4) d.textContent = 'A';
        if (n >= 5) d.textContent = 'K';
        ctx.felt.appendChild(d); slots.push(d);
      }
      ctx.felt.onpointerdown = onDown;
      ctx.felt.onpointermove = onMove;
      ctx.felt.onpointerup = onUp;
      ctx.felt.onpointercancel = onUp;
      newGame(ctx.setting('draw', 1));
      clearInterval(timer);
      timer = setInterval(() => { if (!ctx.alive()) clearInterval(timer); else if (s.start && !s.won) showStatus(); }, 1000);
    },
    resize() { layout(); render(); },
  });
})();

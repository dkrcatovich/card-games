// TrickUI: the shared table layout for 4-player trick games (Hearts and Spades).
//
// Seats: 0 = you (bottom), 1 = left, 2 = top, 3 = right. Play goes 0 -> 1 -> 2 -> 3, i.e. to your left.
// The game keeps its own state and calls ui.render(view) whenever something changes, where view is
//   { hands: [[cards]x4], trick: [{seat, card}], playable: Set of card ids you may tap,
//     selected: Set of ids (lifted), labels: [html x4], turn: seat or null, collectTo: seat or null }

class TrickUI {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = ctx.table;
    this.view = null;
    this.waiter = null;            // a pending "wait for the human to tap a card" promise
    this.labels = [0, 1, 2, 3].map(() => {
      const d = document.createElement('div');
      d.className = 'seat';
      ctx.felt.appendChild(d);
      return d;
    });
    this.msg = document.createElement('div');
    this.msg.className = 'felt-msg';
    this.msg.style.display = 'none';
    ctx.felt.appendChild(this.msg);
    ctx.felt.onpointerdown = (e) => this.onDown(e);
  }

  layout() {
    const W = this.T.width, H = this.T.height;
    const ch = Math.min(H / 4.7, (W / 6.2) * 1.4, 140);
    this.T.setSize(ch / 1.4);
    this.ctx.felt.classList.toggle('small-cards', this.T.cw < 58);
    const cw = this.T.cw, CH = this.T.ch;
    const small = 0.55, sw = cw * small, sh = CH * small;
    this.g = { W, H, cw, ch: CH, small, sw, sh, cx: W / 2, cy: sh + 22 + (H - sh - 22 - CH * 1.25) / 2 };
  }

  // Screen position (top-left corner) of each card in a hand.
  handSpots(seat, n) {
    const { W, H, cw, ch, sw, sh, cy } = this.g;
    const spots = [];
    if (seat === 0) {
      const margin = 8, maxStep = cw * 0.62;
      const step = n > 1 ? Math.min(maxStep, (W - 2 * margin - cw) / (n - 1)) : 0;
      const x0 = (W - (step * (n - 1) + cw)) / 2;
      for (let k = 0; k < n; k++) spots.push({ x: x0 + k * step, y: H - ch - 8 });
    } else if (seat === 2) {
      const step = sw * 0.22, x0 = W / 2 - (step * (n - 1) + sw) / 2;
      for (let k = 0; k < n; k++) spots.push({ x: x0 + k * step, y: 6 });
    } else {
      const step = sh * 0.14, y0 = cy - (step * (n - 1) + sh) / 2;
      const x = seat === 1 ? 6 : W - sw - 6;
      for (let k = 0; k < n; k++) spots.push({ x, y: y0 + k * step });
    }
    return spots;
  }

  // Where a played card sits in the middle, per seat.
  trickSpot(seat) {
    const { cx, cy, cw, ch } = this.g;
    const off = [[0, 0.32], [-0.62, 0], [0, -0.32], [0.62, 0]][seat];
    return { x: cx - cw / 2 + off[0] * cw * 1.25, y: cy - ch / 2 + off[1] * ch * 1.1 };
  }

  seatCenter(seat) {
    const { W, H, ch, sw, sh, cy } = this.g;
    return [{ x: W / 2, y: H - ch - 8 }, { x: 6 + sw / 2, y: cy }, { x: W / 2, y: 6 + sh / 2 }, { x: W - 6 - sw / 2, y: cy }][seat];
  }

  render(view) {
    this.view = view;
    if (!this.g) this.layout();
    const { sw, sh, cy, H, ch, W } = this.g;
    const T = this.T;
    T.begin();
    view.hands.forEach((hand, seat) => {
      const spots = this.handSpots(seat, hand.length);
      hand.forEach((c, k) => {
        const p = spots[k];
        if (seat === 0) {
          const sel = view.selected && view.selected.has(c.id);
          const dim = view.playable && !view.playable.has(c.id);
          T.place(c, p.x, p.y - (sel ? ch * 0.18 : 0), { z: 10 + k, cls: (sel ? 'sel' : '') + (dim ? ' dim' : '') });
        } else {
          T.place(c, p.x, p.y, { up: false, z: 10 + k, scale: this.g.small });
        }
      });
    });
    (view.trick || []).forEach(({ seat, card }, k) => {
      if (view.collectTo != null) {
        const c = this.seatCenter(view.collectTo);
        T.place(card, c.x - sw / 2, c.y - sh / 2, { z: 100 + k, scale: this.g.small, up: false });
      } else {
        const p = this.trickSpot(seat);
        T.place(card, p.x, p.y, { z: 100 + k });
      }
    });
    T.end();

    // name labels: under each side stack (full 13-card height), or above it if there's no room
    const half = (sh * 0.14 * 12 + sh) / 2;
    const sideY = cy + half + 24 < H - ch - 40 ? cy + half + 24 : cy - half - 24;
    const pos = [
      { x: W / 2, y: H - ch - 26 },
      { x: 6 + sw / 2, y: sideY },
      { x: W / 2, y: sh + 26 },
      { x: W - 6 - sw / 2, y: sideY },
    ];
    this.labels.forEach((el, seat) => {
      el.innerHTML = view.labels[seat];
      el.classList.toggle('turn', view.turn === seat);
      const p = pos[seat];
      // keep side labels on screen
      const hw = el.offsetWidth / 2;
      const x = Math.min(Math.max(p.x, hw + 4), W - hw - 4);
      el.style.left = x + 'px';
      el.style.top = p.y + 'px';
    });
  }

  rerender() { this.layout(); if (this.view) this.render(this.view); }

  message(html) {
    this.msg.style.display = html ? '' : 'none';
    this.msg.innerHTML = html || '';
    this.msg.style.top = this.g ? this.g.cy + 'px' : '50%';
  }

  // Wait until you tap one of the cards in view.playable. Resolves with that card.
  waitForCard() {
    return new Promise((resolve) => { this.waiter = resolve; });
  }

  onDown(e) {
    const el = e.target.closest('.card');
    if (!el || !this.waiter || !this.view) return;
    const id = el.dataset.id;
    const card = this.view.hands[0].find((c) => c.id === id);
    if (!card || (this.view.playable && !this.view.playable.has(id))) return;
    const w = this.waiter; this.waiter = null;
    w(card);
  }

  // A button in the middle of the felt; resolves when pressed.
  button(label) {
    const b = document.createElement('button');
    b.className = 'felt-btn primary';
    b.textContent = label;
    b.style.left = '50%';
    b.style.top = (this.g ? this.g.cy : this.T.height / 2) + 'px';
    this.ctx.felt.appendChild(b);
    const p = new Promise((resolve) => { b.onclick = () => resolve(); });
    p.el = b;
    return p;
  }
}

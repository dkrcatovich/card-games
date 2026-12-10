// Cribbage: you vs. the computer, first to 121.
// Each hand: deal 6, put 2 in the crib, cut a starter, peg (play to 31), then count hands and crib.

(() => {
  const WHO = ['You', 'Computer'];
  const WIN = 121;
  let ctx, T, g, run = 0, els, geo, waiter = null, viewState = null;
  const sleep = Table.sleep;
  const val = CribRules.val;

  // Card as text, like "7♥". ︎ asks for the plain (non-emoji) symbol.
  const SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const cardText = (c) => `<span style="color:${Cards.isRed(c) ? '#ff8f8f' : '#fff'};white-space:nowrap">${Cards.label(c.rank)}${SYM[c.suit]}︎</span>`;

  class GameOver extends Error {}

  // ---------- drawing ----------

  function layout() {
    const W = T.width, H = T.height, top = els.board.offsetHeight + 8, gap = 8;
    const ch = Math.min((H - top - gap * 5) / 4.1, (W / 6.4) * 1.4, 150);
    T.setSize(ch / 1.4);
    ctx.felt.classList.toggle('small-cards', T.cw < 58);
    const CH = T.ch;
    const rows = { cpuHand: top + gap, cpuPlay: top + gap + CH * 1.02, youPlay: H - gap - CH * 2.08, youHand: H - gap - CH };
    geo = { W, H, gap, rows, midY: (rows.cpuPlay + CH + rows.youPlay) / 2 };
  }

  function handXs(n, y) {
    const { W } = geo, cw = T.cw;
    const step = n > 1 ? Math.min(cw * 1.08, (W - 16 - cw) / (n - 1)) : 0;
    const x0 = (W - (step * (n - 1) + cw)) / 2;
    return [...Array(n)].map((_, k) => ({ x: x0 + k * step, y }));
  }

  // v = {hands:[[],[]], up:[bool,bool], played:[[],[]], pileIds:Set, crib:[], cribUp, deck:[], starter,
  //      playable:Set, selected:Set, msg}
  function render(v = viewState) {
    viewState = v;
    if (!v) return;
    const { W, gap, rows, midY } = geo, cw = T.cw, ch = T.ch;
    T.begin();
    const deckPos = { x: gap, y: midY - ch / 2 };
    v.deck.forEach((c, k) => T.place(c, deckPos.x + Math.min(k, 4) * 0.5, deckPos.y - Math.min(k, 4) * 0.5, { up: false, z: k + 1 }));
    if (v.starter) T.place(v.starter, deckPos.x + 3, deckPos.y - 3, { z: 60, from: deckPos });

    [['cpuHand', 1], ['youHand', 0]].forEach(([row, p]) => {
      const spots = handXs(v.hands[p].length, rows[row]);
      v.hands[p].forEach((c, k) => {
        const sel = v.selected && v.selected.has(c.id);
        const dim = p === 0 && v.playable && !v.playable.has(c.id);
        T.place(c, spots[k].x, spots[k].y - (sel ? ch * 0.18 : 0), {
          up: p === 0 || v.up[1], z: 10 + k, from: deckPos, cls: (sel ? 'sel' : '') + (dim ? ' dim' : ''),
        });
      });
    });

    // cards played during pegging sit in front of each player
    const playX0 = cw + gap * 3;
    [['cpuPlay', 1], ['youPlay', 0]].forEach(([row, p]) => {
      v.played[p].forEach((c, k) => {
        T.place(c, playX0 + k * cw * 0.5, rows[row], { z: 20 + k, cls: v.pileIds.has(c.id) ? '' : 'dim' });
      });
    });

    // the crib, on the right
    const cribX = W - cw - gap, cribY = midY - ch / 2;
    v.crib.forEach((c, k) => {
      if (v.cribUp) T.place(c, cribX - (3 - k) * cw * 0.55, cribY, { z: 30 + k });
      else T.place(c, cribX + k * 1, cribY - k * 1, { up: false, z: 30 + k });
    });
    T.end();

    els.cribLabel.style.left = Math.min(cribX + cw / 2, W - els.cribLabel.offsetWidth / 2 - 4) + 'px';
    els.cribLabel.style.top = (cribY + ch + 12) + 'px';
    els.cribLabel.innerHTML = g ? (g.dealer === 0 ? 'Your crib' : 'Computer\'s crib') : '';
    els.cribLabel.style.display = v.crib.length || v.cribPending ? '' : 'none';
    els.msg.style.top = midY + 'px';
    els.msg.style.display = v.msg ? '' : 'none';
    els.msg.innerHTML = v.msg || '';
    drawBoard();
  }

  // ---------- the cribbage board ----------
  // Drawn as SVG (vector shapes, like a tiny drawing script). Each player's 120 holes snake back and
  // forth in lanes: 2 lanes of 60 on wide screens, 4 lanes of 30 on phones so the holes stay big.
  // Each player has two pegs: the back peg leapfrogs past the front one to the new score.
  const STEP = 9.2, GROUP = 3.2, ROW = 12, X0 = 36;
  let B = null;                       // current board geometry: {lanes, per, laneLen, BW, BH}

  function boardGeometry(lanes) {
    const per = 120 / lanes;
    const laneLen = (per - 1) * STEP + (per / 5 - 1) * GROUP;
    const BH = 2 * lanes * ROW + 16 + 6;
    return { lanes, per, laneLen, BW: X0 + laneLen + 14, BH };
  }
  // y of lane k for player p: computer's lanes fill the top half, yours the bottom half (lane 0 outermost)
  const laneY = (p, k) => (p === 1 ? 11 + k * ROW : B.BH - 11 - k * ROW);

  function holeXY(p, score) {
    if (score <= -1) return { x: 9, y: laneY(p, 0) };                   // two start holes
    if (score === 0) return { x: 20, y: laneY(p, 0) };
    if (score >= WIN) return { x: 14, y: laneY(p, B.lanes - 1) };      // finish hole
    const lane = Math.floor((score - 1) / B.per), i = (score - 1) % B.per;
    const d = i * STEP + Math.floor(i / 5) * GROUP;
    return { x: X0 + (lane % 2 === 0 ? d : B.laneLen - d), y: laneY(p, lane) };
  }

  function buildBoard() {
    B = boardGeometry(ctx.felt.clientWidth < 560 ? 4 : 2);
    let holes = '';
    for (const p of [0, 1]) for (let s = -1; s <= WIN; s++) {
      const { x, y } = holeXY(p, s);
      holes += `<circle cx="${x.toFixed(1)}" cy="${y}" r="${s >= WIN ? 2.8 : 1.9}" class="hole"/>`;
    }
    // lane turns, drawn as faint arcs so you can follow the path
    let turns = '';
    for (const p of [0, 1]) for (let k = 0; k < B.lanes - 1; k++) {
      const right = k % 2 === 0, x = right ? X0 + B.laneLen + 6 : X0 - 6;
      turns += `<path d="M${x} ${laneY(p, k)} Q${x + (right ? 6 : -6)} ${(laneY(p, k) + laneY(p, k + 1)) / 2} ${x} ${laneY(p, k + 1)}" class="turn"/>`;
    }
    // with 2 lanes, mark between holes 30 and 31, which on the way back is 90/91, the "skunk line"
    let marks = '';
    if (B.lanes === 2) {
      const mx = ((holeXY(0, 30).x + holeXY(0, 31).x) / 2).toFixed(1);
      marks = `<line x1="${mx}" x2="${mx}" y1="5" y2="${B.BH - 5}" class="mark"/>`;
    }
    const peg = (p, k) => `<g class="peg p${p}" id="peg-${p}-${k}"><circle r="4.3" class="peg-body"/><circle r="1.6" cx="-1.2" cy="-1.3" class="peg-shine"/></g>`;
    els.board.innerHTML = `<div class="crib-names"></div>
      <svg viewBox="0 0 ${B.BW.toFixed(1)} ${B.BH}" class="crib-svg">
        <rect x="1" y="1" width="${(B.BW - 2).toFixed(1)}" height="${B.BH - 2}" rx="10" class="wood"/>
        <line x1="6" x2="${(B.BW - 6).toFixed(1)}" y1="${B.BH / 2}" y2="${B.BH / 2}" class="divider"/>
        ${marks}${turns}${holes}${peg(0, 0)}${peg(0, 1)}${peg(1, 0)}${peg(1, 1)}
      </svg>`;
    drawBoard(true);
  }

  function drawBoard(instant) {
    if (!g || !g.pegs) return;
    for (const p of [0, 1]) for (const k of [0, 1]) {
      const el = document.getElementById(`peg-${p}-${k}`);
      if (!el) continue;
      const { x, y } = holeXY(p, g.pegs[p][k]);
      if (instant) el.style.transition = 'none';
      el.style.transform = `translate(${x}px, ${y}px)`;
      if (instant) { void el.getBoundingClientRect(); el.style.transition = ''; }
    }
    const crib = (p) => (g.dealer === p ? ' <small>(crib)</small>' : '');
    els.board.querySelector('.crib-names').innerHTML =
      `<span class="you"><i></i>You <b>${g.scores[0]}</b>${crib(0)}</span>` +
      `<span class="cpu"><i></i>Computer <b>${g.scores[1]}</b>${crib(1)}</span>`;
  }

  // ---------- input ----------

  function waitForCard() { return new Promise((r) => { waiter = r; }); }
  function onDown(e) {
    const el = e.target.closest('.card');
    if (!el || !waiter || !viewState) return;
    const c = viewState.hands[0].find((x) => x.id === el.dataset.id);
    if (!c || (viewState.playable && !viewState.playable.has(c.id))) return;
    const w = waiter; waiter = null; w(c);
  }
  function button(label) {
    const b = document.createElement('button');
    b.className = 'felt-btn primary';
    b.textContent = label;
    b.style.left = '50%'; b.style.top = geo.midY + 'px';
    ctx.felt.appendChild(b);
    const p = new Promise((r) => { b.onclick = () => r(); });
    p.el = b;
    return p;
  }

  // ---------- game flow ----------

  function addScore(p, pts) {
    if (!pts) return;
    g.scores[p] = Math.min(WIN, g.scores[p] + pts);
    const pegs = g.pegs[p];
    pegs[pegs[0] < pegs[1] ? 0 : 1] = g.scores[p];      // the back peg jumps ahead
    drawBoard();
    if (g.scores[p] >= WIN) throw new GameOver();
  }

  async function playGame(my) {
    const live = () => ctx.alive() && my === run;
    g = { scores: [0, 0], dealer: Math.random() < 0.5 ? 0 : 1, pegs: [[0, -1], [0, -1]] };
    buildBoard();
    layout();
    try {
      while (live()) {
        await playHand(live);
        g.dealer = 1 - g.dealer;
      }
    } catch (e) {
      if (!(e instanceof GameOver)) throw e;
      if (!live()) return;
      const won = g.scores[0] >= WIN;
      ctx.record(won);
      const loser = won ? g.scores[1] : g.scores[0];
      const skunk = loser < 91 ? (loser < 61 ? ' A double skunk!' : ' A skunk!') : '';
      ctx.status(won ? '<b>You win!</b>' : 'The computer wins.');
      await sleep(600);
      await ctx.modal(`<h2>${won ? 'You win!' : 'The computer wins'}</h2><p>${g.scores[0]} to ${g.scores[1]}.${skunk}</p>`, [{ label: 'New game', value: 1 }]);
      if (live()) startGame();
    }
  }

  async function playHand(live) {
    const deck = Cards.shuffle(Cards.makeDeck());
    const hands = [Cards.sortHand(deck.splice(0, 6), true), Cards.sortHand(deck.splice(0, 6), true)];
    const v = { hands, up: [true, false], played: [[], []], pileIds: new Set(), crib: [], deck, starter: null, playable: null, selected: new Set(), cribPending: true };
    const dealerName = g.dealer === 0 ? 'your' : 'the computer\'s';
    render(v);
    await sleep(350);

    // ---- discard to the crib
    ctx.status(`Choose 2 cards for <b>${dealerName}</b> crib.`);
    while (true) {
      render(v);
      const btn = v.selected.size === 2 ? button('Send to crib') : null;
      const c = await Promise.race([waitForCard(), btn || new Promise(() => {})]);
      if (btn) btn.el.remove();
      if (!live()) return;
      if (!c) break;
      if (v.selected.has(c.id)) v.selected.delete(c.id);
      else if (v.selected.size < 2) v.selected.add(c.id);
    }
    waiter = null;
    const mine = hands[0].filter((c) => v.selected.has(c.id));
    const theirs = CribRules.chooseDiscard(hands[1], g.dealer === 1, deck);
    v.selected = new Set();
    hands[0] = hands[0].filter((c) => !mine.includes(c));
    hands[1] = hands[1].filter((c) => !theirs.includes(c));
    v.crib = mine.concat(theirs);
    render(v);
    await sleep(500);

    // ---- cut the starter
    const starter = deck.splice(Math.floor(Math.random() * deck.length), 1)[0];
    v.starter = starter;
    render(v);
    if (starter.rank === 11) {
      ctx.status(`The starter is a Jack: ${g.dealer === 0 ? 'you get' : 'the computer gets'} 2 for <b>his heels</b>.`);
      await sleep(1200);
      addScore(g.dealer, 2);
    }
    await sleep(500);
    if (!live()) return;

    // ---- pegging
    const keep = [hands[0].slice(), hands[1].slice()];
    let pile = [], turn = 1 - g.dealer, last = null;
    const count = () => pile.reduce((s, c) => s + val(c), 0);
    const say = (html) => { v.msg = `Count <b>${count()}</b>` + (html ? `<br>${html}` : ''); render(v); };
    const resetPile = () => { pile = []; v.pileIds = new Set(); };

    while (hands[0].length || hands[1].length) {
      const ok = CribRules.canPlay(hands[turn], count());
      if (ok.length) {
        let card;
        if (turn === 0) {
          ctx.status('Your turn to play a card.');
          v.playable = new Set(ok.map((c) => c.id));
          render(v);
          card = await waitForCard();
          v.playable = null;
        } else {
          ctx.status('The computer is playing&hellip;');
          await sleep(650);
          card = CribRules.choosePeg(hands[1], pile);
        }
        if (!live()) return;
        hands[turn] = hands[turn].filter((c) => c !== card);
        v.played[turn].push(card);
        pile.push(card); v.pileIds.add(card.id);
        last = turn;
        const r = CribRules.pegPoints(pile);
        const words = r.items.map((i) => `${i.what} for ${i.pts}`).join(', ');
        say(words ? `${WHO[turn]}: ${words}` : '');
        addScore(turn, r.total);
        if (r.total) await sleep(700);
        if (r.count === 31) { await sleep(700); resetPile(); say(''); }
        turn = 1 - turn;
      } else {
        const other = 1 - turn;
        if (CribRules.canPlay(hands[other], count()).length) {
          say(turn === 0 ? 'You can\'t play: <b>Go</b>' : 'Computer says <b>Go</b>');
          if (turn === 0) ctx.status('You have no card that fits under 31, so you say Go.');
          await sleep(1000);
          turn = other;
        } else {
          // nobody can play: last player gets 1 for the go, and the count starts over
          if (pile.length) {
            say(`${WHO[last]}: 1 for the go`);
            addScore(last, 1);
            await sleep(900);
          }
          resetPile(); say('');
          turn = 1 - last;
        }
      }
      if (!live()) return;
    }
    if (pile.length && count() < 31) {
      say(`${WHO[last]}: 1 for last card`);
      addScore(last, 1);
      await sleep(900);
    }
    await sleep(500);
    if (!live()) return;

    // ---- the show: count non-dealer, then dealer, then crib
    v.msg = '';
    v.played = [[], []];
    hands[0] = keep[0]; hands[1] = keep[1];
    v.up = [true, true];
    v.pileIds = new Set();
    render(v);
    const order = [[1 - g.dealer, 'hand'], [g.dealer, 'hand'], [g.dealer, 'crib']];
    for (const [p, what] of order) {
      const cards = what === 'crib' ? v.crib : hands[p];
      if (what === 'crib') { v.cribUp = true; render(v); }
      v.selected = new Set(cards.map((c) => c.id));
      if (what === 'crib') v.selected = new Set();
      render(v);
      const r = CribRules.scoreHand(cards, starter, what === 'crib');
      const title = (p === 0 ? 'Your ' : 'Computer\'s ') + what;
      let tally = 0;
      const lines = r.items.map((i) => { tally += i.pts; return `<div>${i.what}: ${i.cards.map(cardText).join(' ')} <span style="float:right">${tally}</span></div>`; }).join('');
      ctx.status(`Counting ${title.toLowerCase()} with starter ${cardText(starter)}.`);
      await ctx.modal(`<h2>${title}: ${r.total}</h2><p>${cards.map(cardText).join(' ')} &nbsp;+ starter ${cardText(starter)}</p>
        <div class="score-lines">${lines || '<div>Nothing. "Nineteen," as cribbage players say.</div>'}<div class="tot">Total <span style="float:right">${r.total}</span></div></div>`,
      [{ label: 'Continue', value: 1 }], { top: true });
      if (!live()) return;
      addScore(p, r.total);
    }
    v.selected = new Set();
  }

  function startGame() {
    run++;
    waiter = null;
    T.clear();
    viewState = null;
    playGame(run);
  }

  function showHelp() {
    ctx.modal(`<h2>Cribbage</h2><ul>
      <li>Each of you gets 6 cards and puts 2 into the <b>crib</b>, a bonus hand for the dealer. The dealer switches every hand (marked "crib" on the scoreboard).</li>
      <li>A <b>starter</b> card is turned up. If it's a Jack, the dealer pegs 2.</li>
      <li><b>Pegging:</b> take turns playing cards, keeping a running count that can't go over 31. Score 2 for making 15 or 31, 2 for a pair (6 for three, 12 for four), and 1 per card for runs of 3 or more. If you can't play, say Go; the last player to play gets 1.</li>
      <li><b>Counting:</b> each hand plus the starter scores 2 per combination adding to 15, 2 per pair, 1 per card in runs, 4 for a flush (5 with the starter), and 1 for the Jack of the starter's suit.</li>
      <li>Face cards count 10, Aces count 1. First to ${WIN} wins.</li></ul>`);
  }

  App.register('cribbage', {
    title: 'Cribbage',
    start(c) {
      ctx = c; T = c.table;
      els = {};
      els.board = document.createElement('div'); els.board.className = 'crib-board';
      els.msg = document.createElement('div'); els.msg.className = 'felt-msg';
      els.cribLabel = document.createElement('div'); els.cribLabel.className = 'seat';
      ctx.felt.append(els.board, els.msg, els.cribLabel);
      ctx.felt.onpointerdown = onDown;
      ctx.tools([
        { label: 'New', onClick: async () => { if (await ctx.modal('<h2>Start a new game?</h2>', [{ label: 'Cancel', value: 0, secondary: true }, { label: 'New game', value: 1 }])) startGame(); } },
        { label: '?', onClick: showHelp },
      ]);
      startGame();
    },
    resize() {
      if (g && B && (ctx.felt.clientWidth < 560 ? 4 : 2) !== B.lanes) buildBoard();
      layout(); render();
    },
  });
})();

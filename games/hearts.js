// Hearts: you against three computer players. Game ends when someone reaches 100; lowest score wins.
// The flow is written as one async function per hand, which reads top-to-bottom like a Python
// script that uses `await` to pause for your taps and for short animations.

(() => {
  const NAMES = ['You', 'West', 'North', 'East'];
  const PASS = [{ dir: 1, name: 'left' }, { dir: 3, name: 'right' }, { dir: 2, name: 'across' }, { dir: 0, name: '' }];
  const LIMIT = 100;
  let ctx, ui, g, run = 0;
  const sleep = Table.sleep;

  function view(extra = {}) {
    return {
      hands: g.hands, trick: g.trick, playable: null, selected: null, turn: null,
      labels: NAMES.map((n, i) => `${n}<br><b>${g.scores[i]}</b>` + (g.taken ? ` &middot; +${g.taken[i].reduce((s, c) => s + HeartsRules.points(c), 0)}` : '')),
      ...extra,
    };
  }

  async function playGame(my) {
    const live = () => ctx.alive() && my === run;
    g = { scores: [0, 0, 0, 0], handNo: 0, hands: [[], [], [], []], trick: [], taken: null };
    ui.layout();
    while (live()) {
      await playHand(live);
      if (!live()) return;
      if (Math.max(...g.scores) >= LIMIT) {
        const low = Math.min(...g.scores);
        const won = g.scores[0] === low;
        ctx.record(won);
        const winners = NAMES.filter((n, i) => g.scores[i] === low).join(' & ');
        await ctx.modal(`<h2>${won ? 'You win!' : winners + ' wins'}</h2>${scoreTable()}`, [{ label: 'New game', value: 1 }]);
        if (live()) startGame();
        return;
      }
      g.handNo++;
    }
  }

  function scoreTable(handPts) {
    const low = Math.min(...g.scores);
    return '<table><tr><th></th>' + (handPts ? '<th>This hand</th>' : '') + '<th>Total</th></tr>' +
      NAMES.map((n, i) => `<tr class="${g.scores[i] === low ? 'win' : ''}"><td>${n}</td>` +
        (handPts ? `<td>+${handPts[i]}</td>` : '') + `<td>${g.scores[i]}</td></tr>`).join('') + '</table>';
  }

  async function playHand(live) {
    const deck = Cards.shuffle(Cards.makeDeck());
    g.hands = [0, 1, 2, 3].map((i) => Cards.sortHand(deck.slice(i * 13, i * 13 + 13)));
    g.trick = []; g.taken = [[], [], [], []];
    ui.render(view());
    await sleep(350);

    // ---- passing
    const pass = PASS[g.handNo % 4];
    if (pass.dir) {
      const sel = new Set();
      ctx.status(`Choose 3 cards to pass <b>${pass.name}</b> to ${NAMES[pass.dir]}.`);
      while (true) {
        ui.render(view({ selected: sel }));
        const btn = sel.size === 3 ? ui.button(`Pass ${pass.name}`) : null;
        const picked = await Promise.race([ui.waitForCard(), btn || new Promise(() => {})]);
        if (btn) btn.el.remove();
        if (!live()) return;
        if (!picked) break;                          // the Pass button was pressed
        if (sel.has(picked.id)) sel.delete(picked.id);
        else if (sel.size < 3) sel.add(picked.id);
      }
      ui.waiter = null;
      const out = [0, 1, 2, 3].map((i) => (i === 0 ? g.hands[0].filter((c) => sel.has(c.id)) : HeartsRules.choosePass(g.hands[i])));
      out.forEach((cards, i) => { g.hands[i] = g.hands[i].filter((c) => !cards.includes(c)); });
      out.forEach((cards, i) => { const to = (i + pass.dir) % 4; g.hands[to] = Cards.sortHand(g.hands[to].concat(cards)); });
      const got = new Set(out[(4 - pass.dir) % 4].map((c) => c.id));
      ctx.status(`${NAMES[(4 - pass.dir) % 4]} passed you the raised cards.`);
      ui.render(view({ selected: got }));
      await sleep(1600);
      if (!live()) return;
    }

    // ---- 13 tricks
    const st = { heartsBroken: false, firstTrick: true, played: new Set() };
    let leader = g.hands.findIndex(HeartsRules.has2C);
    for (let t = 0; t < 13; t++) {
      g.trick = [];
      for (let k = 0; k < 4; k++) {
        const seat = (leader + k) % 4;
        let card;
        if (seat === 0) {
          const legal = HeartsRules.legalPlays(g.hands[0], g.trick, st);
          ctx.status(hint(legal, st));
          ui.render(view({ turn: 0, playable: new Set(legal.map((c) => c.id)) }));
          card = await ui.waitForCard();
        } else {
          ui.render(view({ turn: seat }));
          ctx.status(`${NAMES[seat]} is thinking&hellip;`);
          await sleep(480);
          card = HeartsRules.choosePlay(g.hands[seat], g.trick, st);
        }
        if (!live()) return;
        g.hands[seat] = g.hands[seat].filter((c) => c !== card);
        g.trick.push({ seat, card });
        st.played.add(card.id);
        if (card.suit === 'H') st.heartsBroken = true;
        ui.render(view());
      }
      const w = g.trick[HeartsRules.winner(g.trick)].seat;
      const pts = g.trick.reduce((s, x) => s + HeartsRules.points(x.card), 0);
      ctx.status(`${w === 0 ? 'You take' : NAMES[w] + ' takes'} the trick` + (pts ? ` (<b>${pts}</b> point${pts > 1 ? 's' : ''}).` : '.'));
      await sleep(900);
      if (!live()) return;
      g.taken[w].push(...g.trick.map((x) => x.card));
      ui.render(view({ collectTo: w }));
      await sleep(380);
      g.trick = [];
      ui.render(view());
      leader = w;
      st.firstTrick = false;
    }

    // ---- score the hand
    const { pts, moon } = HeartsRules.handScore(g.taken);
    pts.forEach((p, i) => { g.scores[i] += p; });
    g.taken = null;
    ui.render(view());
    const head = moon === 0 ? 'You shot the moon!' : moon > 0 ? `${NAMES[moon]} shot the moon!` : `End of hand ${g.handNo + 1}`;
    await ctx.modal(`<h2>${head}</h2>${scoreTable(pts)}`, [{ label: 'Next hand', value: 1 }]);
  }

  function hint(legal, st) {
    if (st.firstTrick && !g.trick.length) return 'You have the 2 of clubs. Tap it to lead.';
    if (!g.trick.length) return st.heartsBroken ? 'Your lead.' : 'Your lead. Hearts aren\'t broken yet, so you can\'t lead one.';
    return legal[0].suit === g.trick[0].card.suit ? 'Your turn. Follow suit.' : 'Your turn. You can\'t follow suit, so play anything.';
  }

  function startGame() {
    run++;
    ctx.table.clear();
    playGame(run);
  }

  function showHelp() {
    ctx.modal(`<h2>Hearts</h2><ul>
      <li>Avoid points: each heart is 1 point and the Queen of Spades is 13. Lowest score wins when someone reaches 100.</li>
      <li>Before each hand, pass 3 cards (left, right, across, then no pass).</li>
      <li>The 2 of clubs leads the first trick. Follow the suit that was led if you can. Highest card of that suit takes the trick.</li>
      <li>No points on the first trick, and you can't lead hearts until one has been played.</li>
      <li>Take all 26 points and you "shoot the moon": everyone else gets 26 instead.</li></ul>`);
  }

  App.register('hearts', {
    title: 'Hearts',
    start(c) {
      ctx = c;
      ui = new TrickUI(ctx);
      ctx.tools([
        { label: 'New', onClick: async () => { if (await ctx.modal('<h2>Start a new game?</h2>', [{ label: 'Cancel', value: 0, secondary: true }, { label: 'New game', value: 1 }])) startGame(); } },
        { label: '?', onClick: showHelp },
      ]);
      startGame();
    },
    resize() { ui.rerender(); },
  });
})();

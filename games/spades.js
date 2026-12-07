// Spades: you and North (computer partner) vs West and East. First team to 500 wins.

(() => {
  const NAMES = ['You', 'West', 'North', 'East'];
  const LIMIT = 500;
  let ctx, ui, g, run = 0;
  const sleep = Table.sleep;
  const teamOf = (seat) => seat % 2;      // 0 = you & North, 1 = West & East
  const TEAM = ['You & North', 'West & East'];

  function view(extra = {}) {
    return {
      hands: g.hands, trick: g.trick, playable: null, selected: null, turn: null,
      labels: NAMES.map((n, i) => {
        const bid = g.bids && g.bids[i] != null ? (g.bids[i] === 0 ? 'Nil' : g.bids[i]) : '&ndash;';
        return `${n}<br>Bid <b>${bid}</b> &middot; Won <b>${g.tricks ? g.tricks[i] : 0}</b>`;
      }),
      ...extra,
    };
  }

  function statusScores(text) {
    ctx.status(`${text} <span style="opacity:.75">&nbsp;|&nbsp; Us <b>${g.scores[0]}</b> (${g.bags[0]} bags) &middot; Them <b>${g.scores[1]}</b> (${g.bags[1]} bags)</span>`);
  }

  async function playGame(my) {
    const live = () => ctx.alive() && my === run;
    g = { scores: [0, 0], bags: [0, 0], dealer: 3, hands: [[], [], [], []], trick: [], bids: null, tricks: null };
    ui.layout();
    while (live()) {
      await playHand(live);
      if (!live()) return;
      const [a, b] = g.scores;
      if ((a >= LIMIT || b >= LIMIT) && a !== b) {
        const won = a > b;
        ctx.record(won);
        await ctx.modal(`<h2>${won ? 'You and North win!' : 'West and East win'}</h2>${scoreTable()}`, [{ label: 'New game', value: 1 }]);
        if (live()) startGame();
        return;
      }
      g.dealer = (g.dealer + 1) % 4;
    }
  }

  function scoreTable(rows) {
    return '<table><tr><th></th><th>Bid</th><th>Won</th><th>Hand</th><th>Total</th></tr>' +
      [0, 1].map((t) => {
        const r = rows ? rows[t] : null;
        return `<tr class="${g.scores[t] >= g.scores[1 - t] ? 'win' : ''}"><td>${TEAM[t]}</td>` +
          (r ? `<td>${r.bid}</td><td>${r.won}</td><td>${r.points >= 0 ? '+' : ''}${r.points}</td>` : '<td></td><td></td><td></td>') +
          `<td>${g.scores[t]}</td></tr>`;
      }).join('') + '</table>';
  }

  async function askBid() {
    const suggest = SpadesRules.chooseBid(g.hands[0], g.bids[2]);
    const buttons = ['<button class="nil" data-v="0">Nil (0)</button>']
      .concat([...Array(13)].map((_, i) => `<button data-v="${i + 1}" class="${i + 1 === suggest ? 'primary' : ''}">${i + 1}</button>`));
    const partner = g.bids[2] != null ? `North bid <b>${g.bids[2] === 0 ? 'Nil' : g.bids[2]}</b>. ` : '';
    ctx.modal(`<h2>Your bid</h2><p>${partner}How many tricks will you take? The highlighted number is a suggestion.</p>
      <div class="bid-grid">${buttons.join('')}</div>`, [], { top: true });
    // The bid buttons are plain HTML inside the popup, so hook up their clicks here.
    const m = document.getElementById('modal');
    return new Promise((resolve) => {
      document.querySelectorAll('#modal-box .bid-grid button').forEach((b) => {
        b.onclick = () => {
          m.classList.add('hidden');
          resolve(+b.dataset.v);
        };
      });
    });
  }

  async function playHand(live) {
    const deck = Cards.shuffle(Cards.makeDeck());
    g.hands = [0, 1, 2, 3].map((i) => Cards.sortHand(deck.slice(i * 13, i * 13 + 13)));
    g.trick = []; g.bids = [null, null, null, null]; g.tricks = [0, 0, 0, 0];
    ui.render(view());
    await sleep(400);

    // ---- bidding, starting left of the dealer
    for (let k = 1; k <= 4; k++) {
      const seat = (g.dealer + k) % 4;
      ui.render(view({ turn: seat }));
      if (seat === 0) {
        statusScores('Your bid.');
        g.bids[0] = await askBid();
      } else {
        statusScores(`${NAMES[seat]} is bidding&hellip;`);
        await sleep(600);
        g.bids[seat] = SpadesRules.chooseBid(g.hands[seat], g.bids[(seat + 2) % 4]);
      }
      if (!live()) return;
      ui.render(view());
    }

    // ---- 13 tricks
    const st = { spadesBroken: false, bids: g.bids, tricks: g.tricks, played: new Set() };
    let leader = (g.dealer + 1) % 4;
    for (let t = 0; t < 13; t++) {
      g.trick = [];
      for (let k = 0; k < 4; k++) {
        const seat = (leader + k) % 4;
        let card;
        if (seat === 0) {
          const legal = SpadesRules.legalPlays(g.hands[0], g.trick, st);
          statusScores(!g.trick.length ? (st.spadesBroken ? 'Your lead.' : 'Your lead. Spades aren\'t broken yet.')
            : legal[0].suit === g.trick[0].card.suit ? 'Your turn. Follow suit.' : 'Your turn. You can trump with a spade.');
          ui.render(view({ turn: 0, playable: new Set(legal.map((c) => c.id)) }));
          card = await ui.waitForCard();
        } else {
          ui.render(view({ turn: seat }));
          statusScores(`${NAMES[seat]} is thinking&hellip;`);
          await sleep(480);
          card = SpadesRules.choosePlay(g.hands[seat], g.trick, st, seat);
        }
        if (!live()) return;
        g.hands[seat] = g.hands[seat].filter((c) => c !== card);
        g.trick.push({ seat, card });
        st.played.add(card.id);
        if (card.suit === 'S') st.spadesBroken = true;
        ui.render(view());
      }
      const w = g.trick[SpadesRules.winner(g.trick)].seat;
      g.tricks[w]++;
      statusScores(`${w === 0 ? 'You take' : NAMES[w] + ' takes'} the trick.`);
      await sleep(900);
      if (!live()) return;
      ui.render(view({ collectTo: w }));
      await sleep(380);
      g.trick = [];
      ui.render(view());
      leader = w;
    }

    // ---- score
    const rows = [0, 1].map((t) => {
      const members = [t, t + 2];
      const r = SpadesRules.teamScore(g.bids, g.tricks, members);
      g.bags[t] += r.bags;
      let penalty = 0;
      while (g.bags[t] >= 10) { g.bags[t] -= 10; penalty += 100; }
      r.points -= penalty;
      g.scores[t] += r.points;
      r.bid = members.map((i) => (g.bids[i] === 0 ? 'Nil' : g.bids[i])).join(' + ');
      r.won = members.map((i) => g.tricks[i]).join(' + ');
      r.penalty = penalty;
      return r;
    });
    const notes = rows.map((r, t) => (r.penalty ? `<p>${TEAM[t]} hit 10 bags: &minus;${r.penalty}.</p>` : '')).join('');
    statusScores('Hand over.');
    await ctx.modal(`<h2>Hand over</h2>${scoreTable(rows)}${notes}`, [{ label: 'Next hand', value: 1 }]);
  }

  function startGame() {
    run++;
    ctx.table.clear();
    playGame(run);
  }

  function showHelp() {
    ctx.modal(`<h2>Spades</h2><ul>
      <li>You and North are partners against West and East. Spades are always trump.</li>
      <li>Everyone bids how many tricks they'll take. Your team's bids are added together.</li>
      <li>Make your team's bid: score 10 per trick bid, plus 1 per extra trick (a "bag"). Miss it: lose 10 per trick bid.</li>
      <li>Every 10 bags costs 100 points, so don't take too many extra tricks.</li>
      <li><b>Nil</b> means you bid to take no tricks: +100 if you succeed, &minus;100 if you take any.</li>
      <li>Follow the suit led if you can; otherwise play anything, including a spade to trump. Spades can't be led until one has been played.</li>
      <li>First team to ${LIMIT} wins.</li></ul>`);
  }

  App.register('spades', {
    title: 'Spades',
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

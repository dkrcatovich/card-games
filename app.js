// App shell: switches between the home screen and a game, and gives games a few shared helpers.
//
// Each game file registers itself like:   App.register('hearts', { title, start(ctx), resize() })
// Think of App.games as a Python dict of name -> game module.
// The URL hash picks the game (#hearts), so the browser Back button returns to the menu.

const App = (() => {
  const games = {};
  let current = null;
  let session = 0;            // bumps every time a game starts; old game loops see it changed and stop

  const $ = (id) => document.getElementById(id);
  const felt = $('felt');
  const table = new Table(felt);

  // ---- saved stats (localStorage is a tiny key/value store in the browser, like a shelve file)
  const STATS_KEY = 'card-table-stats';
  function loadStats() {
    try { return JSON.parse(localStorage.getItem(STATS_KEY)) || {}; } catch { return {}; }
  }
  function record(game, won) {
    const s = loadStats();
    s[game] = s[game] || { played: 0, won: 0 };
    s[game].played++;
    if (won) s[game].won++;
    saveStats(s);
    Cloud.push(s);
  }
  function saveStats(s) { localStorage.setItem(STATS_KEY, JSON.stringify(s)); }
  function showTileStats() {
    const s = loadStats();
    document.querySelectorAll('.tile-stats').forEach((el) => {
      const g = s[el.dataset.game];
      el.textContent = g ? `Won ${g.won} of ${g.played}` : '';
    });
  }

  // ---- settings per game (remembered between visits)
  function setting(game, key, fallback) {
    const v = localStorage.getItem(`card-table-${game}-${key}`);
    return v === null ? fallback : JSON.parse(v);
  }
  function saveSetting(game, key, value) {
    localStorage.setItem(`card-table-${game}-${key}`, JSON.stringify(value));
  }

  // ---- modal popup. Returns a Promise of the value of the button pressed.
  // opts.top: show it near the top so the cards below stay visible.
  function modal(html, buttons = [{ label: 'OK', value: true }], opts = {}) {
    const box = $('modal-box');
    $('modal').classList.toggle('top', !!opts.top);
    box.innerHTML = html + '<div class="modal-buttons"></div>';
    const row = box.querySelector('.modal-buttons');
    $('modal').classList.remove('hidden');
    return new Promise((resolve) => {
      for (const b of buttons) {
        const btn = document.createElement('button');
        btn.textContent = b.label;
        if (b.primary !== false) btn.className = 'primary';
        if (b.secondary) btn.className = '';
        btn.onclick = () => { closeModal(); resolve(b.value); };
        row.appendChild(btn);
      }
    });
  }
  function closeModal() { $('modal').classList.add('hidden'); $('modal-box').innerHTML = ''; }

  // ---- toolbar buttons for the current game
  function tools(list) {
    const bar = $('game-tools');
    bar.innerHTML = '';
    for (const t of list) {
      const b = document.createElement('button');
      b.textContent = t.label;
      if (t.id) b.id = t.id;
      b.onclick = t.onClick;
      bar.appendChild(b);
    }
  }

  function status(text) { $('status').innerHTML = text || ''; }

  function route() {
    const key = location.hash.slice(1);
    closeModal();
    session++;
    table.clear();
    felt.innerHTML = '';
    felt.onpointerdown = felt.onpointermove = felt.onpointerup = felt.onpointercancel = null;
    felt.className = 'felt';
    status('');
    current = games[key] || null;
    $('screen-home').classList.toggle('active', !current);
    $('screen-game').classList.toggle('active', !!current);
    if (!current) { showTileStats(); return; }
    $('game-title').textContent = current.title;
    document.title = current.title + ' · Card Table';
    const mine = session;
    current.start({
      key, felt, table, tools, status, modal, record: (won) => record(key, won),
      setting: (k, f) => setting(key, k, f), saveSetting: (k, v) => saveSetting(key, k, v),
      alive: () => session === mine,
    });
  }

  // ---- account: optional sign-in to sync stats (see engine/cloud.js)
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function renderAccount(state, user) {
    const el = $('account');
    const email = user ? `<b>${esc(user.email || 'you')}</b>` : '';
    const out = ' &middot; <button class="link" data-act="out">Sign out</button>';
    el.innerHTML = {
      off: '<button data-act="in">Sign in to sync your stats</button><small>Optional. Stats always save on this device.</small>',
      loading: '<small>Signing in&hellip;</small>',
      synced: `<small>Stats synced as ${email}${out}</small>`,
      unapproved: `<small>Signed in as ${email}. Waiting for approval, so stats stay on this device for now.${out}</small>`,
      'need-email': '<small>Finishing sign-in&hellip;</small>',
      error: `<small>Couldn't reach the stats server. Stats are saved on this device.${user ? out : ''}</small>`,
    }[state];
    el.querySelectorAll('button').forEach((b) => {
      b.onclick = b.dataset.act === 'in' ? signInDialog : () => Cloud.signOut();
    });
    if (state === 'synced') showTileStats();
    if (state === 'need-email') confirmEmailDialog();
  }

  function signInDialog() {
    modal(`<h2>Sign in</h2><p>Your stats will follow you to any device where you sign in.</p>
      <button class="primary wide" id="g-in">Continue with Google</button>
      <p class="or">or get a sign-in link by email</p>
      <input type="email" id="em" placeholder="you@example.com" autocomplete="email">
      <button class="wide" id="em-go">Email me a link</button>
      <p id="sign-msg" class="sign-msg"></p>`, [{ label: 'Close', value: 0, secondary: true }]);
    const msg = (t) => { $('sign-msg').textContent = t; };
    $('g-in').onclick = async () => {
      try { await Cloud.signInWithGoogle(); closeModal(); }
      catch (e) { msg(e.code === 'auth/popup-blocked' ? 'The sign-in window was blocked. Try the email link instead.' : 'Sign-in didn\'t finish. Try again or use the email link.'); }
    };
    $('em-go').onclick = async () => {
      const email = $('em').value.trim();
      if (!/^\S+@\S+\.\S+$/.test(email)) { msg('Type your email address first.'); return; }
      try { await Cloud.sendEmailLink(email); msg(`Link sent to ${email}. Open it on this device to finish signing in.`); }
      catch (e) { msg('Couldn\'t send the link. Check the address and try again.'); }
    };
  }

  // Opened the emailed link on a different device than the one that asked for it: Firebase
  // needs the address typed again (a safety check so a forwarded link can't sign someone else in).
  function confirmEmailDialog() {
    let typed = '';
    modal(`<h2>Finish signing in</h2><p>Type the email address the link was sent to.</p>
      <input type="email" id="em2" autocomplete="email">`,
    [{ label: 'Cancel', value: 0, secondary: true }, { label: 'Sign in', value: 1 }]).then(async (go) => {
      if (!go) return;
      try { await Cloud.finishEmailLink(typed.trim()); }
      catch { renderAccount('error', null); }
    });
    $('em2').oninput = (e) => { typed = e.target.value; };   // the popup is cleared when it closes, so keep a copy
  }

  Cloud.init(loadStats, saveStats);
  Cloud.onChange(renderAccount);

  window.addEventListener('hashchange', route);
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => current && current.resize && current.resize(), 60);
  });
  window.addEventListener('DOMContentLoaded', route);

  return { register: (key, game) => { games[key] = game; }, table };
})();

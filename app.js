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
    localStorage.setItem(STATS_KEY, JSON.stringify(s));
  }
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

  window.addEventListener('hashchange', route);
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => current && current.resize && current.resize(), 60);
  });
  window.addEventListener('DOMContentLoaded', route);

  return { register: (key, game) => { games[key] = game; }, table };
})();

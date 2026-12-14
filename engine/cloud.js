// Cloud: optional sign-in so your stats follow you across devices (Firebase).
//
// Nothing here is needed to play. Stats always save on the device first (localStorage).
// If you sign in AND DK has approved your email, they are also copied to Firebase and
// merged with what's there, so every device ends up with the same numbers.
//
// The Firebase library is about 1 MB, so it only loads when you sign in (or were signed in
// before). That's done with `await import(...)`, which is like a lazy `import` in Python.
//
// Who may save is decided by Firestore security rules on Firebase's side (see firestore.rules),
// not by this file, so the public key below is safe to publish.

const Cloud = (() => {
  const CONFIG = {
    apiKey: 'AIzaSyDhPra7AiCWpW4nGARvjHNjT5EcgOFS3p4',
    authDomain: 'dk-games-a342c.firebaseapp.com',
    projectId: 'dk-games-a342c',
    storageBucket: 'dk-games-a342c.firebasestorage.app',
    messagingSenderId: '327132332597',
    appId: '1:327132332597:web:bcb145f08601fe16bfe77c',
  };
  const APP = 'cardTable';                    // this game's slot in the player's record
  const WAS_SIGNED_IN = 'card-table-cloud';   // remembers to load Firebase on the next visit
  const EMAIL_FOR_LINK = 'card-table-email-for-link';

  // state: 'off' (not signed in) | 'loading' | 'synced' | 'unapproved' | 'need-email' | 'error'
  let state = 'off', user = null, fb = null, listeners = [], getLocal = null, setLocal = null;

  function emit() { listeners.forEach((f) => f(state, user)); }
  function setState(s) { state = s; emit(); }

  async function load() {
    if (fb) return fb;
    const [appMod, authMod, dbMod] = await Promise.all([
      import('../vendor/firebase/firebase-app.js'),
      import('../vendor/firebase/firebase-auth.js'),
      import('../vendor/firebase/firebase-firestore.js'),
    ]);
    const app = appMod.initializeApp(CONFIG);
    fb = { ...authMod, ...dbMod, auth: authMod.getAuth(app), db: dbMod.getFirestore(app) };
    fb.onAuthStateChanged(fb.auth, onUser);
    return fb;
  }

  // Merge two stats dicts by taking the larger count for each game/field.
  // (Counts only go up, so the larger one is the more complete record.)
  function merge(a = {}, b = {}) {
    const out = {};
    for (const game of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = a[game] || {}, y = b[game] || {};
      out[game] = {};
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) out[game][k] = Math.max(x[k] || 0, y[k] || 0);
    }
    return out;
  }

  async function onUser(u) {
    user = u;
    if (!u) { localStorage.removeItem(WAS_SIGNED_IN); setState('off'); return; }
    localStorage.setItem(WAS_SIGNED_IN, '1');
    setState('loading');
    try {
      const ref = fb.doc(fb.db, 'players', u.uid);
      const snap = await fb.getDoc(ref);
      const cloud = snap.exists() ? (snap.data().apps || {})[APP] || {} : {};
      const merged = merge(getLocal(), cloud.stats);
      setLocal(merged);
      await write(merged);
      setState('synced');
    } catch (e) {
      console.warn('Cloud sync:', e.code || e);
      setState(e.code === 'permission-denied' ? 'unapproved' : 'error');
    }
  }

  async function write(stats) {
    const ref = fb.doc(fb.db, 'players', user.uid);
    await fb.setDoc(ref, {
      email: user.email,
      apps: { [APP]: { stats } },
      updated: fb.serverTimestamp(),
    }, { merge: true });
  }

  const api = {
    // getLocal/setLocal: functions that read and replace the on-device stats dict
    init(get, set) {
      getLocal = get; setLocal = set;
      const linkLanding = /[?&]mode=signIn/.test(location.search) && /oobCode=/.test(location.search);
      if (localStorage.getItem(WAS_SIGNED_IN) || linkLanding) {
        load()
          .then(() => (linkLanding ? api.finishEmailLink() : null))
          .then((r) => { if (r === 'need-email') setState('need-email'); })
          .catch((e) => { console.warn('Cloud:', e.code || e); setState('error'); });
      }
    },
    onChange(f) { listeners.push(f); f(state, user); },
    get state() { return state; },
    get user() { return user; },

    async signInWithGoogle() {
      await load();
      await fb.signInWithPopup(fb.auth, new fb.GoogleAuthProvider());
    },

    async sendEmailLink(email) {
      await load();
      const url = location.origin + location.pathname;     // come back to this page
      await fb.sendSignInLinkToEmail(fb.auth, email, { url, handleCodeInApp: true });
      localStorage.setItem(EMAIL_FOR_LINK, email);
    },

    // Called when you arrive from the emailed link. Needs the email address again;
    // it's remembered if you asked for the link on this same device.
    async finishEmailLink(typedEmail) {
      await load();
      if (!fb.isSignInWithEmailLink(fb.auth, location.href)) return 'no-link';
      const email = typedEmail || localStorage.getItem(EMAIL_FOR_LINK);
      if (!email) return 'need-email';
      await fb.signInWithEmailLink(fb.auth, email, location.href);
      localStorage.removeItem(EMAIL_FOR_LINK);
      history.replaceState(null, '', location.pathname + location.hash);   // tidy the address bar
      return 'ok';
    },

    async signOut() { if (fb) await fb.signOut(fb.auth); },

    // Called after a game is recorded. Quietly does nothing unless synced.
    push(stats) {
      if (state !== 'synced' || !user) return;
      write(stats).catch((e) => { console.warn('Cloud save:', e.code || e); setState(e.code === 'permission-denied' ? 'unapproved' : 'error'); });
    },
  };
  return api;
})();

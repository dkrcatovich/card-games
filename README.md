# Card Table

Four classic card games in one web app: **Solitaire (Klondike)**, **Hearts**, **Spades** and **Cribbage**.
Plain HTML, CSS and JavaScript, no build step, works offline once loaded, and can be added to a phone's home screen.

## Run it

```
python3 serve.py
```

then open http://localhost:8771. In Safari, a hard refresh is Cmd+Option+R.

## How the code is organized

```
index.html            the page: home menu, one shared game screen, suit shapes (SVG)
style.css             all the look, including how a card is drawn
app.js                the "router": #hearts in the URL opens Hearts; shared popups, toolbar, saved stats
engine/cards.js       deck, shuffle, sorting (cards are plain objects, like Python dicts)
engine/table.js       draws cards and slides them around (see below)
engine/cloud.js       optional sign-in and stats sync (Firebase)
firestore.rules       who may save stats (paste into the Firebase console)
vendor/firebase/      Firebase library, loaded only when signing in
games/klondike.js     Solitaire, rules and screen in one file
games/trick-ui.js     the 4-seat table layout shared by Hearts and Spades
games/*-rules.js      rules + computer strategy for Hearts, Spades, Cribbage (no drawing code)
games/hearts.js etc.  the game flow for each: deal, pass/bid, play, score
tools/check.js        rule tests: node tools/check.js
tools/icon.html       source for the app icon
sw.js                 offline cache (network first, so updates show right away)
```

### Python analogies

- **Cards** are objects like `{"id": "QS", "rank": 12, "suit": "S"}`. A hand is a list of them.
- **Drawing** works like "re-describe the whole table every time": `table.begin()`, then `table.place(card, x, y)`
  for each visible card, then `table.end()`. Each card keeps the same HTML element between redraws
  (looked up by id, like a dict), so when its position changes the browser animates the slide for you.
- **Game flow** in Hearts, Spades and Cribbage is an `async` function, like Python's `asyncio`.
  `await ui.waitForCard()` pauses until you tap a card; `await sleep(480)` gives the computer a beat to "think".
  It reads top to bottom like a script: deal, pass, then `for trick in range(13)`.
- **Rules files** are pure functions (input: hand and trick; output: a card), so they can be tested in Node
  without a browser, the way you'd unit test a Python module.

## Synced stats (optional sign-in)

Stats always save on the device. Players can also sign in (Google, or a link by email) so their stats
follow them across devices. This uses Firebase (project `dk-games-a342c`, free Spark plan):

- `engine/cloud.js` signs in and merges on-device stats with the saved copy (larger count wins).
  The Firebase library (`vendor/firebase/`) only loads when someone signs in.
- `firestore.rules` decides who may save: only people whose email is in the `approved` collection.
  To approve a friend: Firebase console > Firestore > `approved` > Add document, with their email
  in lowercase as the Document ID (add any field, e.g. `name`).
- Not approved? They can still sign in and play; stats just stay on their device.

## Computer players

- **Hearts:** passes the Queen/King/Ace of spades when short on spades, high hearts, and short suits.
  Ducks under the winning card when it can, dumps the Queen of spades and high hearts when void.
- **Spades:** bids by counting likely tricks (aces, protected kings, long spades, short suits to trump).
  Covers a partner who's winning, trumps cheaply when the team still needs tricks, ducks to avoid bags once the bid is made,
  and plays to protect a partner's Nil.
- **Cribbage:** picks its discard by trying all 15 choices against every possible starter card,
  and pegs to score while avoiding counts of 5 and 21.

## Changing things

Bump `VERSION` in `sw.js` whenever you change a file, so installed copies pick up the update.

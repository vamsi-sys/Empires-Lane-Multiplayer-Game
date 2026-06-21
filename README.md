# Empire Lane — an online tycoon board game

A property-trading board game (Monopoly-style rules, entirely original board,
names, and cards) that runs **peer-to-peer in the browser** — no backend
server, no database, no sign-up. One player "hosts" a table and shares a
room code; up to three more players join from their own browsers and the
game stays in sync in real time.

It's built as plain HTML/CSS/JS with **zero build step**, so it deploys
straight to GitHub Pages.

# Empire Lane — an online tycoon board game

[![Deployment Status](https://img.shields.io/badge/Play_Game-Live_on_GitHub_Pages-success?style=for-the-badge&logo=github)](https://vamsi-sys.github.io/Empires-Lane-Multiplayer-Game/)
---

## How the multiplayer works (read this first)

GitHub Pages only serves static files — it can't run a game server. So
instead of a server, this game uses **WebRTC** (via the [PeerJS](https://peerjs.com)
library) to connect players' browsers directly to each other:

- The **host's** browser opens a "room" and becomes the source of truth —
  it runs all the game logic (dice, rent, cards, bankruptcy, AI players).
- **Guests** connect to the host using a short room code. Their browsers
  just display whatever the host sends them and send back button clicks
  ("I rolled," "I'll buy it," "End turn").
- PeerJS uses a small *free public signaling server* only to help the two
  browsers find each other — once connected, all game data flows directly
  between players, not through any server of ours.

**Practical implications:**
- The **host must keep their tab open** for the whole game — if they close
  it, the table closes for everyone.
- Works great on the same Wi-Fi, and generally fine across different
  networks too (WebRTC handles that automatically). Very restrictive
  corporate/school firewalls can occasionally block it — if a join fails,
  try a different network or a phone hotspot.
- No accounts, no API keys, no costs.

---

## Run it locally first (recommended)

1. Unzip the project.
2. From inside the folder, start any static file server, e.g.:
   ```bash
   npx serve .
   # or
   python3 -m http.server 8080
   ```
3. Open the printed `localhost` URL in **two different browser tabs** (or
   two browsers, or your phone over the same Wi-Fi using your computer's
   local IP instead of `localhost`).
4. In one tab click **Host a table**, in the other click **Join a table**
   with the room code shown. Play a full round to confirm dice, buying,
   rent, building, jail, and bankruptcy all behave as expected.

> PeerJS works fine on `localhost`, so you can fully test multiplayer
> before ever deploying.

---

## Deploy to GitHub Pages

1. Create a new GitHub repository and push this folder as-is:
   ```bash
   git init
   git add .
   git commit -m "Empire Lane: online tycoon board game"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
2. On GitHub: **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to "Deploy from a branch,"
   branch `main`, folder `/ (root)`. Save.
4. After a minute, your game is live at
   `https://<your-username>.github.io/<your-repo>/`.

That's it — no build step, no `npm install`, no CI config needed, since
everything is plain static HTML/CSS/JS.

---

## Files

| File | Purpose |
|---|---|
| `index.html` | Home / lobby / game screens and modals |
| `styles.css` | Full visual design system (felt-and-brass tycoon theme) |
| `net.js` | Thin PeerJS wrapper (host a room / join a room / send / broadcast) |
| `game.js` | Board data, card decks, rendering, and the host-authoritative game engine |

---

## Game rules at a glance

- 2–4 seats; any empty seat can be a **House (AI)** player or a human.
- Unclaimed human seats are simply played by the host (pass the laptop
  around) — so it also works as a local hotseat game if nobody else joins.
- Standard property-trading rules: buy unowned tiles, collect rent from
  visitors, build houses → hotels on complete color sets, draw Fortune
  (good) or Risk (bad) cards, 3 doubles in a row sends you to jail, escape
  jail by paying $50, using a card, or rolling doubles within 3 turns.
- "Fast deal" toggle in the lobby doubles street rent for quicker games.
- Last tycoon standing (everyone else bankrupt) wins.

## Customizing

- **Board / prices / card text**: edit the `BOARD_TEMPLATE`, `FORTUNE_CARDS`,
  and `RISK_CARDS` arrays near the top of `game.js`.
- **Colors / fonts / theme**: edit the CSS variables at the top of
  `styles.css` (`:root { ... }`).
- **Starting cash, house costs, rent formula**: see `mkProperty()` and
  `HOUSE_MULT` in `game.js`.

## Known limitations

- If a guest's connection drops mid-game, the host has no automatic
  reconnect flow yet (a refresh + rejoin will not resume the same game
  session). Fine for casual play; flagged here for future improvement.
- Only the host can configure the lobby (seat count, AI toggles, fast
  rule) — this is intentional, to keep one clear source of truth.

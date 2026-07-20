# 🎮 Word Battler RPG

A **cyberpunk, turn-based word RPG** for kids and young adults. Spell words from a
4×4 grid to attack glitchy monsters, chain **combos**, land **critical hits**,
level up, and get stronger. Built with vanilla JavaScript, HTML and CSS — no
build step required.

![Word Battler RPG](https://via.placeholder.com/600x400?text=Word+Battler+RPG)

## ✨ Features

- **Turn-Based Combat** — form words to deal damage. Longer words hit harder.
- **🔥 Combos** — consecutive valid words stack a damage bonus (up to **+125%**). Miss a word and the streak resets!
- **💥 Critical Hits** — 15% chance to land a **double-damage** crit with juicy feedback.
- **📈 Progression** — defeat a monster to **level up**: your max HP and damage grow, you heal, and a tougher foe appears.
- **👾 Enemy Variety** — 10 themed monsters (Glitch Bug, Pixel Goblin, Null Dragon, Virus Slime, …) with emojis and colours.
- **⌨️ Fully Playable with Keyboard** — Tab to a tile, arrows to move, Enter to pick, Backspace to undo, Esc to clear. Great for accessibility.
- **♿ Accessibility** — tiles are real buttons with ARIA labels, live HP/score announcements, visible focus rings, and `prefers-reduced-motion` support.
- **📱 PWA** — installable on mobile, works offline (network-first HTML so updates ship fast).
- **📚 Huge Dictionary** — ~148,000 valid English words, O(1) lookup via a `Set`.
- **📱 Responsive** — looks great on phones and desktops.

## 🕹️ How to Play

1. **Swipe** across letters, or **tap** them one-by-one.
2. **Tap the last letter again** (or the word) to **submit your attack**.
3. Longer words = **more damage**. Chain words for **combos**.
4. Beat the monster before your HP runs out. Each victory **levels you up**.
5. Stuck? Tap **↻** to reshuffle the board (it costs a turn).
6. **Keyboard:** `Tab` to focus a letter, `Arrow keys` to move, `Enter` to select, `Backspace` to undo, `Esc` to clear.

## 🚀 Local Development

A local server is needed (browsers block the dictionary file over `file://`).

```bash
# zero-dependency dev server (Node)
npm run serve
# …or: python3 -m http.server 8080
```

Then open <http://localhost:8080>.

## 🧪 Testing

The project has two test suites — **89 tests total**, all passing.

### Unit tests (pure game logic) — zero dependencies

Run with Node's built-in test runner (`node:test`):

```bash
npm run test:unit
```

These cover adjacency, word validation, the damage/combo/crit model, enemy & player
scaling, grid generation (including the vowel guarantee), the seeded RNG, and more.

### End-to-end tests (Playwright)

```bash
npm install
npx playwright install chromium   # one-time browser download
npm run test:e2e
```

The Playwright config auto-starts the dev server, so no manual setup is needed.
These tests drive the real UI: tile selection, combat, combos, reshuffle-costs-a-turn,
level-ups, game-over, high-score persistence, and keyboard play.

### Run everything

```bash
npm test
```

## 🏗️ Architecture

```text
words.js        ~148k-word dictionary (window.dictionary global)
gameLogic.js    PURE rules: adjacency, damage, combos, crits, scaling,
                grid generation, word validation. No DOM. Unit-tested.
game.js         UI/controller: state, DOM, input (mouse/touch/keyboard),
                animations, local save/resume, leaderboard integration.
index.html      markup + ARIA
style.css       cyberpunk theme + animations
sw.js           service worker (versioned, network-first navigations)
netlify/functions/
  leaderboard.mjs      serverless API (GET top scores / POST submit)
  _lib/leaderboardLogic.js  shared validation+merge rules (unit-tested)
tests/
  logic.test.js               node:test unit tests for game rules
  leaderboard.test.js         node:test unit tests for leaderboard rules
  leaderboard-function.test.js node:test integration tests for the function
  game.spec.js                Playwright E2E (gameplay)
  persistence_leaderboard.spec.js  Playwright E2E (save/resume + leaderboard)
  server.js                   zero-dependency static dev server
```

Separating pure logic from the DOM is what makes the rules fast to unit-test
without a browser.

## 🏆 Leaderboard backend

The shared leaderboard runs on **Netlify Functions + Netlify Blobs** (no external
database or account needed):

- `POST /api/leaderboard` `{ name, score, level }` → stores the score, returns the top 20.
- `GET /api/leaderboard` → returns the top 20.
- Scores live in a single Netlify **site blob**, which **persists across deploys** — redeploying the site never clears the leaderboard.
- Each submission is its own row (arcade-style — you can appear more than once), sorted by score (top 20 shown).
- Names are **uppercased** on entry (e.g. `stuart` → `STUART`).
- Names are sanitized server-side (HTML/script characters stripped, max 12 chars) and rendered as text by the UI — defense in depth against XSS.
- `netlify.toml` maps `/api/leaderboard` → the function.

To run the function locally you need the Netlify CLI (`netlify dev`); the plain
`npm run serve` static server has no function runtime, so the leaderboard shows
"unavailable" and the game stays fully playable. Local save/resume works
everywhere (it only uses `localStorage`).

## ☁️ Deployment (Netlify)

### Option 1 — Drag & Drop

1. Log in to [Netlify](https://www.netlify.com/).
2. Drag the project folder into the Sites dashboard.

### Option 2 — Git (recommended)

1. Push this repo to GitHub/GitLab/Bitbucket.
2. In Netlify: **Add new site → Import an existing project**.
3. Build settings:
   - **Build command:** *(leave empty)*
   - **Publish directory:** `.`
4. Deploy. `netlify.toml` already configures security headers (CSP, `nosniff`,
   frame-ancestors) and sensible caching for the dictionary and service worker.

## 📄 License

MIT

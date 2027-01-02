# Contretemps

Walkable painted time-loop RPG for learning French. No build step: serve the folder and open `index.html`.

- `?debug=1` shows the time-preview buttons and exposes `window.__contretemps`.
- `npm install && npm test` plays Chapter 1 in Chrome (about 2 minutes). Set `CHROME_PATH` if Chrome is not found.
- `npm run test:data` checks scenes, flags and time gates in under a second.

Time travel lives in `src/history.js`: player actions are logged, and any moment of the day is rebuilt by replaying them with the clockwork events.
When you ship a change, bump every `?v=` number in `index.html` and `src/main.js`.

## The living Thursday (`thursday.html`)

A separate page that reuses the same art, voices and dialogue box. The day is simulated in `src/village/sim.js`; everything written for it (agendas, encounters, conversations) is in `thursday.js` and `talk.js`. **Those two files are full of spoilers.**

- Villagers meet only if they are really in the same place at the same time. Consequences hang on those encounters.
- Rewinding replays the day from a log of the player's actions, so any minute is reachable.
- `npm run test:village` checks the whole day in under a second.

## Full Build, version 2 (`full.html`)

Title screen → **Full Build Version 2**. Prologue (Tuesday, in English) and Chapter 1 (Thursday, in French) in one living simulation. It has its own save and does not touch the other versions.

| File in `src/full/` | What it holds |
| --- | --- |
| `tuesday.js`, `thursday.js`, `talk.js` | schedules, overheard scenes, conversations (**spoilers**) |
| `shops.js` | the three stalls: prices, what sells out and when (**spoilers**) |
| `simple.js` | every French line again, easier, with its meaning |
| `ways.js` | natural / stiff / off ways of saying the same thing, and why |
| `notes.js` | "Tu notes quoi ?" comprehension questions |
| `level.js` | the estimate of the player's French and the three levels |
| `cinema.js` | opening, flight, landing |
| `game.js`, `dialogue.js`, `ui.js` | the game loop, the conversation window, the interface in both languages |

Tests: `npm run test:full`. When you change a file, raise its `?v=` number in `full.html`.

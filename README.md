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

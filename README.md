# Contretemps

Walkable painted time-loop RPG for learning French. No build step: serve the folder and open `index.html`.

- `?debug=1` shows the time-preview buttons and exposes `window.__contretemps`.
- `npm install && npm test` plays Chapter 1 in Chrome (about 2 minutes). Set `CHROME_PATH` if Chrome is not found.
- `npm run test:data` checks scenes, flags and time gates in under a second.

Time travel lives in `src/history.js`: player actions are logged, and any moment of the day is rebuilt by replaying them with the clockwork events.
When you ship a change, bump every `?v=` number in `index.html` and `src/main.js`.

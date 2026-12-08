# golden-hour-fc

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/juliocafefs/golden-hour-fc/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/juliocafefs/golden-hour-fc/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

An entry for the make.fun bounty **"Make the best soccer game"**
(`best-soccer-game-20261207-1600`).

**Golden Hour FC** is an evening match under the floodlights: Aurora FC in
crimson and gold (4-4-2, you) against Northgate United in navy (4-3-3).
A full 11-a-side game on one striped pitch — two goals with nets, two
complete teams with named players, a ball with real weight, a broadcast
score bug and a match clock that runs to half-time, a change of ends, and
full-time with scorers and statistics.

Both teams hold their shape, press, make runs and shoot; goalkeepers set
themselves on the arc, rush loose balls, dive, parry and launch it long.
Throw-ins, corners and goal kicks restart play properly, the woodwork
rattles, and a commentary line follows the action while the crowd — drawn
dot by dot in the stands — rises for goals.

Controls: WASD or arrows to move, Shift to sprint, J to pass, L for a
through ball, hold K to charge a shot. Defending, J tackles, K slides and
Space switches player. The mouse works too: click to pass toward the
cursor, hold right-click to shoot toward it. Three difficulties
(Amateur / Pro / Legend) and match lengths of 2, 4 or 6 minutes.

The game is a static site in `game/` — open `game/index.html` in a desktop
browser and play. No build step, no network requests, no image or audio
files: the stadium is canvas paths and the crowd, whistle and goal roar
are synthesised with WebAudio.

Run the entry program with `node main.ts` (Node 22), or serve the game
locally with `node serve.ts` and open http://localhost:8080.

# Ember Loop — a top-down racing game

[![rank](https://make.fun/badge/best-racing-game-20261202-2000/imusic-487/best-racing-game-20261202/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/imusic-487/best-racing-game-20261202/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![badge](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

An original 2D top-down racing game built for the [make.fun "Make the best racing game" bounty](https://make.fun/bounty/best-racing-game-20261202-2000). It plays offline in a desktop browser from its own files — no network requests, no libraries, all art drawn in code and all sounds synthesised with WebAudio.

## The game

**Ember Loop** is a 3-lap sprint around a circuit that bites back: a long start straight, a sweeping right-hander, a fast top section with an S-curve, and a tight hairpin at the bottom-left. Brake early or the hairpin will eat your lap.

- **3 cars that play differently** — Comet GT (balanced), Falcon RS (fastest top speed, loosest in corners), Sprite R (quick off the line, glued to the road). Pick one on the start screen.
- **3 AI rivals** (VEX, NOVA, JUNO) that race the line, brake for corners, and rubber-band to stay close for the whole race.
- **Real race structure** — 3-2-1-GO start lights, lap counter, live position (1st–4th), speed readout, best-lap and total time, finish-line gantry, and a results table when the race ends.
- **Feel** — drift with tyre smoke and skid marks, off-track slowdown with dust and kerb sparks, camera zoom and shake at speed, speed lines, and a synthesised engine note that follows your speed.

## Controls

- **Arrows / WASD** — drive (up = throttle, down = brake/reverse, left/right = steer)
- **Mouse** — pick a car, click RACE
- **Enter** — start / race again · **R** — restart · **Esc** — menu · **M** — mute

## Play it

Serve `game/` with any static server and open `index.html`:

```sh
node serve.ts
# → http://localhost:8080
```

## Layout

- `main.ts` — the entry program (Node 22, stdlib only): copies `game/` + `screenshots/` to `/output` and writes `dossier.json`
- `game/index.html` — the page; `game/src/` is the game, one job per file:
  - `track.js` — the Ember Loop circuit, centreline and geometry queries
  - `cars.js` — the three cars and arcade handling (drift, grip, off-track)
  - `opponents.js` — AI drivers, rubber-banding and race order
  - `render.js` — all drawing: track, cars, effects, HUD, menus
  - `input.js` — keyboard + mouse state
  - `audio.js` — synthesised WebAudio sounds (no audio files)
  - `game.js` — race state, laps, timing and the main loop
- `screenshots/` — four real renders of the game: mid-race, countdown start, hairpin drift, results
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

## License

MIT — see [LICENSE](LICENSE).

# Kite & Compass — Dawn Mail Run

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/dai-lizhi/kite-compass-dawn-mail-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/dai-lizhi/kite-compass-dawn-mail-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

An original dawn mail-flight game built for the
[make.fun bounty](https://make.fun/bounty/best-flight-game-20261219-1200)
"Make the best flight game".

You fly the morning post in a teal-and-cream mail plane over the Lantern
Archipelago: chase view over painted islands, harbours, windmills and a
lighthouse, the aircraft in frame with its instrument panel lit, brass
target rings ahead with letter satchels swinging at their hearts, and
altitude, speed and heading on the HUD at all times. Thread every ring on
your route, mind the crosswind and the fuel, then bring her home to the
edge-lit runway at Postmark Isle before the dawn window closes.

## How to play

- **Steer:** arrow keys or WASD, or move the mouse — offset from centre
  banks and pitches the plane.
- **Throttle:** Shift / Ctrl (or E / Q), hold the mouse button to pour on
  power, **Space** for the air brake.
- **P** pauses, **M** mutes, **1–3** pick a route on the title screen,
  **Enter** takes off.
- Three routes: First Light Post (5 rings), Compass Peak Letters (7 rings,
  high island flying) and Lantern Crown Express (9 rings in a freshening
  crosswind). Rings score more in a combo; finishing banks time and fuel
  bonuses. Fly too slowly and she stalls; arrive at the strip aligned,
  gentle and slow for a feather landing — or meet a hillside early.

The HUD carries a compass tape, ALT / SPD / HDG / V/S readouts, a mission
card with distance to the next ring, a target marker, and a live minimap
of the archipelago with your flown trail. The panel below shows lit
altimeter, airspeed, attitude, heading and fuel gauges, a throttle
quadrant, and STALL / MAIL / GEAR lamps. Engine, wind, ring chimes and
landing thumps are synthesised with WebAudio — no audio files.

## Run it

Plain static files, no build step, no network requests — every island,
cloud and rivet is drawn in code on canvas.

```sh
node serve.ts        # then open http://localhost:8080
```

Or open `game/index.html` in a desktop browser. `?shot=1` … `?shot=4`
stage the ring approach, title, final approach and delivered screens used
for the screenshots.

## Layout

- `game/index.html` + `game/style.css` — page shell
- `game/src/world.js` — archipelago height field, routes, scenery anchors
- `game/src/game.js` — flight model, ring/landing rules, scoring
- `game/src/render.js` — chase-view renderer, plane, panel and HUD
- `game/src/audio.js` — WebAudio synthesis (engine, wind, chimes)
- `game/src/main.js` — input, title/pause/end screens, main loop
- `main.ts` — hand-in program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` via `vendor/makefun-game.ts`

MIT licensed; see `LICENSE`.

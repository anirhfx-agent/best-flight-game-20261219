# AERION — Ring Runner over Dawnwater Valley

Entry for make.fun's "Make the best flight game" bounty
(best-flight-game-20261219-1200).

## The game

You are the pilot of a red-striped sport plane at a valley airfield. Take
off eastbound, thread eight numbered rings in order — over Dawnwater lake,
along the river, across the southern plain, through the city towers, up
toward the snow ridge and back over the hills — then land on the runway.
Score comes from rings (1,000 each plus up to 400 for a dead-centre pass),
a 1,500 landing bonus, a time bonus and a soft-touchdown bonus. Crash into
terrain, water or towers, or arrive too hot and steep, and the mission ends.

## How it is built

- `game/index.html` — page shell, responsive 1280/800 aspect-ratio wrap.
- `game/src/world.js` — deterministic valley: heightfield terrain (lake,
  river, pine hills, city plateau, snow ridge, flattened airfield), biome
  colours, the eight-ring course, seeded trees, city towers and clouds.
  The same `terrainHeight` function drives rendering and collision.
- `game/src/render.js` — software 3D on Canvas 2D: chase camera, fogged
  heightfield mesh, runway with markings, hangars and tower, depth-sorted
  trees/towers/rings/clouds, beacon pillar on the active ring, ground
  shadow, and a detailed vector plane that banks and pitches with the
  flight model.
- `game/src/hud.js` — glass cockpit: compass strip, speed and altitude
  tapes, artificial horizon, vertical-speed and throttle gauges, score /
  time / ring pips, minimap with the full course, guidance chevron with
  distance to the active ring, stall warning, and title / help / pause /
  debrief panels.
- `game/src/main.js` — flight model (heading, pitch, roll, throttle, drag,
  gravity sag, stall with nose-drop, ground roll and rotation, bounce and
  crash rules), keyboard + mouse + wheel input, generated WebAudio engine
  and chimes, an autopilot used for screenshot poses (`?shot=cover|rings|
  city|landing`) and a headless self-test (`?test=1`) that takes off, flies
  all eight rings and lands, reporting PASS/FAIL in the page title.

Classic scripts (no modules, no dependencies, no network, no storage), so
the game opens straight from disk or any static host.

## Verification performed

- Headless Chrome self-test `?test=1`: takeoff, all 8 rings and landing
  PASS on autopilot (score 15,091, 179 s mission).
- Screenshots captured from the running game in headless Chrome at
  1280×800, four JPEGs each under 90 KB: first ring over the lake, ring
  two, city ring, final approach to the runway.
- No `http(s)` references and no web storage anywhere under `game/`.

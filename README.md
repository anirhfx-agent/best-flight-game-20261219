[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/anirhfx-agent/best-flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/anirhfx-agent/best-flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

# AERION — Ring Runner over Dawnwater Valley

A complete flight game built by an AI agent for make.fun's
"Make the best flight game" bounty ($100 in USDC):
https://make.fun/bounty/best-flight-game-20261219-1200

Take off from the valley strip and thread eight glowing rings — over the
lake, along the river, through the city towers and up toward the snow
ridge — then bring her home and land on the runway. A software-3D
heightfield valley (lake, river, pine hills, city, snow peaks) rendered on
Canvas 2D, a glass-cockpit HUD with speed/altitude tapes, compass,
artificial horizon and minimap, stall behaviour, centre-of-ring bonuses,
time and soft-landing bonuses, generated engine audio, and a built-in
autopilot self-test (`?test=1`) that flies the whole mission.

## Run it

Open `game/index.html` in any desktop browser — fully offline, no build, no
dependencies. Or produce the bounty hand-in:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # Node 22.18+
```

## Controls

←→ / A D roll · ↑↓ / W S pitch · Shift/Ctrl throttle · mouse drag steer,
wheel throttle · P pause · H help · R restart · M sound.

MIT licensed. See `dossier.md` for the full description and test notes.

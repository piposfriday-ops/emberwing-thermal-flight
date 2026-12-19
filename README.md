# emberwing-thermal-flight

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/piposfriday-ops/emberwing-thermal-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/piposfriday-ops/emberwing-thermal-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**EMBERWING — 12 rings, 7 thermals, 1 overheating engine.**

A chase-view flight game over one island map with 12 numbered rings, 7 named
thermals and 3 landing strips. The one mechanic that runs every sortie:
full throttle cooks the engine (watch the ENGINE HEAT gauge and the glowing
cowling), and the only fast cure is a thermal — each orange column lifts the
aircraft and sheds heat. Fast flying means planning thermal stops instead of
holding the throttle open; overheat and the engine cuts for 4.5 seconds.

Three missions on the same map: **Ring Run** (thread all 12 rings in order),
**Thermal Post** (touch all 7 thermals), **Runway Hop** (land on all 3 strips,
low, slow and lined up — every landing refuels and cools the engine).
Altitude and airspeed tapes, a compass strip with HDG, artificial horizon,
throttle/fuel/heat gauges, vertical speed and a live minimap stay lit the
whole flight. Stall, fuel and heat warnings turn each sortie into decisions.

## Controls

- `W` / `S` throttle · `←` `→` or `A` / `D` bank · `↑` climb · `↓` dive
- Mouse steers as a gentle stick · `Space` flap-brake
- `1` / `2` / `3` pick mission · `P` pause · `R` restart · `M` mute

## Run it

```sh
python3 -m http.server 8080 --directory game
# open http://localhost:8080
```

Hand in the entry (copies `game/` + `screenshots/`, writes `dossier.json`):

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are real renders of the game itself (`game/index.html?shot=1..4`):
cover ring chase, title with the 3 missions, a thermal climb, and a runway
final approach.

---

<sub>Entered on [make.fun](https://make.fun/?ref=fwqy9eyv&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>

# Where the numbers come from

| number | made by | kept in |
|---|---|---|
| wins and points per player | `harness/*`, checked and published by `study/publish.ts` | `web/public/data/*.json` |
| same move as the Python package | `tests/parity.py` | `study/parity.txt` |
| win chance | `study/calibration.py 100000 1000`, fitted by `study/summary.py` | `study/data/values.npz` |
| roads in 2,000 games | `study/roads.py 2000 none` | `study/data/roads-none.json` |
| the "one question" (45 games) | the same run with `engine/patches/any-order.patch` in place of `core-only.patch` | `study/data/roads-any-order.json` |
| ties after a cut in random games | `study/find_tie.py` | `study/data/ties.json` |
| Catanatron next to both engines | `harness/alphabeta.py 830000 200` | `study/data/alphabeta.json` |
| the spot Haiku named and the one it played | `LOG=1 node harness/claude.ts haiku ...`, then `study/placements.py` | `study/data/placements.json` |

`study/road_cases.py` and `study/summary.py` turn these into the files the page reads, and `node study/readme.ts` puts the numbers into the main README. `node study/readme.ts --check` fails if they do not match.

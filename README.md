# Open Seat

One chair against three copies of [Good Settler](https://github.com/GoodStartLabs/good-settler), the open model Good Start Labs released in December 2026. It plays the settlers board game, and it peaked at 1670 in ranked play against people.

**Play it: https://open-seat.robinzhongsh2.workers.dev**

![The board in the middle of a game](docs/uat/desk-trade.png)

- **Play.** The engine and the network run in your browser. Nothing to install, and no server decides the moves.
- **Look back.** After a game you see each seat's chance of winning over time and the moves where you and Good Settler differed most.
- **Who has won.** Claude, a classic search bot and simple rules took the same chair. Every game can be watched, with Claude's reason for each move.
- **Checked games.** A game is its seed and its moves. The server plays it again and accepts it only if every move of the three opponents is exactly what Good Settler plays there.

## Results

<!-- results:start -->
| in the chair | won | 95% range | points on average |
|---|---|---|---|
| Good Settler itself | 106 of 400 | 22.4% to 31.0% | 7.5 |
| Claude Opus 5.6 | 1 of 20 | 0.9% to 23.6% | 7.0 |
| Claude Sonnet 5.6 | 1 of 20 | 0.9% to 23.6% | 6.2 |
| AlphaBeta | 4 of 200 | 0.8% to 5.0% | 4.6 |
| Simple rules | 1 of 200 | 0.1% to 2.8% | 4.1 |
| Claude Haiku 5.5 | 0 of 100 | 0.0% to 3.7% | 4.4 |
| Claude Haiku 5.5, first harness | 0 of 100 | 0.0% to 3.7% | 4.2 |
| Random moves | 0 of 200 | 0.0% to 1.9% | 2.3 |
<!-- results:end -->

An equal player wins 25%. Every one of these games was played again with `node study/publish.ts` before it was published.

## What is in here

| folder | what |
|---|---|
| `engine/` | Good Start Labs' engine as released, a patch for its road rules, and the network and the trade limits in C++ (`net.hpp`, `seat.cpp`). Builds to one 68 KB WebAssembly file and to a native library. |
| `lib/` | What the browser, the server and the command line share: the host for the engine, a readable view of the state, the check of a game. |
| `web/`, `worker/` | The page and the server (Cloudflare Worker, games in a Durable Object). |
| `harness/` | Players for the open seat. `claude.ts` is the language model, `alphabeta.py` is Catanatron's bot, `simple.ts` has the rest. |
| `study/` | The measurements behind the numbers on the page, and [where each one is kept](study/README.md). |
| `tools/dataset.py` | Recorded games to training rows. |

## The network without PyTorch

`engine/net.hpp` is the released model in 463 lines of C++: 63 features, 78 tokens, 4 transformer layers, a GRU per seat and the heads. It reads `model.safetensors` as it is.

<!-- parity:start -->
Against the Python package it chose the same move at 53,818 of 53,818 moves in 120 games (released and patched engine, with and without `rules="online"`, in `study/parity.txt`). A move takes about 6 ms on one core of an M6.
<!-- parity:end -->

It uses 4-wide floats, no fused multiply-add and its own `exp` and `erf`. So the WebAssembly build and the native build give the same bits, and `tests/speed.ts` and `tests/speed.py` print the same hash. That is why a server can check a game that was played in Safari.

## The road rules

In three places roads in the released engine differ from the game or from its own comments, and its documentation does not list them. The engine derives from fastCatan, so they may be older than this release. [The page shows them](https://open-seat.robinzhongsh2.workers.dev/#/roads) with the two engines running side by side.

1. A road can go on through an opponent's settlement if it reached that intersection first. The publisher's [FAQ](https://www.catan.com/faq/basegame) says no in question 40. A comment in `rules.inl` describes this as intended. Catanatron did the same until [#377](https://github.com/bcollazo/catanatron/pull/377) in July 2026.
2. A road that was first at both of its ends, with an opponent at each, is counted one short. A comment in `state.hpp` says it should count.
3. When a longest road is cut and several players tie, the first in seat order gets the title. In question 28 nobody does.

<!-- roads:start -->
They are rare. In 2,000 games of the released model against itself, a road through an opponent was on offer in 346 games and built in 18. A road counted short moved the title in 2. The tie never came up. In 1,499 games of random moves the tie came up 4 times. [Catanatron](https://github.com/bcollazo/catanatron), a separate engine, was compared at 11,484 positions from its bot's games. The released and the patched engine list different moves at 51 of them, and there Catanatron agrees with the patch every time.
<!-- roads:end -->

[`engine/patches/road-rules.patch`](engine/patches/road-rules.patch) applies to `good-settler` at `4242928` with `git apply`. It adds six tests, three of which fail without it. It also makes the stored hashes in `engine_golden.json` again, since they hold the old behaviour. The same change is on the `road-rules` branch of [my fork](https://github.com/RobOHt/good-settler/tree/road-rules).

## The harness

Claude gets one prompt per decision with the position in words, what happened since its last decision, its plan and the legal moves by name. It answers with a move or a whole trade offer, a reason and a new plan. Runs used the Claude Code command line at low effort.

<!-- harness:start -->
The first version numbered the moves. Haiku explained why spot 40 was best and answered 40, which was another spot in the list. That happened in 28 of 193 opening placements whose reason starts with a spot number, and in 0 of 111 once moves had names. On the same 100 boards the named version scored 4.40 points on average and the numbered one 4.21 (difference 0.19, 95% range -0.18 to 0.56). It won 0 of them with names and 0 with numbers.

A second repair came after a review. The prompt did not say that an offer had been refused, and Opus made the same offer again in the same turn in 129 of 597 cases. Now it is 11 of 529. The results in the table are from after that. Before it, Opus won 2 of 20 and Sonnet 0 of 20 on the same boards.
<!-- harness:end -->

## Run it

```bash
git clone https://github.com/RobOHt/open-seat && cd open-seat && npm install
tools/weights.sh                     # 18 MB from Hugging Face, checked against a hash
npm run dev                          # http://localhost:5251, the game without the public board
npm test
```

The WebAssembly files are in the repository. To build them and the native library:

```bash
uv venv .zig && uv pip install -p .zig/bin/python ziglang==0.15.1
engine/build.sh all
```

To compare with Good Start Labs' own package, install the patched version and give its Python to the tests:

```bash
uv venv .py -p 3.12 && uv pip install -p .py/bin/python "git+https://github.com/RobOHt/good-settler@road-rules" pytest
GOODSETTLER_MODEL=$PWD/weights .py/bin/python tests/parity.py fixed online 0 5
.py/bin/python tests/dataset.py
```

Turn games into training rows. They hold `obs`, `legal` and `action` as `train/finetune.py` has them, plus the seat and the result. That script makes its own games, so it would still need a loader and the model's memory at each step.

```bash
engine/build.sh native
.py/bin/python tools/dataset.py web/public/data/opus.json opus.npz
curl -O https://open-seat.robinzhongsh2.workers.dev/api/games.jsonl   # games people added, works the same
```

Put a model in the chair: `node harness/claude.ts haiku 1 5`, then `node study/publish.ts` checks the new games and adds them to the table.

## What this does not show

- The rated games had counter-offers, chat and a clock. This engine has none of them, so a win here says nothing about the rating.
- Claude ran at low effort with one question per decision, and between decisions it keeps only its plan. Good Settler sees the whole board and has a memory of the game. A better harness could do better.
- Good Settler was trained on the released road rules and plays here on the patched ones.
- People choose which games they add, and a script can play too, so the win rate of people is not a fair sample. The number of hints is what the page reports.
- The page needs the seed to roll the dice. Somebody who reads their browser's memory could look ahead, and the check would not notice.

## How it was tested

`npm test` plays games and tries to get false ones past the check (a changed move, another seed, a missing end, extra moves). `tests/parity.py` compares every move with the Python package. `tests/uat/play.mjs` plays whole games by clicking the live page, on a desktop and a phone size, in Chromium and WebKit, and adds them to the board. Screenshots are in `docs/uat/`.

## Credits

The engine, the board tables and the weights are by Good Start Labs, under the Apache License 2.0. The engine derives from fastCatan by s1nbo (MIT). Their licenses and notices are in `engine/vendor/good-settler/`. My code is under the MIT License. I am not affiliated with Good Start Labs or with the publishers of the board game.

Made by [Robin Zhong](https://github.com/RobOHt) with Claude Code.

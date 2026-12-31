"""Random legal games, both engines from the same state: positions where only the tie rule makes the difference."""
import os, sys, random, json
os.makedirs(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data"), exist_ok=True); sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tests"))
from native import Seat
rel, fix = Seat("released", weights=False), Seat("fixed", weights=False); found = []; games = 0; ends = 0
for seed in range(1, 1500):
    rng = random.Random(seed); rel.reset(seed); acts = []; games += 1
    while not rel.done() and len(acts) < 9000:
        l = [int(a) for a in rel.legal().nonzero()[0]]; b = [a for a in l if a < 180] or [a for a in l if a < 268 or a > 278] or l
        a = rng.choice(b); check = a < 54 and rel.get("phase")[0] == 2
        if check: fix.state[0][:] = rel.state[0]; fix.board[0][:] = rel.board[0]; fix.L.seat_refresh(0)
        rel.step(a); acts.append(a)
        if check:
            fix.step(a); E, F = rel.get("player_road_length", 4).tolist(), fix.get("player_road_length", 4).tolist()
            x, y = int(rel.get("longest_road_owner")[0]), int(fix.get("longest_road_owner")[0])
            if x != y and E == F: found.append((len(acts), seed, a, x, y, E, acts[:]))
print(games, "games,", len(found), "ties after a cut"); found.sort(key=lambda t: t[0]); print([t[:6] for t in found[:8]])
json.dump([dict(seed=t[1], action=t[2], moves=t[6][:-1], released=t[3], fixed=t[4], roads=t[5]) for t in found[:20]], open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "ties.json"), "w"))

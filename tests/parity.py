"""Our C++ network and trade limits against Good Start Labs' own Python package, move by move.
   GOODSETTLER_MODEL=weights <python with goodsettler> tests/parity.py <released|fixed> <none|online> <first seed> <games>"""
import os, sys, time
import numpy as np, torch
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from native import Seat, ROOT
from goodsettler import Agent, Game
version, rules, first, games = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
torch.set_num_threads(1)
ours = Seat(version); theirs = Agent.create(os.path.join(ROOT, "weights"), rules=rules)
moves = same = 0; worst = worst_v = worst_h = 0.0; gaps = []; identical = 0; feat = 0.0
from goodsettler import features as FT
for seed in range(first, first + games):
    g = Game(seed=seed); theirs.reset(); ours.reset(seed); ok = True
    while not g.done:
        s = g.actor; obs = g.observation(s)
        assert g.state_bytes == ours.state[0].tobytes() and s == ours.actor()
        grab = {}
        orig = theirs.choose
        theirs.choose = lambda l, m: (grab.setdefault("l", l.copy()), orig(l, m))[1]
        a = theirs.act(g); theirs.choose = orig
        b = ours.think(1 if rules == "online" else 0)
        assert np.array_equal(obs, ours.obs)
        l = grab["l"]
        worst = max(worst, float(np.abs(l - ours.logits).max())); worst_v = max(worst_v, abs(theirs.last_value[s] - ours.L.seat_value()))
        moves += 1; same += a == b
        if a != b: ok = False; gaps.append(float(l[a] - l[b]))
        g.step(a); ours.step(a)
    identical += ok
print(f"{version} {rules}: {games} games, {moves} moves, same move {same}/{moves}, largest logit gap {worst:.1e}, value gap {worst_v:.1e}, differing logit margins {gaps}")

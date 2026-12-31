"""How often the released engine and the patched one disagree in Good Settler's own games.
At every move the released state is handed to the patched engine, and the two answers are compared.
   python study/roads.py <games> <none|online>"""
import json, os, sys, time
from concurrent.futures import ProcessPoolExecutor
import numpy as np
os.makedirs(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data"), exist_ok=True); sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tests"))

def run(job):
    from native import Seat
    first, n, limits = job
    rel, fix = Seat("released"), Seat("fixed"); out = []
    for seed in range(first, first + n):
        rel.reset(seed); r = dict(seed=seed, offered=0, built=[], length=0, title=[]); k = 0
        while not rel.done():
            a = rel.think(limits); seat = rel.actor()
            fix.state[0][:] = rel.state[0]; fix.board[0][:] = rel.board[0]; fix.L.seat_refresh(0)
            extra = rel.legal()[108:180] & ~fix.legal()[108:180]
            assert not (fix.legal() & ~rel.legal()).any()
            r["offered"] += bool(extra.any())
            legal = fix.legal()[a]
            if not legal: r["built"].append([k, seat, int(a)])
            rel.step(a)
            if legal:
                fix.step(a)
                if a < 54 or 108 <= a < 180:
                    if rel.get("phase")[0] == 2 and list(rel.get("player_road_length", 4)) != list(fix.get("player_road_length", 4)): r["length"] += 1
                    x, y = int(rel.get("longest_road_owner")[0]), int(fix.get("longest_road_owner")[0])
                    if x != y: r["title"].append([k, x, y, rel.get("player_road_length", 4).tolist(), fix.get("player_road_length", 4).tolist()])
            k += 1
        vp = rel.get("player_vp", 4); r.update(moves=k, winner=int(vp.argmax()), vp=vp.tolist()); out.append(r)
    return out

if __name__ == "__main__":
    N, rules = int(sys.argv[1]), sys.argv[2]; W = 10; t = time.time(); size = 10
    with ProcessPoolExecutor(W) as ex: R = sum(ex.map(run, [(i, size, rules == "online") for i in range(0, N, size)]), [])
    json.dump(R, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", f"roads-{rules}.json"), "w"))
    c = lambda f: sum(bool(r[f]) for r in R)
    print(f"{rules}: {len(R)} games, {sum(r['moves'] for r in R)} moves, {time.time()-t:.0f}s. Offered a road through an opponent in {c('offered')} games, built one in {c('built')}, "
          f"road length off in {c('length')}, title different in {c('title')}")

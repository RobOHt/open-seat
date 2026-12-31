"""Of the games where the longest road title differs: how many also break the rule in the released engine's own comment
(state.hpp: a road that ends at an opponent's building counts if it was built before the opponent settled there)?"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, "..", "tests")); sys.path.insert(0, os.path.join(HERE, "..", "harness"))
from native import Seat
from concurrent.futures import ProcessPoolExecutor
import numpy as np, re
src = open(os.path.join(HERE, "..", "lib", "topology.ts")).read(); EDGES = json.loads(re.search(r"EDGE_NODES = (\[\[.*?\]\])", src).group(1))

def lengths(s):
    nodes, edges, mem = s.get("node", 54), s.get("edge", 72), s.get("road_node_member", 32).view(np.uint64); out = []
    for p in range(4):
        adj = {}
        for i, (a, b) in enumerate(EDGES):
            if edges[i] == p: adj.setdefault(a, []).append((i, b)); adj.setdefault(b, []).append((i, a))
        enemy = lambda n: nodes[n] & 3 and (nodes[n] >> 2) & 3 != p
        first = lambda n: bool((int(mem[p]) >> n) & 1)
        def go(n, used, l):
            best = l
            for i, m in adj[n]:
                if used >> i & 1: continue
                best = max(best, (l + (1 if first(m) else 0)) if enemy(m) else go(m, used | 1 << i, l + 1))
            return best
        out.append(max([go(n, 0, 0) for n in adj if not enemy(n) or first(n)] or [0]))
    return out

def run(r):
    s = Seat("released"); s.reset(r["seed"]); at = {t[0]: t for t in r["title"]}; hit = []; k = 0
    while not s.done():
        a = s.think(0); s.step(a)
        if k in at:
            holder, L, E = int(s.get("longest_road_owner")[0]), lengths(s), s.get("player_road_length", 4).tolist()
            if max(L) >= 5 and (holder == 255 or L[holder] < max(L)): hit.append((k, holder, E, L))
        k += 1
    return r["seed"], hit

if __name__ == "__main__":
    R = [r for r in json.load(open(os.path.join(HERE, "out", "roads-none.json"))) if r["title"]]
    with ProcessPoolExecutor(8) as ex: H = list(ex.map(run, R))
    print(len(R), "games;", sum(bool(h) for _, h in H), "also break the engine's own comment"); print([x for x in H if x[1]][:8])

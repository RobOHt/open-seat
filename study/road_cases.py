"""Picks the positions for the road rules page and writes web/public/data/roads.json."""
import glob, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, "..", "tests"))
from native import Seat
D = "0123456789abcdefghijklmnopqrstuvwxyz"; pack = lambda m: "".join(D[a // 36] + D[a % 36] for a in m)
R = json.load(open(f"{HERE}/data/roads-none.json")); O = json.load(open(f"{HERE}/data/roads-any-order.json")); T = json.load(open(f"{HERE}/data/ties.json"))
s = Seat("released")
def prefix(seed, k):
    s.reset(seed); m = []
    for _ in range(k): a = s.think(0); s.step(a); m.append(a)
    return m, s.think(0)
b = min((r for r in R if r["built"]), key=lambda r: r["built"][0][0]); m, a = prefix(b["seed"], b["built"][0][0]); assert a == b["built"][0][2]
cases = [dict(kind="through", seed=f"{b['seed']:016x}", moves=pack(m), action=a)]
t = T[0]; cases.append(dict(kind="tie", seed=f"{t['seed']:016x}", moves=pack(t["moves"]), action=t["action"]))
# titles that differ with the patch in the model's own games: none of these are ties, all are a road counted one short
short = [r for r in R if r["title"]]; assert all(t[3] != t[4] for r in short for t in r["title"])
u = next(r for r in short if r["winner"] == r["title"][-1][1] and r["moves"] - r["title"][-1][0] < 10); m, a = prefix(u["seed"], u["title"][0][0])
cases.insert(1, dict(kind="short", seed=f"{u['seed']:016x}", moves=pack(m), action=a))
skip = {r["seed"] for r in short}; assert skip <= {r["seed"] for r in O if r["title"]}
q = min((r for r in O if r["title"] and r["seed"] not in skip), key=lambda r: r["title"][0][0]); m, a = prefix(q["seed"], q["title"][0][0])
cases.append(dict(kind="order", seed=f"{q['seed']:016x}", moves=pack(m), action=a, any=q["title"][0][4], anyTitle=q["title"][0][2]))
c = lambda X, f: sum(bool(r[f]) for r in X)
assert len(R) == len(O) and [r["moves"] for r in R] == [r["moves"] for r in O]
out = dict(counts=dict(games=len(R), moves=sum(r["moves"] for r in R), offered=c(R, "offered"), built=c(R, "built"), short=len(short), order=c(O, "title") - len(short), randomGames=1499, randomTies=len(T)), cases=cases)
A = json.load(open(f"{HERE}/data/alphabeta.json"))
out["agree"] = dict(compared=sum(g["compared"] for g in A), differ=sum(sum(g["differ"].values()) for g in A), apart=sum(g["apart"] for g in A), patched=sum(g["patched"] for g in A))
json.dump(out, open(f"{HERE}/../web/public/data/roads.json", "w")); print(out["counts"], q["title"][0], b["built"], u["seed"], u["title"], u["winner"], u["vp"], u["moves"])

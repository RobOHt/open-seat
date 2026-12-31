"""Fits the win chance on half of the games, tests it on the other half, counts what the pages quote, and writes web/public/data/study.json."""
import glob, json, os, random, re
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); X = np.load(f"{HERE}/out/values-100000.npy")
seed, seat, turn, v, won = X.T; games = np.unique(seed); fit = np.isin(seed, games[: len(games) // 2]); test = ~fit
z = np.arctanh(np.clip(v, -0.99999, 0.99999)) * 2                       # log odds the model states
def curve(x, y, w, n=14):
    """A rising curve through n groups of values: weighted win rates, pooled where they would fall (isotonic), joined by straight lines."""
    o = np.argsort(x); x, y, w = x[o], y[o], w[o]; c = np.cumsum(w) / w.sum()
    # finer groups at the top, where few positions are but the answer moves fastest
    cut = np.unique(np.searchsorted(c, np.concatenate([np.linspace(0, .9, n - 4)[1:], [.95, .975, .985, .993]])))
    G = [[np.average(x[k], weights=w[k]), np.average(y[k], weights=w[k]), w[k].sum()] for k in np.split(np.arange(len(x)), cut) if len(k)]
    i = 0
    while i < len(G) - 1:
        if G[i][1] > G[i + 1][1]:
            a, b = G[i], G.pop(i + 1); t = a[2] + b[2]; G[i] = [(a[0] * a[2] + b[0] * b[2]) / t, (a[1] * a[2] + b[1] * b[2]) / t, t]; i = max(0, i - 1)
        else: i += 1
    X = [float(x[0])] + [g[0] for g in G] + [float(np.arctanh(.99999) * 2)]; Y = [0.0] + [g[1] for g in G] + [1.0]
    return np.array(X), np.array(Y)
# every game counts the same, however many decisions it has
_, inv, cnt = np.unique(seed, return_inverse=True, return_counts=True); w = 1 / cnt[inv]
KX, KY = curve(z[fit], won[fit], w[fit]); p = np.interp(z, KX, KY); raw = (v + 1) / 2
def bins(q, m):
    out = []
    for lo in np.arange(0, 1, 0.1):
        k = m & (q >= lo) & (q < lo + 0.1 + 1e-9 * (lo > 0.85))
        if len(np.unique(seed[k])) >= 40: out.append(dict(said=round(float(np.average(q[k], weights=w[k])), 4), won=round(float(np.average(won[k], weights=w[k])), 4), n=int(k.sum())))
    return out
ll = lambda q, m: float(-np.average(won[m] * np.log(np.clip(q[m], 1e-6, 1)) + (1 - won[m]) * np.log(np.clip(1 - q[m], 1e-6, 1)), weights=w[m]))
print(f"{len(KX)} knots; log loss on new games: model {ll(raw, test):.4f}, corrected {ll(p, test):.4f}, always 25% {ll(np.full_like(p, .25), test):.4f}")
for name, m in (("placement", turn < 0), ("turns 1-20", (turn >= 0) & (turn < 20)), ("20-40", (turn >= 20) & (turn < 40)), ("40+", turn >= 40)):
    k = test & m; print(f"  {name:11} corrected mean {np.average(p[k], weights=w[k]):.3f} won {np.average(won[k], weights=w[k]):.3f} raw {np.average(raw[k], weights=w[k]):.3f}")
B, Rw = bins(p, test), bins(raw, test)
for x in B: print("  said", x["said"], "won", x["won"], x["n"])
open(f"{HERE}/../lib/chance.ts", "w").write(f"""// Written by study/summary.py. Fitted on {len(games)//2} games of four Good Settlers, tested on {len(games)-len(games)//2} others.
const X = {[round(float(x), 4) for x in KX]}
const Y = {[round(float(y), 4) for y in KY]}
/** The value head as a chance of winning. */
export function chance(value: number): number {{
  const z = 2 * Math.atanh(Math.max(-0.99999, Math.min(0.99999, value)))
  if (z <= X[0]!) return Y[0]!
  const i = X.findIndex((x) => x >= z)
  if (i < 0) return Y.at(-1)!
  return Y[i - 1]! + ((Y[i]! - Y[i - 1]!) * (z - X[i - 1]!)) / (X[i]! - X[i - 1]!)
}}
""")
def runs(d): return {json.load(open(f))["seed"]: json.load(open(f)) for f in glob.glob(f"{HERE}/games/{d}/*.json")}
N, M = runs("haiku"), runs("haiku-numbers"); both = sorted(set(N) & set(M)); d = np.array([N[s]["vp"][0] - M[s]["vp"][0] for s in both])
rng = np.random.default_rng(0); boot = [d[rng.integers(0, len(d), len(d))].mean() for _ in range(10000)]
def placements(style):
    said = wrong = 0
    for f in glob.glob(f"{HERE}/out/haiku-{style}-*.log.json"):
        for q in json.load(open(f)):
            tail = q["prompt"].split("Your moves:")[-1]
            if "Place a settlement on spot" not in tail: continue
            try: r = json.loads(re.search(r"\{.*\}", q["reply"], re.S).group(0))
            except Exception: continue
            s = re.match(r"\s*spot (\d+)", r.get("why", ""), re.I)
            if not s: continue
            if style == "names": got = str(r["move"]).replace("settle-", "")
            else: g = re.search(rf"\n{r['move']}\. Place a settlement on spot (\d+)", q["prompt"]); got = g and g.group(1)
            said += 1; wrong += got != s.group(1)
    return said, wrong
ns, nw = placements("names"); ms, mw = placements("numbers")
P = [re.search(r"(\d+) games, (\d+) moves, same move (\d+)/", l) for l in open(f"{HERE}/parity.txt")]
out = dict(parity=dict(games=sum(int(x[1]) for x in P), moves=sum(int(x[2]) for x in P), same=sum(int(x[3]) for x in P)),
           calibration=dict(games=len(games) // 2, values=int(test.sum()), bins=B, raw=Rw),
           harness=dict(games=len(both), namesVp=float(np.mean([N[s]["vp"][0] for s in both])), numbersVp=float(np.mean([M[s]["vp"][0] for s in both])), gap=float(d.mean()), low=float(np.quantile(boot, .025)), high=float(np.quantile(boot, .975)), namesWins=sum(N[s]["won"] for s in both), numbersWins=sum(M[s]["won"] for s in both), namesSaid=ns, namesWrong=nw, numbersSaid=ms, numbersWrong=mw))
json.dump(out, open(f"{HERE}/../web/public/data/study.json", "w"), indent=1); print(out["parity"], out["harness"])

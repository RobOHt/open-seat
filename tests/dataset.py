"""tools/dataset.py must give exactly what Good Start Labs' own Game sees at the same moves."""
import json, os, subprocess, sys, tempfile
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, "..")
from goodsettler import Game
src = os.path.join(ROOT, "web", "public", "data", sys.argv[1] if len(sys.argv) > 1 else "random.json")
games = json.load(open(src))[:5]
with tempfile.TemporaryDirectory() as d:
    f = os.path.join(d, "g.jsonl"); open(f, "w").write("\n".join(json.dumps(g) for g in games))
    out = os.path.join(d, "g.npz"); subprocess.run([sys.executable, os.path.join(ROOT, "tools", "dataset.py"), f, out, "--seats", "all"], check=True)
    D = np.load(out); i = 0
    for g in games:
        e = Game(seed=int(g["seed"], 16))
        for k in range(0, len(g["moves"]), 2):
            a = int(g["moves"][k:k + 2], 36)
            assert D["action"][i] == a and D["seat"][i] == e.actor
            assert np.array_equal(D["obs"][i], e.observation()) and np.array_equal(D["legal"][i], e.legal_mask())
            e.step(a); i += 1
        assert e.done
    assert i == len(D["action"])
print(f"{len(games)} games, {i} rows, identical")

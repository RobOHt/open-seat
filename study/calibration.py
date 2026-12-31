"""Is the value head a win chance? Four Good Settlers play (patched rules, online limits). Every value is kept with who won.
   python study/calibration.py <first seed> <games>"""
import json, os, sys, time
from concurrent.futures import ProcessPoolExecutor
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); os.makedirs(os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"), exist_ok=True); sys.path.insert(0, os.path.join(HERE, "..", "tests"))

def run(job):
    from native import Seat
    s = Seat("fixed"); rows = []
    for seed in range(job[0], job[0] + job[1]):
        s.reset(seed); mine = []
        while not s.done():
            seat = s.actor(); t = int(s.get("turn_count", 2) @ [1, 256]); main = int(s.get("phase")[0] == 2)
            a = s.think(1); mine.append((seed, seat, t if main else -1, float(s.L.seat_value()))); s.step(a)
        w = int(s.get("player_vp", 4).argmax()); rows += [(g, p, t, v, p == w) for g, p, t, v in mine]
    return np.array(rows, dtype=np.float32)

if __name__ == "__main__":
    first, N = int(sys.argv[1]), int(sys.argv[2]); t = time.time()
    with ProcessPoolExecutor(10) as ex: X = np.concatenate(list(ex.map(run, [(first + i, 10) for i in range(0, N, 10)])))
    np.savez_compressed(os.path.join(HERE, "data", "values.npz"), seed=X[:, 0].astype(np.uint32), turn=X[:, 2].astype(np.int16), value=X[:, 3], won=X[:, 4].astype(bool)); print(X.shape, f"{time.time()-t:.0f}s")

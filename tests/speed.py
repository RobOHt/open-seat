import hashlib, sys, time, struct, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from native import Seat
v, rules, first, games = (sys.argv[1:] + ['fixed', 'online', '0', '3'][len(sys.argv) - 1:])[:4]; first, games = int(first), int(games)
s = Seat(v); h = hashlib.sha256(); n = 0; t = time.time()
for g in range(first, first + games):
    s.reset(g)
    while not s.done():
        a = s.think(rules == "online"); h.update(struct.pack("<ff", a, s.L.seat_value())); h.update(s.logits.tobytes()); s.step(a); n += 1
print(f"native {v} {rules}: {n} moves, {(time.time() - t) / n * 1e3:.2f} ms each, {h.hexdigest()[:24]}")

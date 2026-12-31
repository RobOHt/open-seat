"""Turns recorded games into training rows: the 1084-float observation, the legal moves, the move played and the result.
   python tools/dataset.py games.jsonl rows.npz [--seats chair|all] [--won]
Input: JSON lines from /api/games.jsonl, or one of the files in web/public/data. Needs engine/build.sh native."""
import argparse, json, os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tests"))
from native import Seat

ap = argparse.ArgumentParser(); ap.add_argument("games"); ap.add_argument("out")
ap.add_argument("--seats", choices=["chair", "all"], default="chair", help="only the challenger's decisions, or all four seats")
ap.add_argument("--won", action="store_true", help="only games the chair won")
args = ap.parse_args()
text = open(args.games).read()
games = json.loads(text) if text.lstrip().startswith("[") else [json.loads(x) for x in text.splitlines() if x.strip()]
s = Seat("fixed", weights=False); rows = {k: [] for k in ("obs", "legal", "action", "seat", "reward", "game")}
buf = np.zeros(1084, dtype=np.float32)
for n, g in enumerate(games):
    if args.won and not g["won"]: continue
    s.reset(int(g["seed"], 16)); moves = [int(g["moves"][i:i + 2], 36) for i in range(0, len(g["moves"]), 2)]; first = len(rows["seat"])
    for a in moves:
        seat = s.actor()
        if seat == 0 or args.seats == "all":
            s.L.seat_look(0, seat, buf.ctypes.data)
            rows["obs"].append(buf.copy()); rows["legal"].append(s.legal()); rows["action"].append(a); rows["seat"].append(seat); rows["game"].append(n)
        s.step(a)
    vp = s.get("player_vp", 4)
    rows["reward"] += [1.0 if vp[p] >= 10 else -1.0 for p in rows["seat"][first:]]
np.savez_compressed(args.out, obs=np.array(rows["obs"], np.float32).reshape(-1, 1084), legal=np.array(rows["legal"], bool).reshape(-1, 286), action=np.array(rows["action"], np.int64),
                    seat=np.array(rows["seat"], np.int64), reward=np.array(rows["reward"], np.float32), game=np.array(rows["game"], np.int64))
print(f"{len(set(rows['game']))} games, {len(rows['action'])} decisions -> {args.out}")

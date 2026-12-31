"""Opening placements where Haiku's reason starts with a spot number: the spot it named and the spot it played.
Reads the logs that harness/claude.ts writes with LOG=1 and writes study/data/placements.json."""
import glob, json, os, re
HERE = os.path.dirname(os.path.abspath(__file__)); out = []
for style in ("names", "numbers"):
    for f in sorted(glob.glob(f"{HERE}/out/haiku-{style}-*.log.json")):
        for q in json.load(open(f)):
            if "Place a settlement on spot" not in q["prompt"].split("Your moves:")[-1]: continue
            try: r = json.loads(re.search(r"\{.*\}", q["reply"], re.S).group(0))
            except Exception: continue
            s = re.match(r"\s*spot (\d+)", r.get("why", ""), re.I)
            if not s: continue
            if style == "names": got = str(r["move"]).replace("settle-", "")
            else: g = re.search(rf"\n{r['move']}\. Place a settlement on spot (\d+)", q["prompt"]); got = g.group(1) if g else None
            out.append(dict(style=style, game=int(re.search(r"-(\d+)\.log", f).group(1)), said=s.group(1), played=got, why=r["why"]))
json.dump(out, open(f"{HERE}/data/placements.json", "w"), indent=0); print(len(out))

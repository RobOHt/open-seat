"""Catanatron's AlphaBeta bot in the open seat.
Every decision copies the position into a Catanatron game, lets its search choose, and plays the answer in Good Settler's
engine. On the way the two engines' lists of legal moves are compared. The bot declines trades and never offers one.
It sees every hand, as it does in its own arena.
   python harness/alphabeta.py <first seed> <games> [depth]"""
import json, os, sys, time
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, "..", "tests"))
from catanatron.game import Game
from catanatron.models.actions import generate_playable_actions
from catanatron.models.board import STATIC_GRAPH, Board, longest_acyclic_path
from catanatron.models.enums import ActionPrompt as AP, ActionType as AT, CITY, NodeRef as N, SETTLEMENT
from catanatron.models.map import BASE_MAP_TEMPLATE, CatanMap, initialize_tiles
from catanatron.models.player import Color, SimplePlayer
from catanatron.models.tiles import LandTile, Port
from catanatron.players.minimax import AlphaBetaPlayer
from catanatron.state import State
from native import Seat

RES = ["BRICK", "WOOD", "SHEEP", "WHEAT", "ORE"]      # Good Settler's order
CAT = ["WOOD", "BRICK", "SHEEP", "WHEAT", "ORE"]      # Catanatron's
DEV = ["KNIGHT", "VICTORY_POINT", "ROAD_BUILDING", "YEAR_OF_PLENTY", "MONOPOLY"]
COLORS = (Color.RED, Color.BLUE, Color.WHITE, Color.ORANGE)
sys.path.insert(0, HERE)

# ---- the two numberings of the same board ----
HEX = [(0,1,2,8,9,10),(2,3,4,10,11,12),(4,5,6,12,13,14),(7,8,9,17,18,19),(9,10,11,19,20,21),(11,12,13,21,22,23),(13,14,15,23,24,25),(16,17,18,27,28,29),(18,19,20,29,30,31),(20,21,22,31,32,33),(22,23,24,33,34,35),(24,25,26,35,36,37),(28,29,30,38,39,40),(30,31,32,40,41,42),(32,33,34,42,43,44),(34,35,36,44,45,46),(39,40,41,47,48,49),(41,42,43,49,50,51),(43,44,45,51,52,53)]
PORTS = [(0,1),(3,4),(14,15),(26,37),(45,46),(50,51),(47,48),(28,38),(7,17)]
_tiles = initialize_tiles(BASE_MAP_TEMPLATE)
_order = sorted((c for c, t in _tiles.items() if isinstance(t, LandTile)), key=lambda c: (c[2], c[0] - c[1]))
TO_CAT = {}
for h, c in enumerate(_order):
    for n, ref in zip(HEX[h], (N.NORTHWEST, N.NORTH, N.NORTHEAST, N.SOUTHWEST, N.SOUTH, N.SOUTHEAST)):
        assert TO_CAT.setdefault(n, _tiles[c].nodes[ref]) == _tiles[c].nodes[ref]
FROM_CAT = {v: k for k, v in TO_CAT.items()}
EDGES = [(0,1),(1,2),(2,3),(3,4),(4,5),(5,6),(0,8),(2,10),(4,12),(6,14),(7,8),(8,9),(9,10),(10,11),(11,12),(12,13),(13,14),(14,15),(7,17),(9,19),(11,21),(13,23),(15,25),(16,17),(17,18),(18,19),(19,20),(20,21),(21,22),(22,23),(23,24),(24,25),(25,26),(16,27),(18,29),(20,31),(22,33),(24,35),(26,37),(27,28),(28,29),(29,30),(30,31),(31,32),(32,33),(33,34),(34,35),(35,36),(36,37),(28,38),(30,40),(32,42),(34,44),(36,46),(38,39),(39,40),(40,41),(41,42),(42,43),(43,44),(44,45),(45,46),(39,47),(41,49),(43,51),(45,53),(47,48),(48,49),(49,50),(50,51),(51,52),(52,53)]
EDGE_ID = {frozenset((TO_CAT[a], TO_CAT[b])): i for i, (a, b) in enumerate(EDGES)}
assert len(EDGE_ID) == 72 and all(STATIC_GRAPH.has_edge(*e) for e in EDGE_ID)


def make_map(b):
    tiles = initialize_tiles(BASE_MAP_TEMPLATE)
    for h, c in enumerate(_order):
        r = int(b[h]); tiles[c].resource = None if r == 5 else RES[r]; tiles[c].number = None if r == 5 else int(b[19 + h])
    m = CatanMap.from_tiles(tiles)
    ports = defaultdict(set)
    for p, ns in enumerate(PORTS): ports[None if b[38 + p] == 5 else RES[b[38 + p]]] |= {TO_CAT[n] for n in ns}
    m.port_nodes = ports
    return m


def mirror(s, cmap, players, last):
    """The position in Good Settler's engine as a Catanatron game."""
    st = State(players, cmap); st.players = list(players); st.colors = COLORS; st.color_to_index = {c: i for i, c in enumerate(COLORS)}
    B, ps = st.board, st.player_state
    nodes, edges = s.get("node", 54), s.get("edge", 72)
    st.buildings_by_color = {c: defaultdict(list) for c in COLORS}
    for n in sorted(range(54), key=lambda n: n == last):       # the settlement placed last has to be the last in the list
        if nodes[n] & 3:
            c, kind = COLORS[(nodes[n] >> 2) & 3], CITY if nodes[n] & 3 == 2 else SETTLEMENT
            B.buildings[TO_CAT[n]] = (c, kind); st.buildings_by_color[c][kind].append(TO_CAT[n])
            B.board_buildable_ids.discard(TO_CAT[n]); B.board_buildable_ids -= set(STATIC_GRAPH.neighbors(TO_CAT[n]))
    for e, o in enumerate(edges):
        if o != 255:
            a, b = TO_CAT[EDGES[e][0]], TO_CAT[EDGES[e][1]]; B.roads[(a, b)] = B.roads[(b, a)] = COLORS[o]; st.buildings_by_color[COLORS[o]]["ROAD"].append((a, b))
    for c in COLORS:
        left = {n for n, (o, _) in B.buildings.items() if o == c} | {n for e, o in B.roads.items() if o == c for n in e if not B.is_enemy_node(n, c)}
        while left:
            comp = {n for n in B.dfs_walk(next(iter(left)), c) if not B.is_enemy_node(n, c)}; left -= comp; B.connected_components[c].append(comp)
        B.road_lengths[c] = max([len(longest_acyclic_path(B, comp, c)) for comp in B.connected_components[c]] or [0])
    lo, la = int(s.get("longest_road_owner")[0]), int(s.get("largest_army_owner")[0])
    if lo != 255: B.road_color, B.road_length = COLORS[lo], int(s.get("player_road_length", 4)[lo])
    B.robber_coordinate = _order[int(s.get("robber_hex")[0])]
    hand, dev, new = s.get("player_resources", 20).reshape(4, 5), s.get("player_dev", 20).reshape(4, 5), s.get("player_dev_bought_this_turn", 20).reshape(4, 5)
    rolled, played, turn = bool(s.get("dice_roll")[0]), bool(s.get("dev_card_played")[0]), int(s.get("current_player")[0])
    for i in range(4):
        k = f"P{i}_"
        ps[k + "VICTORY_POINTS"], ps[k + "ACTUAL_VICTORY_POINTS"] = int(s.get("player_vp_without_dev", 4)[i]), int(s.get("player_vp", 4)[i])
        for key, f in (("ROADS", "road"), ("SETTLEMENTS", "settlement"), ("CITIES", "city")): ps[f"{k}{key}_AVAILABLE"] = int(s.get(f"player_{f}_count", 4)[i])
        ps[k + "HAS_ROAD"], ps[k + "HAS_ARMY"] = lo == i, la == i
        ps[k + "HAS_ROLLED"], ps[k + "HAS_PLAYED_DEVELOPMENT_CARD_IN_TURN"] = rolled and turn == i, played and turn == i
        ps[k + "LONGEST_ROAD_LENGTH"], ps[k + "PLAYED_KNIGHT"] = int(s.get("player_road_length", 4)[i]), int(s.get("player_knights_played", 4)[i])
        for r in range(5): ps[f"{k}{RES[r]}_IN_HAND"] = int(hand[i][r])
        for d in range(5):
            ps[f"{k}{DEV[d]}_IN_HAND"] = int(dev[i][d] + new[i][d])
            if d != 1: ps[f"{k}{DEV[d]}_OWNED_AT_START"] = bool(dev[i][d])
    bank = dict(zip(RES, s.get("bank", 5))); st.resource_freqdeck = [int(bank[r]) for r in CAT]
    st.development_listdeck = [DEV[d] for d, c in enumerate(s.get("dev_deck", 5)) for _ in range(c)]
    phase, flag = int(s.get("phase")[0]), int(s.get("flag")[0]); st.num_turns = int(s.get("turn_count")[0]) + 256 * int(s.get("turn_count", 2)[1])
    st.current_player_index, st.current_turn_index = s.actor(), turn
    st.is_initial_build_phase = phase < 2
    st.current_prompt = AP.PLAY_TURN
    if phase < 2: st.current_prompt = AP.BUILD_INITIAL_SETTLEMENT if s.legal()[:54].any() else AP.BUILD_INITIAL_ROAD
    elif flag == 1: st.current_prompt, st.is_discarding, st.discard_counts = AP.DISCARD, True, [int(x) for x in s.get("player_discard_remaining", 4)]
    elif flag == 2: st.current_prompt, st.is_moving_knight = AP.MOVE_ROBBER, True
    elif flag == 6: st.is_road_building, st.free_roads_available = True, int(s.get("free_roads_remaining")[0])
    g = Game(players, initialize=False); g.seed, g.id, g.vps_to_win, g.friendly_robber, g.state = 0, "x", 10, False, st
    g.playable_actions = generate_playable_actions(st)
    return g


def translate(a):
    """A Catanatron action as Good Settler action ids (the robber's move and the theft are two)."""
    t, v = a.action_type, a.value
    if t == AT.BUILD_SETTLEMENT: return [FROM_CAT[v]]
    if t == AT.BUILD_CITY: return [54 + FROM_CAT[v]]
    if t == AT.BUILD_ROAD: return [108 + EDGE_ID[frozenset(v)]]
    if t == AT.ROLL: return [180]
    if t == AT.END_TURN: return [181]
    if t == AT.DISCARD_RESOURCE: return [182 + RES.index(v)]
    if t == AT.MOVE_ROBBER: return [187 + _order.index(v[0])] + ([] if v[1] is None else [206 + COLORS.index(v[1]) - 1])
    if t == AT.MARITIME_TRADE: return [210 + 5 * RES.index(v[0]) + RES.index(v[4])]
    if t == AT.BUY_DEVELOPMENT_CARD: return [235]
    if t == AT.PLAY_KNIGHT_CARD: return [236]
    if t == AT.PLAY_ROAD_BUILDING: return [237]
    if t == AT.PLAY_MONOPOLY: return [263 + RES.index(v)]
    if t == AT.PLAY_YEAR_OF_PLENTY: return [238 + 5 * RES.index(v[0]) + RES.index(v[1])] if len(v) == 2 else []
    raise ValueError(a)


def play(job):
    seed, depth = job
    s = play.seat = getattr(play, "seat", None) or Seat("fixed")
    old = play.old = getattr(play, "old", None) or Seat("released", weights=False)
    import random; random.seed(seed)
    s.reset(seed); cmap = make_map(s.board[0]); players = [AlphaBetaPlayer(COLORS[0], depth=depth)] + [SimplePlayer(c) for c in COLORS[1:]]
    actions, last, compared, differ, t0 = [], -1, 0, Counter(), time.time(); apart = patched = 0
    def step(a): s.step(a); actions.append(int(a))
    while not s.done():
        if s.actor() != 0: step(s.think(1)); continue
        legal = s.legal()
        if s.get("flag")[0] == 7: step(280 if legal[280] else 285); continue      # no trades with players
        if s.get("flag")[0] == 3: raise RuntimeError("a theft without a victim")
        g = mirror(s, cmap, players, last)
        ours = {a for a in range(268) if legal[a] and not (238 <= a < 263 and (a - 238) // 5 > (a - 238) % 5)}
        theirs = set()
        for x in g.playable_actions:
            ids = translate(x)[:1]
            theirs |= {238 + 5 * min(divmod(i - 238, 5)) + max(divmod(i - 238, 5)) if 238 <= i < 263 else i for i in ids}
        compared += 1
        old.state[0][:] = s.state[0]; old.board[0][:] = s.board[0]; old.L.seat_refresh(0)
        if (old.legal() != legal).any(): apart += 1; patched += ours == theirs
        for a in ours ^ theirs: differ[("ours " if a in ours else "theirs ") + ("settle" if a < 54 else "city" if a < 108 else "road" if a < 180 else str(a))] += 1
        choice = players[0].decide(g, g.playable_actions)
        ids = translate(choice)
        for a in ids:
            if a == ids[-1] and len(ids) == 2 and s.get("flag")[0] != 3: break    # one victim: the engine has stolen already
            if a < 54: last = a
            step(a)
    vp = [int(x) for x in s.get("player_vp", 4)]; t = s.get("turn_count", 2)
    return dict(seed=f"{seed:016x}", actions=actions, won=vp[0] >= 10, vp=vp, turns=int(t[0]) + 256 * int(t[1]) + 1, compared=compared, apart=apart, patched=patched, differ=dict(differ), seconds=round(time.time() - t0, 1))


if __name__ == "__main__":
    first, n, depth = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 2
    with ProcessPoolExecutor(int(os.environ.get("W", 10))) as ex: G = list(ex.map(play, [(first + i, depth) for i in range(n)]))
    os.makedirs(os.path.join(HERE, "..", "study", "games", "alphabeta"), exist_ok=True)
    json.dump(G, open(os.path.join(HERE, "..", "study", "games", "alphabeta", f"batch-{first}.json"), "w"))
    d = sum((Counter(g["differ"]) for g in G), Counter())
    print(f"AlphaBeta depth {depth}: {sum(g['won'] for g in G)} of {n} won, {sum(g['vp'][0] for g in G)/n:.2f} points, {sum(g['seconds'] for g in G)/n:.0f}s a game. Legal moves compared at {sum(g['compared'] for g in G)} decisions, differences {dict(d)}. The released engine differs from the patched one at {sum(g['apart'] for g in G)}, where Catanatron agrees with the patch at {sum(g['patched'] for g in G)}")

"""ctypes handle on engine/build/libseat-*.  Used by the tests and the large runs."""
import ctypes, json, os, struct, sys
import numpy as np
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
FIELDS = ("node edge robber_hex dice_roll turn_count phase flag start_player player_resources player_dev "
          "player_dev_bought_this_turn player_vp player_ports player_knights_played player_road_length "
          "player_settlement_count player_city_count player_road_count longest_road_owner largest_army_owner "
          "dev_card_played current_player discarding_player free_roads_remaining player_handsize player_total_dev "
          "player_vp_without_dev player_discard_remaining bank dev_deck trade_give trade_want trade_response "
          "trade_proposer action_mask road_node_member").split()


class Seat:
    def __init__(self, version="fixed", weights=True):
        ext = "dylib" if sys.platform == "darwin" else "so"
        L = self.L = ctypes.CDLL(os.path.join(ROOT, "engine", "build", f"libseat-{version}.{ext}"))
        L.seat_param_name.restype = ctypes.c_char_p
        for f in ("seat_param_ptr", "seat_logits", "seat_obs"): getattr(L, f).restype = ctypes.POINTER(ctypes.c_float)
        for f in ("seat_state", "seat_board"): getattr(L, f).restype = ctypes.POINTER(ctypes.c_uint8)
        L.seat_value.restype = ctypes.c_float
        if weights:
            with open(os.path.join(ROOT, "weights", "model.safetensors"), "rb") as f:
                n, = struct.unpack("<Q", f.read(8)); head = json.loads(f.read(n)); body = f.read()
            for i in range(L.seat_params()):
                a, b = head[L.seat_param_name(i).decode()]["data_offsets"]
                assert b - a == 4 * L.seat_param_size(i)
                ctypes.memmove(L.seat_param_ptr(i), body[a:b], b - a)
            L.seat_ready()
        L.seat_look.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_void_p]
        self.o = {k: L.seat_offset(i) for i, k in enumerate(FIELDS)}
        self.logits = np.ctypeslib.as_array(L.seat_logits(), (286,))
        self.obs = np.ctypeslib.as_array(L.seat_obs(), (1084,))
        self.state = [np.ctypeslib.as_array(L.seat_state(s), (L.seat_state_size(),)) for s in range(4)]
        self.board = [np.ctypeslib.as_array(L.seat_board(s), (47,)) for s in range(4)]

    def reset(self, seed, slot=0): self.L.seat_reset(slot, seed & 0xFFFFFFFF, seed >> 32)
    def think(self, limits=0, slot=0): return self.L.seat_think(slot, limits)
    def step(self, a, slot=0): assert self.L.seat_step(slot, int(a)), f"illegal {a}"
    def done(self, slot=0): return bool(self.L.seat_done(slot))
    def actor(self, slot=0): return self.L.seat_actor(slot)
    def get(self, key, n=1, slot=0): return self.state[slot][self.o[key]:self.o[key] + n].copy()
    def legal(self, slot=0):
        m = self.state[slot][self.o["action_mask"]:self.o["action_mask"] + 40]
        return np.unpackbits(m, bitorder="little")[:286].astype(bool)
    def selfplay(self, seed, limits=0, slot=0, cap=20000):
        a, v = (ctypes.c_uint16 * cap)(), (ctypes.c_float * cap)()
        n = self.L.seat_selfplay(slot, seed & 0xFFFFFFFF, seed >> 32, limits, a, v, cap)
        return np.array(a[:n]), np.array(v[:n], dtype=np.float32)

// Good Settler as one small library: the released engine, the network, and the rated-play trade limits.
// Builds to WebAssembly (browser, Worker, Node) and to a native library (large runs, tests) from the same source.
#include <cstddef>
#include <cstdint>

#include "core/catan_core.hpp"
#include "net.hpp"

#if defined(__wasm__)
#define API(name) extern "C" __attribute__((export_name(#name), used))
#else
#define API(name) extern "C" __attribute__((visibility("default"), used))
#endif

using namespace catan;

namespace {

// rules="online" from goodsettler/rules.py: at most two offers a turn, no repeats, none near an opponent's win,
// only knights before the roll, and a fixed choice of trade partner.
struct Limits {
    struct Offer { int turn; uint8_t give[5], want[5]; };
    int turn[4], count[4], closed[4], next[4];
    Offer past[4][8];
    void reset() {
        for (int s = 0; s < 4; ++s) {
            turn[s] = closed[s] = -1; count[s] = next[s] = 0;
            for (Offer& o : past[s]) o.turn = -1000;
        }
    }
    static bool same(const Offer& o, const GameState& g) {
        for (int r = 0; r < 5; ++r) if (o.give[r] != g.trade_give[r] || o.want[r] != g.trade_want[r]) return false;
        return true;
    }
    bool refuses(const GameState& g, int seat) const {
        for (int p = 0; p < 4; ++p) if (p != seat && g.player_vp_without_dev[p] >= 8) return true;
        if (turn[seat] == g.turn_count && count[seat] >= 2) return true;
        for (const Offer& o : past[seat]) if (int(g.turn_count) - o.turn <= 4 && same(o, g)) return true;
        return false;
    }
    void opened(const GameState& g, int seat) {
        if (turn[seat] != g.turn_count) { turn[seat] = g.turn_count; count[seat] = 0; }
        ++count[seat];
        Offer& o = past[seat][next[seat]++ & 7];
        o.turn = g.turn_count;
        for (int r = 0; r < 5; ++r) { o.give[r] = g.trade_give[r]; o.want[r] = g.trade_want[r]; }
    }
};

struct Slot {
    GameState s;
    BoardLayout b;
    alignas(16) float hidden[4][256];
    Limits limits;
};

constexpr int SLOTS = 4;
alignas(64) Slot slots[SLOTS];
alignas(16) float logits[288], obs[OBS_SIZE + 4];
uint8_t legal[NUM_ACTIONS];
float value_;

inline bool bit(const uint64_t* m, int a) { return (m[a >> 6] >> (a & 63)) & 1; }
inline int actor_of(const GameState& s) { return s.flag == Flag::DISCARD_RESOURCES ? s.discarding_player : s.current_player; }

int best_legal() {
    int best = -1;
    for (int a = 0; a < int(NUM_ACTIONS); ++a) if (legal[a] && (best < 0 || logits[a] > logits[best])) best = a;
    return best;
}

}  // namespace

// ---- weights ----
API(seat_params) int seat_params() { return seat::N_PARAMS; }
API(seat_param_name) const char* seat_param_name(int i) { return seat::PARAMS[i].name; }
API(seat_param_size) int seat_param_size(int i) { return seat::PARAMS[i].size; }
API(seat_param_ptr) float* seat_param_ptr(int i) { return const_cast<float*>(seat::P(i)); }
API(seat_ready) void seat_ready() { seat::prepare(); }

// ---- game ----
API(seat_reset) void seat_reset(int slot, uint32_t lo, uint32_t hi) {
    Slot& g = slots[slot];
    reset_one(g.s, g.b, (uint64_t(hi) << 32) | lo);
    for (auto& h : g.hidden) for (float& x : h) x = 0.0f;
    g.limits.reset();
}
API(seat_copy) void seat_copy(int from, int to) { slots[to] = slots[from]; }
API(seat_state) uint8_t* seat_state(int slot) { return reinterpret_cast<uint8_t*>(&slots[slot].s); }
API(seat_board) uint8_t* seat_board(int slot) { return reinterpret_cast<uint8_t*>(&slots[slot].b); }
API(seat_state_size) int seat_state_size() { return int(sizeof(GameState)); }
API(seat_actor) int seat_actor(int slot) { return actor_of(slots[slot].s); }
API(seat_done) int seat_done(int slot) { return slots[slot].s.phase == Phase::ENDED; }
API(seat_legal) int seat_legal(int slot, int a) { return a >= 0 && a < int(NUM_ACTIONS) && bit(slots[slot].s.action_mask, a); }
API(seat_refresh) void seat_refresh(int slot) { compute_mask(slots[slot].s, slots[slot].b, slots[slot].s.action_mask); }

// Plays a legal action. Returns 0 and changes nothing if it is not legal.
API(seat_step) int seat_step(int slot, int a) {
    Slot& g = slots[slot];
    if (!seat_legal(slot, a)) return 0;
    if (a == int(action::TRADE_OPEN)) g.limits.opened(g.s, g.s.current_player);
    float reward; uint8_t done;
    step_one(g.s, g.b, uint32_t(a), reward, done);
    return 1;
}

// Runs the network for the seat to act and moves that seat's memory on. Returns the action it would take.
// limits=1 applies the rated-play trade limits. With 0 it is the raw policy.
API(seat_think) int seat_think(int slot, int limits) {
    Slot& g = slots[slot];
    if (g.s.phase == Phase::ENDED || !seat::ready) return -1;
    const int seat = actor_of(g.s);
    write_obs(g.s, g.b, uint8_t(seat), obs);
    value_ = seat::forward(obs, g.hidden[seat], logits);
    for (int a = 0; a < int(NUM_ACTIONS); ++a) legal[a] = bit(g.s.action_mask, a);
    if (!limits) return best_legal();
    const bool main = g.s.phase == Phase::MAIN && g.s.current_player == seat;
    if (main && g.s.flag == Flag::NONE) {
        if (g.s.dice_roll == 0) {
            for (int a = action::PLAY_ROAD_BUILDING; a < int(action::TRADE_ADD_GIVE_BASE); ++a) legal[a] = 0;
        } else if (g.limits.closed[seat] == g.s.turn_count) {
            for (int a = action::TRADE_ADD_GIVE_BASE; a <= int(action::TRADE_OPEN); ++a) legal[a] = 0;
            legal[action::TRADE_CANCEL] = 0;
        }
    } else if (main && g.s.flag == Flag::TRADE_PENDING && g.s.trade_proposer == seat) {
        int best = -1, best_key = 99;
        for (int p = 0; p < 4; ++p) {
            if (p == seat || !legal[action::TRADE_CONFIRM_BASE + p]) continue;
            const int key = (g.s.player_vp_without_dev[p] >= 7 ? 4 : 0) + ((p - g.s.start_player) & 3);
            if (key < best_key) { best_key = key; best = p; }
        }
        if (best >= 0) return int(action::TRADE_CONFIRM_BASE) + best;
    }
    int a = best_legal();
    if (a == int(action::TRADE_OPEN) && g.limits.refuses(g.s, seat)) {
        g.limits.closed[seat] = g.s.turn_count;
        legal[a] = 0;
        a = best_legal();
    }
    return a;
}
// The observation of one seat, without the network.
API(seat_look) void seat_look(int slot, int seat, float* out) { write_obs(slots[slot].s, slots[slot].b, uint8_t(seat), out); }
API(seat_logits) float* seat_logits() { return logits; }
API(seat_obs) float* seat_obs() { return obs; }
API(seat_value) float seat_value() { return value_; }

// Plays one whole game with the network in all four chairs. actions[] receives the moves. Returns their number.
API(seat_selfplay) int seat_selfplay(int slot, uint32_t lo, uint32_t hi, int limits, uint16_t* actions, float* values, int max) {
    seat_reset(slot, lo, hi);
    int n = 0;
    while (n < max && !seat_done(slot)) {
        const int a = seat_think(slot, limits);
        actions[n] = uint16_t(a);
        if (values) values[n] = value_;
        ++n;
        seat_step(slot, a);
    }
    return n;
}

// Byte offsets of the state fields the host reads.
API(seat_offset) int seat_offset(int i) {
    static const int o[] = {
        int(offsetof(GameState, node)), int(offsetof(GameState, edge)), int(offsetof(GameState, robber_hex)),
        int(offsetof(GameState, dice_roll)), int(offsetof(GameState, turn_count)), int(offsetof(GameState, phase)),
        int(offsetof(GameState, flag)), int(offsetof(GameState, start_player)), int(offsetof(GameState, player_resources)),
        int(offsetof(GameState, player_dev)), int(offsetof(GameState, player_dev_bought_this_turn)),
        int(offsetof(GameState, player_vp)), int(offsetof(GameState, player_ports)),
        int(offsetof(GameState, player_knights_played)), int(offsetof(GameState, player_road_length)),
        int(offsetof(GameState, player_settlement_count)), int(offsetof(GameState, player_city_count)),
        int(offsetof(GameState, player_road_count)), int(offsetof(GameState, longest_road_owner)),
        int(offsetof(GameState, largest_army_owner)), int(offsetof(GameState, dev_card_played)),
        int(offsetof(GameState, current_player)), int(offsetof(GameState, discarding_player)),
        int(offsetof(GameState, free_roads_remaining)), int(offsetof(GameState, player_handsize)),
        int(offsetof(GameState, player_total_dev)), int(offsetof(GameState, player_vp_without_dev)),
        int(offsetof(GameState, player_discard_remaining)), int(offsetof(GameState, bank)), int(offsetof(GameState, dev_deck)),
        int(offsetof(GameState, trade_give)), int(offsetof(GameState, trade_want)), int(offsetof(GameState, trade_response)),
        int(offsetof(GameState, trade_proposer)), int(offsetof(GameState, action_mask)),
        int(offsetof(GameState, road_node_member)),
    };
    return i < int(sizeof(o) / sizeof(o[0])) ? o[i] : -1;
}

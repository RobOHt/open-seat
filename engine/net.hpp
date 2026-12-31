// Good Settler's network in plain C++: 63 structural features, 78 tokens, 4 transformer layers, a GRU and the heads.
//
// A port of goodsettler/features.py and goodsettler/model.py (Good Start Labs, Apache-2.0). It reads the released
// weights as they are. All arithmetic is 4-wide float with no fused multiply-add and its own exp and erf, so the
// WebAssembly build and the native build give the same bits, and so does every browser.
#pragma once
#include <cstddef>
#include <cstdint>

#include "topology.hpp"

namespace seat {

typedef float v4 __attribute__((vector_size(16)));
typedef float v4u __attribute__((vector_size(16), aligned(4)));
typedef int32_t i4 __attribute__((vector_size(16)));

static inline v4 load(const float* p) { return *(const v4u*)p; }
static inline void store(float* p, v4 v) { *(v4u*)p = v; }
static inline v4 splat(float x) { return v4{x, x, x, x}; }
static inline float hsum(v4 v) { return (v[0] + v[1]) + (v[2] + v[3]); }
static inline v4 pick(i4 mask, v4 a, v4 b) { return (v4)(((i4)a & mask) | ((i4)b & ~mask)); }
static inline float root(float x) { return __builtin_sqrtf(x); }

// ---- exp, erf (single precision, vectorised) ------------------------------------------------------------------
static inline v4 vexp(v4 x) {
    x = pick(x > splat(88.0f), splat(88.0f), x);
    x = pick(x < splat(-87.0f), splat(-87.0f), x);
    v4 fx = x * splat(1.44269504088896341f);
    i4 n = __builtin_convertvector(fx + pick(fx < splat(0.0f), splat(-0.5f), splat(0.5f)), i4);
    v4 f = __builtin_convertvector(n, v4);
    v4 r = x - f * splat(0.693359375f) - f * splat(-2.12194440e-4f);
    v4 y = splat(1.9875691500e-4f);
    y = y * r + splat(1.3981999507e-3f);
    y = y * r + splat(8.3334519073e-3f);
    y = y * r + splat(4.1665795894e-2f);
    y = y * r + splat(1.6666665459e-1f);
    y = y * r + splat(5.0000001201e-1f);
    y = y * r * r + r + splat(1.0f);
    return y * (v4)((n + 127) << 23);
}
static inline v4 verf(v4 a) {
    const i4 signbit = {INT32_MIN, INT32_MIN, INT32_MIN, INT32_MIN};
    v4 t = (v4)((i4)a & ~signbit), s = a * a;
    v4 r = splat(-1.72853470e-5f) * t + splat(3.83197126e-4f);
    v4 u = splat(-3.88396438e-3f) * t + splat(2.42546219e-2f);
    r = r * s + u;
    r = r * t + splat(-1.06777877e-1f);
    r = r * t + splat(-6.34846687e-1f);
    r = r * t + splat(-1.28717512e-1f);
    r = r * t - t;
    v4 big = splat(1.0f) - vexp(r);
    big = (v4)((i4)big | ((i4)a & signbit));
    v4 q = splat(-5.96761703e-4f);
    q = q * s + splat(4.99119423e-3f);
    q = q * s + splat(-2.67681349e-2f);
    q = q * s + splat(1.12819925e-1f);
    q = q * s + splat(-3.76125336e-1f);
    q = q * s + splat(1.28379166e-1f);
    q = q * a + a;
    return pick(t > splat(0.927734375f), big, q);
}
static inline v4 vsigmoid(v4 x) { return splat(1.0f) / (splat(1.0f) + vexp(-x)); }
static inline v4 vtanh(v4 x) { v4 e = vexp(x + x); return (e - splat(1.0f)) / (e + splat(1.0f)); }

// ---- sizes and weights -----------------------------------------------------------------------------------------
constexpr int D = 192, LAYERS = 4, HEADS = 6, DH = 32, TOK = 78, WIDTH = 768, GRU = 256, HEAD_IN = 1024;
constexpr int OBS = 1084, FEAT = 63, INPUT = OBS + FEAT, ACTIONS = 286;
constexpr int N_NODE = 54, N_EDGE = 72, N_HEX = 19, N_PORT = 9;

struct Param { const char* name; int size; };
constexpr Param PARAMS[] = {
    {"gru.bias_hh", 768}, {"gru.bias_ih", 768}, {"gru.weight_hh", 768 * 256}, {"gru.weight_ih", 768 * 768},
    {"in_global.bias", D}, {"in_global.weight", D * 141}, {"in_hex.bias", D}, {"in_hex.weight", D * 8},
    {"in_node.bias", D}, {"in_node.weight", D * 26}, {"in_seat.bias", D}, {"in_seat.weight", D * 32},
#define SEAT_LAYER(i) \
    {"layers." #i ".ff1.bias", 768}, {"layers." #i ".ff1.weight", 768 * D}, {"layers." #i ".ff2.bias", D}, \
    {"layers." #i ".ff2.weight", D * 768}, {"layers." #i ".ln1.bias", D}, {"layers." #i ".ln1.weight", D}, \
    {"layers." #i ".ln2.bias", D}, {"layers." #i ".ln2.weight", D}, {"layers." #i ".proj.bias", D}, \
    {"layers." #i ".proj.weight", D * D}, {"layers." #i ".qkv.bias", 576}, {"layers." #i ".qkv.weight", 576 * D},
    SEAT_LAYER(0) SEAT_LAYER(1) SEAT_LAYER(2) SEAT_LAYER(3)
#undef SEAT_LAYER
    {"logit_scale", 4}, {"out_norm.bias", D}, {"out_norm.weight", D}, {"policy_head.bias", 286},
    {"policy_head.weight", 286 * 1024}, {"pos", TOK * D}, {"q_city.bias", D}, {"q_city.weight", D * 1024},
    {"q_road.bias", D}, {"q_road.weight", D * 1024}, {"q_robber.bias", D}, {"q_robber.weight", D * 1024},
    {"q_settle.bias", D}, {"q_settle.weight", D * 1024}, {"read_norm.bias", 768}, {"read_norm.weight", 768},
    {"readout.bias", 768}, {"readout.weight", 768 * 768}, {"rel_bias", 300}, {"value_head.0.bias", 256},
    {"value_head.0.weight", 256 * 1024}, {"value_head.2.bias", 1}, {"value_head.2.weight", 256},
};
constexpr int N_PARAMS = int(sizeof(PARAMS) / sizeof(PARAMS[0]));
constexpr int P_GRU = 0, P_GLOBAL = 4, P_HEX = 6, P_NODE = 8, P_SEAT = 10, P_LAYER = 12, P_SCALE = 60, P_OUTNORM = 61,
              P_POLICY = 63, P_POS = 65, P_QCITY = 66, P_QROAD = 68, P_QROBBER = 70, P_QSETTLE = 72, P_READNORM = 74,
              P_READOUT = 76, P_REL = 78, P_VALUE0 = 79, P_VALUE2 = 81;
constexpr int param_offset(int i) { int o = 0; for (int k = 0; k < i; ++k) o += (PARAMS[k].size + 3) & ~3; return o; }
constexpr int WEIGHT_FLOATS = param_offset(N_PARAMS);

alignas(16) static float raw[WEIGHT_FLOATS];       // the released tensors, in the order of the safetensors file
alignas(16) static float packed[WEIGHT_FLOATS + 8 * 1024 * 16];
static int packed_used = 0;
static bool ready = false;

static inline const float* P(int i) {
    static int offs[N_PARAMS];
    static bool init = false;
    if (!init) { int o = 0; for (int k = 0; k < N_PARAMS; ++k) { offs[k] = o; o += (PARAMS[k].size + 3) & ~3; } init = true; }
    return raw + offs[i];
}

// ---- linear layers ---------------------------------------------------------------------------------------------
// Weights are stored in panels of 8 outputs: panel[k][8]. The sum over inputs always runs in the same order.
struct Linear { const float* w; const float* b; int in, out; };

static const float* pack(const float* w, int out, int in, float* dst) {
    for (int o = 0; o < out; o += 8)
        for (int k = 0; k < in; ++k)
            for (int j = 0; j < 8; ++j) *dst++ = (o + j < out) ? w[(o + j) * in + k] : 0.0f;
    return dst;
}

template <int R>
static inline void kernel(const float* x, int xs, const float* panel, int in, float* out /* R*8 */) {
    v4 a[R], c[R];
    for (int r = 0; r < R; ++r) a[r] = c[r] = splat(0.0f);
    for (int k = 0; k < in; ++k) {
        v4 w0 = load(panel + 8 * k), w1 = load(panel + 8 * k + 4);
        for (int r = 0; r < R; ++r) {
            v4 s = splat(x[r * xs + k]);
            a[r] = a[r] + s * w0;
            c[r] = c[r] + s * w1;
        }
    }
    for (int r = 0; r < R; ++r) { store(out + 8 * r, a[r]); store(out + 8 * r + 4, c[r]); }
}

// y[n][out] = x[n][in] * W^T + b
static void apply(const float* panels, const float* bias, int in, int out, const float* x, int xs, float* y, int ys, int n) {
    alignas(16) float t[32];
    for (int o = 0; o < out; o += 8) {
        const float* panel = panels + size_t(o) * in;
        const int width = out - o < 8 ? out - o : 8;
        int i = 0;
        for (; i + 4 <= n; i += 4) {
            kernel<4>(x + size_t(i) * xs, xs, panel, in, t);
            for (int r = 0; r < 4; ++r)
                for (int j = 0; j < width; ++j) y[size_t(i + r) * ys + o + j] = t[8 * r + j] + (bias ? bias[o + j] : 0.0f);
        }
        for (; i < n; ++i) {
            kernel<1>(x + size_t(i) * xs, xs, panel, in, t);
            for (int j = 0; j < width; ++j) y[size_t(i) * ys + o + j] = t[j] + (bias ? bias[o + j] : 0.0f);
        }
    }
}
static inline void apply(const Linear& l, const float* x, int xs, float* y, int ys, int n) {
    apply(l.w, l.b, l.in, l.out, x, xs, y, ys, n);
}

static void layer_norm(const float* x, const float* w, const float* b, float* y, int n) {
    v4 m = splat(0.0f);
    for (int i = 0; i < n; i += 4) m = m + load(x + i);
    const v4 mean = splat(hsum(m) / float(n));
    v4 s = splat(0.0f);
    for (int i = 0; i < n; i += 4) { v4 d = load(x + i) - mean; s = s + d * d; }
    const v4 inv = splat(1.0f / root(hsum(s) / float(n) + 1e-5f));
    for (int i = 0; i < n; i += 4) store(y + i, (load(x + i) - mean) * inv * load(w + i) + load(b + i));
}

// ---- structural features (goodsettler/features.py, float32 path) -----------------------------------------------
static inline float rnd(float x) { return __builtin_rintf(x); }
static inline float maxf(float a, float b) { return a > b ? a : b; }
static inline float clampf(float x, float lo, float hi) { return x < lo ? lo : (x > hi ? hi : x); }

static void features(const float* o, float* f) {
    using namespace catan::topology;
    float hand[5], give[5], want[5], post[5];
    for (int r = 0; r < 5; ++r) {
        hand[r] = rnd(o[64 + r] * 19.0f); give[r] = rnd(o[1062 + r] * 19.0f); want[r] = rnd(o[1067 + r] * 19.0f);
    }
    const float pending = (o[1057] + o[1058] + o[1059] + o[1060]) > 0.5f ? 1.0f : 0.0f;
    const float sign = o[1057] > 0.5f ? -1.0f : 1.0f;
    float payable = 1.0f;
    for (int r = 0; r < 5; ++r) {
        post[r] = maxf(hand[r] + sign * give[r] - sign * want[r], 0.0f);
        if (hand[r] - maxf(sign * want[r], 0.0f) < 0.0f) payable = 0.0f;
    }
    auto city = [](const float* h) { return (maxf(2.0f - h[3], 0.0f) + maxf(3.0f - h[4], 0.0f)) / 5.0f; };
    auto settle = [](const float* h) {
        return (maxf(1.0f - h[3], 0.0f) + maxf(1.0f - h[2], 0.0f) + maxf(1.0f - h[0], 0.0f) + maxf(1.0f - h[1], 0.0f)) / 4.0f;
    };
    const float dc = city(hand), ds = settle(hand), sy = (2.0f - dc - ds) / 2.0f;
    const float pc = city(post), ps = settle(post), psy = (2.0f - pc - ps) / 2.0f;
    static const float PHI[9] = {0.0f, 0.200f, 0.400f, 0.917f, 1.591f, 2.243f, 2.783f, 3.197f, 3.513f};
    const int dev = int(clampf(rnd(o[2] * 10.0f + o[3] * 10.0f), 0.0f, 8.0f));
    const float hs = rnd(o[1] * 25.0f);
    f[0] = sy; f[1] = dc; f[2] = ds; f[3] = pending;
    f[4] = psy * pending; f[5] = pc * pending; f[6] = ps * pending; f[7] = (psy - sy) * pending; f[8] = payable * pending;
    f[9] = PHI[dev] / 3.0f; f[10] = maxf(hs - 7.0f, 0.0f) / 10.0f;
    for (int r = 0; r < 5; ++r) { f[11 + r] = give[r] / 3.0f; f[16 + r] = want[r] / 3.0f; }

    // pips
    float hex_pips[N_HEX], hrp[N_HEX][5], node_pips[N_NODE][5] = {};
    for (int h = 0; h < N_HEX; ++h) {
        const float num = rnd(o[914 + h] * 12.0f);
        float d = 7.0f - num; if (d < 0) d = -d;
        hex_pips[h] = num != 7.0f ? clampf(6.0f - d, 0.0f, 5.0f) : 0.0f;
        for (int r = 0; r < 5; ++r) hrp[h][r] = o[800 + 6 * h + r] * hex_pips[h];
        for (int k = 0; k < 6; ++k)
            for (int r = 0; r < 5; ++r) node_pips[hex_to_node[h][k]][r] += hrp[h][r];
    }
    bool occ[N_NODE], blocked[N_NODE] = {}, frontier[N_NODE] = {};
    float units[N_NODE];
    for (int n = 0; n < N_NODE; ++n) {
        float s = 0; for (int c = 0; c < 8; ++c) s += o[80 + 8 * n + c];
        occ[n] = s > 0.5f; units[n] = o[80 + 8 * n] + 2.0f * o[81 + 8 * n];
    }
    for (int e = 0; e < N_EDGE; ++e) {
        const int a = edge_to_node[e][0], b = edge_to_node[e][1];
        if (occ[a]) blocked[b] = true;
        if (occ[b]) blocked[a] = true;
        if (o[512 + 4 * e] > 0.5f) frontier[a] = frontier[b] = true;
    }
    const bool setup = (o[1006] + o[1007]) > 0.5f;
    static const float BOARD_CAP[5] = {15, 20, 20, 20, 15}, CUR_CAP[5] = {90, 120, 120, 120, 90};
    float total[5] = {}, remain[5] = {}, cur[5] = {}, ceil_[5] = {};
    for (int h = 0; h < N_HEX; ++h) for (int r = 0; r < 5; ++r) total[r] += hrp[h][r];
    bool reach_port[6] = {}, own_port[6] = {};
    for (int n = 0; n < N_NODE; ++n) {
        const bool legal = !occ[n] && !blocked[n], reach = legal && (setup || frontier[n]);
        for (int r = 0; r < 5; ++r) {
            if (legal) remain[r] = maxf(remain[r], node_pips[n][r]);
            if (reach) ceil_[r] = maxf(ceil_[r], node_pips[n][r]);
            cur[r] += node_pips[n][r] * units[n];
        }
        for (int p = 0; p < N_PORT; ++p) {
            if (port_to_node[p][0] != n && port_to_node[p][1] != n) continue;
            for (int t = 0; t < 6; ++t) if (o[933 + 6 * p + t] > 0.5f) {
                if (reach) reach_port[t] = true;
                if (units[n] > 0.5f) own_port[t] = true;
            }
        }
    }
    float best_income = 0, income = 0;
    for (int h = 0; h < N_HEX; ++h) {
        float u = 0; for (int k = 0; k < 6; ++k) u += units[hex_to_node[h][k]];
        const float v = hex_pips[h] * u; income += v; best_income = maxf(best_income, v);
    }
    for (int r = 0; r < 5; ++r) {
        const float c = ceil_[r] / 15.0f;
        f[21 + r] = total[r] / BOARD_CAP[r]; f[26 + r] = remain[r] / 15.0f; f[31 + r] = cur[r] / CUR_CAP[r]; f[36 + r] = c;
        f[41 + r] = ((reach_port[r] || o[8 + r] > 0.5f) ? 1.0f : 0.0f) * c;
    }
    // sevens
    static const float PRE[4] = {0.0f, 1.0f - 125.0f / 216.0f, 1.0f - 25.0f / 36.0f, 1.0f - 5.0f / 6.0f};
    static const float POST[4] = {1.0f - 125.0f / 216.0f, 1.0f - 25.0f / 36.0f, 1.0f - 5.0f / 6.0f, 0.0f};
    float rolled = 0; for (int i = 1019; i < 1031; ++i) rolled += o[i];
    float seven = 0;
    for (int s = 0; s < 4; ++s) seven += o[15 + 16 * s] * (rolled > 0.5f ? POST[s] : PRE[s]);
    const float above = hs > 7.0f ? 1.0f : 0.0f, at = hs == 7.0f ? 1.0f : 0.0f;
    f[46] = clampf((hs - 4.0f) / 6.0f, 0.0f, 1.0f);
    f[47] = seven * (above + 0.5f * at);
    f[48] = __builtin_floorf(hs / 2.0f) / 10.0f * above;
    f[49] = best_income / maxf(income, 1.0f);
    float over = 0; for (int s = 1; s < 4; ++s) over += rnd(o[1 + 16 * s] * 25.0f) > 7.0f ? 1.0f : 0.0f;
    f[50] = over / 3.0f;
    f[51] = own_port[5] ? 1.0f : 0.0f;
    bool any_specific = false;
    for (int r = 0; r < 5; ++r) {
        any_specific = any_specific || reach_port[r];
        f[52 + r] = own_port[r] ? 1.0f : 0.0f;
        f[57 + r] = own_port[r] ? 1.0f : (own_port[5] ? 0.5f : 0.0f);
    }
    f[62] = (own_port[5] && reach_port[5] && !any_specific) ? 1.0f : 0.0f;
}

// ---- network ---------------------------------------------------------------------------------------------------
struct Layer { Linear qkv, proj, ff1, ff2; const float *ln1w, *ln1b, *ln2w, *ln2b; };
static Linear L_node, L_hex, L_seat, L_global, L_readout, L_gih, L_ghh, L_policy, L_qs, L_qc, L_qr, L_qb, L_v0, L_v2;
static Layer layer[LAYERS];
alignas(16) static float bias_[HEADS][TOK][80];   // attention bias per head, padded to 80
static uint8_t node_edges[N_NODE][3];

static Linear make(int bias_index, int out, int in) {
    Linear l{packed + packed_used, P(bias_index), in, out};
    const float* end = pack(P(bias_index + 1), out, in, packed + packed_used);
    packed_used = int(end - packed);
    return l;
}

static void prepare() {
    using namespace catan::topology;
    packed_used = 0;
    L_node = make(P_NODE, D, 26); L_hex = make(P_HEX, D, 8); L_seat = make(P_SEAT, D, 32); L_global = make(P_GLOBAL, D, 141);
    L_readout = make(P_READOUT, WIDTH, WIDTH);
    L_gih = Linear{packed + packed_used, P(P_GRU + 1), WIDTH, 768};
    packed_used = int(pack(P(P_GRU + 3), 768, WIDTH, packed + packed_used) - packed);
    L_ghh = Linear{packed + packed_used, P(P_GRU), GRU, 768};
    packed_used = int(pack(P(P_GRU + 2), 768, GRU, packed + packed_used) - packed);
    L_policy = make(P_POLICY, ACTIONS, HEAD_IN);
    L_qs = make(P_QSETTLE, D, HEAD_IN); L_qc = make(P_QCITY, D, HEAD_IN);
    L_qr = make(P_QROAD, D, HEAD_IN); L_qb = make(P_QROBBER, D, HEAD_IN);
    L_v0 = make(P_VALUE0, 256, HEAD_IN); L_v2 = make(P_VALUE2, 1, 256);
    for (int i = 0; i < LAYERS; ++i) {
        const int p = P_LAYER + 12 * i;
        layer[i] = Layer{make(p + 10, 576, D), make(p + 8, D, D), make(p, 768, D), make(p + 2, D, 768),
                         P(p + 5), P(p + 4), P(p + 7), P(p + 6)};
    }
    int fill[N_NODE] = {};
    for (auto& n : node_edges) n[0] = n[1] = n[2] = 255;
    static bool adj[TOK][TOK];
    for (auto& r : adj) for (bool& x : r) x = false;
    for (int e = 0; e < N_EDGE; ++e) {
        const int a = edge_to_node[e][0], b = edge_to_node[e][1];
        node_edges[a][fill[a]++] = uint8_t(e); node_edges[b][fill[b]++] = uint8_t(e);
        adj[a][b] = adj[b][a] = true;
    }
    for (int h = 0; h < N_HEX; ++h) {
        for (int k = 0; k < 6; ++k) { const int n = hex_to_node[h][k]; adj[N_NODE + h][n] = adj[n][N_NODE + h] = true; }
        for (int g = 0; g < N_HEX; ++g) {
            if (g == h) continue;
            for (int k = 0; k < 6; ++k) for (int j = 0; j < 6; ++j)
                if (hex_to_node[h][k] == hex_to_node[g][j]) adj[N_NODE + h][N_NODE + g] = true;
        }
    }
    auto type = [](int t) { return t < N_NODE ? 0 : t < N_NODE + N_HEX ? 2 : t < TOK - 1 ? 3 : 4; };
    const float* rel = P(P_REL);
    for (int i = 0; i < TOK; ++i) for (int j = 0; j < TOK; ++j)
        for (int h = 0; h < HEADS; ++h) bias_[h][i][j] = rel[((type(i) * 5 + type(j)) * 2 + (adj[i][j] ? 1 : 0)) * HEADS + h];
    ready = true;
}

alignas(16) static float tok[TOK][D], nrm[TOK][D], qkv[TOK][576], att[TOK][D], tmp[TOK][D], ffh[TOK][768];

static void attention(const Layer& l) {
    for (int t = 0; t < TOK; ++t) layer_norm(tok[t], l.ln1w, l.ln1b, nrm[t], D);
    apply(l.qkv, nrm[0], D, qkv[0], 576, TOK);
    alignas(16) static float kp[80 * DH], vp[DH * 80], sc[TOK][80];
    const v4 scale = splat(1.0f / root(float(DH)));
    for (int h = 0; h < HEADS; ++h) {
        // keys as "weights": 80 outputs (tokens) by 32 inputs, in panels of 8
        float* d = kp;
        for (int o = 0; o < 80; o += 8) for (int k = 0; k < DH; ++k) for (int j = 0; j < 8; ++j)
            *d++ = o + j < TOK ? qkv[o + j][192 + h * DH + k] : 0.0f;
        apply(kp, nullptr, DH, 80, qkv[0] + h * DH, 576, sc[0], 80, TOK);
        for (int i = 0; i < TOK; ++i) {
            v4 mx = splat(-1e30f);
            for (int j = 0; j < 80; j += 4) {
                v4 x = load(sc[i] + j) * scale + load(bias_[h][i] + j);
                if (j == 76) { x[2] = -1e30f; x[3] = -1e30f; }
                store(sc[i] + j, x);
                mx = pick(x > mx, x, mx);
            }
            float m = mx[0]; for (int k = 1; k < 4; ++k) m = maxf(m, mx[k]);
            v4 sum = splat(0.0f);
            for (int j = 0; j < 80; j += 4) {
                v4 e = vexp(load(sc[i] + j) - splat(m));
                if (j == 76) { e[2] = 0.0f; e[3] = 0.0f; }
                store(sc[i] + j, e); sum = sum + e;
            }
            const v4 inv = splat(1.0f / hsum(sum));
            for (int j = 0; j < 80; j += 4) store(sc[i] + j, load(sc[i] + j) * inv);
        }
        // values as "weights": 32 outputs by 78 inputs
        d = vp;
        for (int o = 0; o < DH; o += 8) for (int k = 0; k < TOK; ++k) for (int j = 0; j < 8; ++j)
            *d++ = qkv[k][384 + h * DH + o + j];
        apply(vp, nullptr, TOK, DH, sc[0], 80, att[0] + h * DH, D, TOK);
    }
    apply(l.proj, att[0], D, tmp[0], D, TOK);
    for (int i = 0; i < TOK * D; i += 4) store(tok[0] + i, load(tok[0] + i) + load(tmp[0] + i));
    for (int t = 0; t < TOK; ++t) layer_norm(tok[t], l.ln2w, l.ln2b, nrm[t], D);
    apply(l.ff1, nrm[0], D, ffh[0], 768, TOK);
    const v4 half = splat(0.5f), r2 = splat(0.70710678118654752f), one = splat(1.0f);
    for (int i = 0; i < TOK * 768; i += 4) { v4 x = load(ffh[0] + i); store(ffh[0] + i, half * x * (one + verf(x * r2))); }
    apply(l.ff2, ffh[0], 768, tmp[0], D, TOK);
    for (int i = 0; i < TOK * D; i += 4) store(tok[0] + i, load(tok[0] + i) + load(tmp[0] + i));
}

// logits[288], returns the value; hidden[256] is updated in place
static float forward(const float* obs, float* hidden, float* logits) {
    using namespace catan::topology;
    alignas(16) static float x[INPUT + 1], in[TOK][32], glob[144];
    for (int i = 0; i < OBS; ++i) x[i] = obs[i];
    features(x, x + OBS);

    for (int n = 0; n < N_NODE; ++n) {
        for (int c = 0; c < 8; ++c) in[n][c] = x[80 + 8 * n + c];
        for (int c = 0; c < 6; ++c) in[n][8 + c] = 0.0f;
        for (int p = 0; p < N_PORT; ++p) if (port_to_node[p][0] == n || port_to_node[p][1] == n)
            for (int c = 0; c < 6; ++c) in[n][8 + c] += x[933 + 6 * p + c];
        for (int k = 0; k < 3; ++k) for (int c = 0; c < 4; ++c)
            in[n][14 + 4 * k + c] = node_edges[n][k] == 255 ? 0.0f : x[512 + 4 * node_edges[n][k] + c];
    }
    apply(L_node, in[0], 32, tok[0], D, N_NODE);
    for (int h = 0; h < N_HEX; ++h) {
        for (int c = 0; c < 6; ++c) in[h][c] = x[800 + 6 * h + c];
        in[h][6] = x[914 + h]; in[h][7] = x[987 + h];
    }
    apply(L_hex, in[0], 32, tok[N_NODE], D, N_HEX);
    for (int s = 0; s < 4; ++s) for (int c = 0; c < 16; ++c) { in[s][c] = x[16 * s + c]; in[s][16 + c] = s ? 0.0f : x[64 + c]; }
    apply(L_seat, in[0], 32, tok[N_NODE + N_HEX], D, 4);
    for (int i = 0; i < 141; ++i) glob[i] = x[1006 + i];
    apply(L_global, glob, 144, tok[TOK - 1], D, 1);
    const float* pos = P(P_POS);
    for (int i = 0; i < TOK * D; i += 4) store(tok[0] + i, load(tok[0] + i) + load(pos + i));

    for (const Layer& l : layer) attention(l);
    for (int t = 0; t < TOK; ++t) layer_norm(tok[t], P(P_OUTNORM + 1), P(P_OUTNORM), nrm[t], D);

    alignas(16) static float pooled[WIDTH], z[WIDTH], c[HEAD_IN], gi[768], gh[768];
    for (int i = 0; i < D; ++i) { pooled[i] = nrm[TOK - 1][i]; pooled[D + i] = nrm[N_NODE + N_HEX][i]; }
    for (int i = 0; i < D; i += 4) {
        v4 a = splat(0.0f), b = splat(0.0f);
        for (int n = 0; n < N_NODE; ++n) a = a + load(nrm[n] + i);
        for (int h = 0; h < N_HEX; ++h) b = b + load(nrm[N_NODE + h] + i);
        store(pooled + 2 * D + i, a / splat(float(N_NODE))); store(pooled + 3 * D + i, b / splat(float(N_HEX)));
    }
    apply(L_readout, pooled, WIDTH, z, WIDTH, 1);
    for (int i = 0; i < WIDTH; ++i) z[i] = maxf(z[i], 0.0f);
    layer_norm(z, P(P_READNORM + 1), P(P_READNORM), c, WIDTH);
    apply(L_gih, c, WIDTH, gi, 768, 1);
    apply(L_ghh, hidden, GRU, gh, 768, 1);
    for (int i = 0; i < GRU; i += 4) {
        v4 r = vsigmoid(load(gi + i) + load(gh + i)), u = vsigmoid(load(gi + GRU + i) + load(gh + GRU + i));
        v4 n = vtanh(load(gi + 2 * GRU + i) + r * load(gh + 2 * GRU + i));
        store(hidden + i, (splat(1.0f) - u) * n + u * load(hidden + i));
    }
    for (int i = 0; i < GRU; ++i) c[WIDTH + i] = hidden[i];
    apply(L_policy, c, HEAD_IN, logits, 288, 1);

    // bounded entity scores: scale * cos(token, query)
    alignas(16) static float q[D], e[D], inv[N_NODE + N_HEX];
    auto norm = [](const float* a) {
        v4 s = splat(0.0f); for (int i = 0; i < D; i += 4) { v4 t = load(a + i); s = s + t * t; }
        return maxf(root(hsum(s)), 1e-12f);
    };
    auto dot = [](const float* a, const float* b) {
        v4 s = splat(0.0f); for (int i = 0; i < D; i += 4) s = s + load(a + i) * load(b + i);
        return hsum(s);
    };
    for (int t = 0; t < N_NODE + N_HEX; ++t) inv[t] = norm(nrm[t]);
    const float* sc = P(P_SCALE);
    float qn;
    apply(L_qs, c, HEAD_IN, q, D, 1); qn = norm(q);
    for (int n = 0; n < N_NODE; ++n) logits[n] += dot(nrm[n], q) / (inv[n] * qn) * clampf(sc[0], 0.0f, 15.0f);
    apply(L_qc, c, HEAD_IN, q, D, 1); qn = norm(q);
    for (int n = 0; n < N_NODE; ++n) logits[54 + n] += dot(nrm[n], q) / (inv[n] * qn) * clampf(sc[1], 0.0f, 15.0f);
    apply(L_qr, c, HEAD_IN, q, D, 1); qn = norm(q);
    for (int k = 0; k < N_EDGE; ++k) {
        const float *a = nrm[edge_to_node[k][0]], *b = nrm[edge_to_node[k][1]];
        for (int i = 0; i < D; i += 4) store(e + i, load(a + i) + load(b + i));
        logits[108 + k] += dot(e, q) / (norm(e) * qn) * clampf(sc[2], 0.0f, 15.0f);
    }
    apply(L_qb, c, HEAD_IN, q, D, 1); qn = norm(q);
    for (int h = 0; h < N_HEX; ++h)
        logits[187 + h] += dot(nrm[N_NODE + h], q) / (inv[N_NODE + h] * qn) * clampf(sc[3], 0.0f, 15.0f);

    alignas(16) static float v[256], out[8];
    apply(L_v0, c, HEAD_IN, v, 256, 1);
    for (int i = 0; i < 256; ++i) v[i] = maxf(v[i], 0.0f);
    apply(L_v2, v, 256, out, 8, 1);
    return vtanh(splat(out[0]))[0];
}

}  // namespace seat

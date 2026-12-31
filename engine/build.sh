#!/bin/sh
# Builds engine/seat.cpp twice (released rules and with patches/road-rules.patch), native and WebAssembly.
#   engine/build.sh [native|wasm|all]
# Needs clang for native. WebAssembly uses zig: `uv venv .zig && uv pip install -p .zig/bin/python ziglang==0.15.1`.
set -eu
cd "$(dirname "$0")"
what=${1:-all}
rm -rf build/fixed && mkdir -p build/fixed ../web/public/engine
cp -R vendor/good-settler/csrc build/fixed/csrc
(cd build/fixed && patch -s -p1 --batch csrc/core/rules.inl < ../../patches/core-only.patch)
for v in released fixed; do
  inc=vendor/good-settler/csrc; [ $v = fixed ] && inc=build/fixed/csrc
  flags="-std=c++20 -O3 -ffp-contract=off -fno-exceptions -fno-rtti -fno-math-errno -I$inc -I$inc/core -Wall -Wno-unused-function -Wno-psabi"
  if [ $what != wasm ]; then
    ${CXX:-clang++} $flags -shared -fPIC -fvisibility=hidden -o build/libseat-$v.${EXT:-$( [ "$(uname)" = Darwin ] && echo dylib || echo so )} seat.cpp
  fi
  if [ $what != native ]; then
    ${ZIG:-../.zig/bin/python -m ziglang} c++ $flags -target wasm32-wasi -mexec-model=reactor -msimd128 \
      -Wl,--strip-all -Wl,-z,stack-size=262144 -o ../web/public/engine/seat-$v.wasm seat.cpp
  fi
done
ls -l build ../web/public/engine | awk '{print $5, $9}'

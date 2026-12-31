#!/bin/sh
# Every check that needs no network. PY has to be a Python with goodsettler (patched, see README), numpy and torch.
set -eu
cd "$(dirname "$0")/.."
npx tsc --noEmit && npx tsc --noEmit -p tsconfig.worker.json
npx vitest run
if [ -n "${PY:-}" ]; then "$PY" tests/parity.py fixed online 0 10; "$PY" tests/dataset.py; fi

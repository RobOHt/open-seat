#!/bin/sh
# Build, deploy, then wait until the new version is served ten times in a row.
set -e
cd "$(dirname "$0")/.."
npm run build 2>&1 | grep -E 'rror|built'
npx wrangler deploy 2>&1 | grep -E 'rror|Version'
want=$(ls dist/assets | grep 'index-.*js'); good=0; host=https://open-seat.robinzhongsh2.workers.dev
while [ $good -lt 10 ]; do
  if curl -s "$host/?$good$(date +%s)" | grep -q "$want" && curl -sfo /dev/null "$host/assets/$want"; then good=$((good + 1)); else good=0; sleep 1; fi
done; echo "live: $want"

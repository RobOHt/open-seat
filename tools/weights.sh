#!/bin/sh
# Gets the released weights and puts them where the page and the tools look for them.
set -eu
cd "$(dirname "$0")/.."
rev=377c04e0f166986bc3b829cd9e43ed7e2e983b99
sum=3750c35be178cdac7cd15d375d4a4477984f6f597a85174d85b68bffc8e85c07
mkdir -p weights web/public/engine
curl -fL -o weights/model.safetensors "https://huggingface.co/GoodStartLabs/good-settler/resolve/$rev/model.safetensors"
got=$( (shasum -a 256 weights/model.safetensors 2>/dev/null || sha256sum weights/model.safetensors) | cut -d' ' -f1)
[ "$got" = "$sum" ] || { echo "the weights have another hash: $got" >&2; exit 1; }
cp weights/model.safetensors web/public/engine/good-settler.safetensors
echo "weights are ready"

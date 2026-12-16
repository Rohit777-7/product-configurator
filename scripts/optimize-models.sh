#!/usr/bin/env bash
# Re-generates the web-optimised GLBs in public/models from the source files.
# ~10 MB → ~0.6 MB per model: textures resized to 1024px + WebP, meshopt geometry.
# UVs stay plain normalised 0..1 (KHR_mesh_quantization, no texture transform),
# which the UV layout in the product definition relies on.
set -euo pipefail
cd "$(dirname "$0")/.."
GT=node_modules/.bin/gltf-transform
TMP=$(mktemp -d)
convert() {
  local src="$1" out="$2"
  $GT resize "$src" "$TMP/a.glb" --width 1024 --height 1024
  $GT webp "$TMP/a.glb" "$TMP/b.glb" --quality 85
  $GT meshopt "$TMP/b.glb" "public/models/$out"
}
mkdir -p public/models
convert "models-source/Tent_5_5.glb" tent-5x5.glb
convert "models-source/Tent 6.5_6.5.glb" tent-6_5x6_5.glb
convert "models-source/Tent_8_8.glb" tent-8x8.glb
rm -rf "$TMP"

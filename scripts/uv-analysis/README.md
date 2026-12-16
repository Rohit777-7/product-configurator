# UV layout extraction

These scripts produced the numbers in `src/products/canopy-tent/definition.ts`.
They read the GLB directly (no dependencies).

```bash
# 1. Visualise the print material's UV islands, coloured by tent side
#    (red +X/right, green −X/left, blue +Z/front, yellow −Z/back; darker = valance),
#    and print the UV→surface tangent frame of each panel. "u->right / v->up"
#    tell which rotation makes each panel upright and that none is mirrored.
node scripts/uv-analysis/raster.cjs "models-source/Tent_8_8.glb" out.png

# 2. Measure the panel edges: occupancy runs along the centre lines and near
#    the borders of the texture give the strip / triangle extents.
node scripts/uv-analysis/runs.cjs "models-source/Tent_8_8.glb"
```

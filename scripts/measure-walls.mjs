// Measures the side-wall shapes (width / height) of each source GLB, using the
// same rules the viewer uses to build the walls (TentWalls.tsx / measureFrame):
//   legs  = bounds of the frame material, eave = bottom of the print material,
//   width = leg spacing minus a small inset, height = ground to eave (+ overlap).
// The results go into `WALLS` in src/products/canopy-tent/definition.ts.
//
//   npm run measure:walls
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const MODELS = { '5x5': 'Tent_5_5.glb', '6.5x6.5': 'Tent 6.5_6.5.glb', '8x8': 'Tent_8_8.glb' };
const FRAME = 'Metal_mat';
const PRINT = 'fabric_Mat';
// Keep in step with TentWalls.tsx.
const INSET = 0.008;
const FULL = 1.03 - 0.012;
const HALF = 0.42 - 0.012;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const box = () => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
const grow = (b, p) => {
  for (let i = 0; i < 3; i++) {
    b.min[i] = Math.min(b.min[i], p[i]);
    b.max[i] = Math.max(b.max[i], p[i]);
  }
};
const apply = (m, [x, y, z]) => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
];

for (const [id, file] of Object.entries(MODELS)) {
  const doc = await io.read(`models-source/${file}`);
  const all = box();
  const legs = box();
  const print = box();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const name = prim.getMaterial()?.getName();
      const pos = prim.getAttribute('POSITION');
      for (let i = 0; i < pos.getCount(); i++) {
        const p = apply(m, pos.getElement(i, []));
        grow(all, p);
        if (name === FRAME) grow(legs, p);
        if (name === PRINT) grow(print, p);
      }
    }
  }
  const halfX = (legs.max[0] - legs.min[0]) / 2;
  const halfZ = (legs.max[2] - legs.min[2]) / 2;
  const inset = Math.max(halfX, halfZ) * 2 * INSET;
  const width = (2 * (halfX - inset) + 2 * (halfZ - inset)) / 2; // the four sides differ by < 0.5 %
  const clearance = print.min[1] - all.min[1];
  const r = (n) => Math.round(n * 100) / 100;
  console.log(`'${id}': { full: ${r(width / (clearance * FULL))}, half: ${r(width / (clearance * HALF))} },`);
}

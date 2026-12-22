/* Chips in 3D, shared by the counter and the big board: three denominations with their worth on both faces, drawn as
   one instanced mesh each. */
import {
  CanvasTexture,
  CircleGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type Object3D,
  type Quaternion,
} from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {cssColor} from './colors.ts';

export const CHIP_RADIUS = 0.9;
export const CHIP_HEIGHT = 0.23;
export type ChipWorth = 100 | 25 | 5;
export const CHIP_WORTHS: readonly ChipWorth[] = [100, 25, 5];

/** three stacks a person can push any stake from, in steps of 5: some small ones always stay at hand */
export function rackFor(chips: number): Record<ChipWorth, number> {
  let fives = Math.max(0, Math.floor(chips / 5));
  const keep = (count: number, group: number) => (count >= group ? (count % group) + group : count);
  const loose = keep(fives, 5);
  fives -= loose;
  let quarters = fives / 5;
  const looseQuarters = keep(quarters, 4);
  quarters -= looseQuarters;
  return {100: quarters / 4, 25: looseQuarters, 5: loose};
}
/** how many of each to push for `stake`, biggest first; every chip when the stake is all of it */
export function chipsToPush(rack: Record<ChipWorth, number>, stake: number): Record<ChipWorth, number> {
  let left = stake;
  const pushed: Record<ChipWorth, number> = {100: 0, 25: 0, 5: 0};
  for (const worth of CHIP_WORTHS) {
    pushed[worth] = Math.min(rack[worth], Math.floor(left / worth));
    left -= pushed[worth] * worth;
  }
  return pushed;
}

const EDGE_MARKS = 6;
function canvasTexture(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function chipGeometry() {
  const bevel = 0.045;
  const half = CHIP_HEIGHT / 2 - 0.004;
  const profile = [
    [CHIP_RADIUS - 0.16, -half],
    [CHIP_RADIUS - bevel, -half],
    [CHIP_RADIUS, -half + bevel],
    [CHIP_RADIUS, half - bevel],
    [CHIP_RADIUS - bevel, half],
    [CHIP_RADIUS - 0.16, half],
  ].map(([x, y]) => new Vector2(x, y));
  const side = new LatheGeometry(profile, 36);
  const top = new CircleGeometry(CHIP_RADIUS - 0.02, 36).rotateX(-Math.PI / 2).translate(0, half + 0.002, 0);
  const bottom = new CircleGeometry(CHIP_RADIUS - 0.02, 36).rotateX(Math.PI / 2).translate(0, -half - 0.002, 0);
  const faces = mergeGeometries([top, bottom]);
  // two groups: the side's material, then the faces'
  const geometry = mergeGeometries([side.toNonIndexed(), faces.toNonIndexed()], true);
  for (const part of [side, top, bottom, faces]) part.dispose();
  return geometry;
}

function materialsFor(worth: ChipWorth, fontFamily: string) {
  const looks: Record<ChipWorth, [body: string, marks: string]> = {
    100: [cssColor('--color-chip-100'), cssColor('--color-accent')],
    25: [cssColor('--color-chip-25'), cssColor('--color-chip-5')],
    5: [cssColor('--color-chip-5'), cssColor('--color-chip-25')],
  };
  const [body, marks] = looks[worth];
  const side = canvasTexture(384, 16, (context) => {
    context.fillStyle = body;
    context.fillRect(0, 0, 384, 16);
    context.fillStyle = marks;
    const share = 384 / EDGE_MARKS;
    for (let mark = 0; mark < EDGE_MARKS; mark++) context.fillRect((mark + 0.32) * share, 0, share * 0.36, 16);
  });
  const face = canvasTexture(256, 256, (context) => {
    const radius = 128;
    const disc = (size: number, color: string) => {
      context.fillStyle = color;
      context.beginPath();
      context.arc(0, 0, size, 0, Math.PI * 2);
      context.fill();
    };
    context.translate(radius, radius);
    disc(radius * 1.5, body);
    context.fillStyle = marks;
    for (let mark = 0; mark < EDGE_MARKS; mark++) {
      const middle = ((mark + 0.5) / EDGE_MARKS) * Math.PI * 2 - Math.PI / 2;
      context.beginPath();
      context.moveTo(0, 0);
      context.arc(0, 0, radius, middle - 0.19, middle + 0.19);
      context.fill();
    }
    disc(radius * 0.76, body);
    context.fillStyle = marks;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = `800 ${worth === 100 ? 84 : 104}px ${fontFamily}`;
    context.fillText(String(worth), 0, 7);
  });
  return [side, face].map((map) => new MeshStandardMaterial({map, roughness: 0.5, metalness: 0}));
}

export interface ChipBody {
  worth: ChipWorth;
  position: Vector3;
  rotation: Quaternion;
}

/** adds the three meshes to `scene` (or a group in it); `draw` places them. Waits for the app's font, which is printed on them. */
export async function createChipMeshes(scene: Object3D, capacity: number) {
  const fontFamily = cssColor('--font-family-display');
  await document.fonts.load(`800 100px ${fontFamily}`, '0125').catch(() => []);
  const geometry = chipGeometry();
  const meshes = new Map(
    CHIP_WORTHS.map((worth) => {
      const mesh = new InstancedMesh(geometry, materialsFor(worth, fontFamily), capacity);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
      return [worth, mesh] as const;
    }),
  );
  const matrix = new Matrix4();
  const unscaled = new Vector3(1, 1, 1);
  return {
    draw(chips: readonly ChipBody[]) {
      for (const mesh of meshes.values()) mesh.count = 0;
      for (const {worth, position, rotation} of chips) {
        const mesh = meshes.get(worth)!;
        if (mesh.count < capacity) mesh.setMatrixAt(mesh.count++, matrix.compose(position, rotation, unscaled));
      }
      for (const mesh of meshes.values()) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      for (const mesh of meshes.values()) {
        for (const material of mesh.material) {
          material.map?.dispose();
          material.dispose();
        }
        mesh.dispose();
      }
    },
  };
}

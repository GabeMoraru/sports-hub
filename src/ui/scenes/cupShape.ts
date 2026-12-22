/* The champion's cup as geometry: a two-handled loving cup on a black lacquer plinth, one mesh, in the units of the
   trophies' outlines (200 by 220, trophyShapes.ts) about its own middle, so the crowning and the trophy case hold the same
   object. Every ring of it is turned from the profile below; the handles are swept. */
import {BufferAttribute, BufferGeometry, CatmullRomCurve3, Vector3} from 'three';

/** what a point is made of: `aFinish` in the shader (cupMetal.ts) */
const GOLD = 0;
const LACQUER = 1;
const INSIDE = 2;

interface Turned {
  /** radius, then how far down from the top of the outline */
  points: [number, number][];
  finish: number;
  /** how open to the light: at the first point and at the last */
  light: [number, number];
  /** false: the points are corners, not a curve through them */
  isCurved?: boolean;
}
/** from the inside of the bowl, over the rim, and down. A new entry is a crease in the metal. */
const PROFILE: Turned[] = [
  {
    points: [
      [0, 106],
      [26, 103],
      [42, 92],
      [48, 74],
      [50.5, 44],
      [53, 12],
    ],
    finish: INSIDE,
    light: [0.05, 0.9],
  },
  {
    points: [
      [53, 12],
      [53.6, 9.2],
      [55.6, 8],
      [57.6, 9.2],
      [58, 11.4],
      [56.8, 13.8],
      [54.6, 14.6],
    ],
    finish: GOLD,
    light: [1, 1],
  },
  {
    points: [
      [54.6, 14.6],
      [53.4, 30],
      [52.4, 52],
      [51.4, 74],
      [50.6, 85],
    ],
    finish: GOLD,
    light: [0.94, 1],
  },
  {
    points: [
      [50.6, 85],
      [52, 86],
      [52.4, 87.6],
      [51.8, 89.2],
      [50, 90],
    ],
    finish: GOLD,
    light: [1, 0.8],
  },
  {
    points: [
      [50, 90],
      [47.4, 99],
      [41, 108],
      [31, 115.4],
      [20, 120.4],
      [11, 123.6],
    ],
    finish: GOLD,
    light: [0.86, 0.42],
  },
  {
    points: [
      [11, 123.6],
      [12.4, 125],
      [12, 127],
      [8.6, 128.2],
    ],
    finish: GOLD,
    light: [0.5, 0.6],
  },
  {
    points: [
      [8.6, 128.2],
      [6.8, 131],
      [7, 134],
      [11.6, 137],
      [13.4, 140.4],
      [11.6, 144],
      [7, 147],
      [6.2, 151],
      [7.4, 156],
      [11, 160.6],
    ],
    finish: GOLD,
    light: [0.55, 0.8],
  },
  {
    points: [
      [11, 160.6],
      [16, 163.6],
      [25, 166.4],
      [34, 168.6],
      [37.4, 170],
    ],
    finish: GOLD,
    light: [0.72, 1],
  },
  {
    points: [
      [37.4, 170],
      [39.4, 171],
      [39.8, 173],
      [39.4, 175],
      [37.6, 176],
    ],
    finish: GOLD,
    light: [1, 0.5],
  },
  {
    points: [
      [37.6, 176],
      [43, 176.2],
      [44.4, 177.2],
      [44.6, 178.8],
    ],
    finish: LACQUER,
    light: [0.45, 1],
  },
  {
    points: [
      [44.6, 178.8],
      [45, 203],
    ],
    finish: LACQUER,
    light: [1, 0.9],
  },
  {
    points: [
      [45, 203],
      [49.4, 204],
      [50.6, 206],
      [50.8, 211],
    ],
    finish: LACQUER,
    light: [0.8, 0.8],
  },
];

/** the plinth's two gold rings lie on it, a hair proud */
const RINGS = [
  [45.3, 181.4],
  [45.6, 200.8],
];

/** one handle: out of the bowl, over its shoulder, and back in under the band */
const HANDLE: [number, number][] = [
  [50, 36],
  [59, 30],
  [71, 22],
  [84, 24],
  [92, 38],
  [89, 57],
  [77, 73],
  [63, 84],
  [54, 90.5],
  [47, 94],
];
const handleThickness = (along: number) => 3.1 + 2.5 * Math.sin(Math.PI * Math.min(1, along * 1.04)) ** 0.8;

export const MIDDLE_Y = 110;
/** where it stands, from its middle */
export const FOOT_Y = MIDDLE_Y - 211;
export const CUP_HEIGHT = 203;
/** how finely it is turned. The ribs round the bowl's foot cost nothing: the shader draws them */
export interface CupDetail {
  around: number;
  /** steps along each stretch of the profile */
  along: number;
  handle: number;
  handleAround: number;
}
export const FULL_DETAIL: CupDetail = {around: 96, along: 7, handle: 48, handleAround: 12};
export const SHELF_DETAIL: CupDetail = {around: 64, along: 5, handle: 30, handleAround: 8};

export function createCupGeometry(detail: CupDetail): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  /** finish, and how open to the light */
  const looks: number[] = [];
  const indices: number[] = [];

  /** a grid of `rows` by `columns` + 1 points, already pushed, as triangles */
  function stitch(first: number, rows: number, columns: number) {
    for (let row = 0; row < rows - 1; row++)
      for (let column = 0; column < columns; column++) {
        const at = first + row * (columns + 1) + column;
        const below = at + columns + 1;
        indices.push(at, below, at + 1, at + 1, below, below + 1);
      }
  }

  function turn({points, finish, light, isCurved = true}: Turned) {
    const curve = new CatmullRomCurve3(
      points.map(([radius, down]) => new Vector3(radius, MIDDLE_Y - down, 0)),
      false,
      'centripetal',
    );
    const steps = isCurved ? Math.max(3, Math.round(detail.along * Math.sqrt(points.length - 1))) : 1;
    const first = positions.length / 3;
    for (let step = 0; step <= steps; step++) {
      const share = step / steps;
      const point = curve.getPoint(share);
      const tangent = curve.getTangent(share);
      const [normalOut, normalUp] = [-tangent.y, tangent.x];
      const isOpen = light[0] + (light[1] - light[0]) * share;
      for (let column = 0; column <= detail.around; column++) {
        const angle = (column / detail.around) * Math.PI * 2;
        const [x, z] = [Math.sin(angle), Math.cos(angle)];
        positions.push(point.x * x, point.y, point.x * z);
        normals.push(normalOut * x, normalUp, normalOut * z);
        looks.push(finish, isOpen);
      }
    }
    stitch(first, steps + 1, detail.around);
  }

  function sweepHandle(side: 1 | -1) {
    const curve = new CatmullRomCurve3(
      HANDLE.map(([x, down]) => new Vector3(x * side, MIDDLE_Y - down, 0)),
      false,
      'centripetal',
    );
    const first = positions.length / 3;
    for (let step = 0; step <= detail.handle; step++) {
      const share = step / detail.handle;
      const middle = curve.getPointAt(share);
      const tangent = curve.getTangentAt(share);
      const across = new Vector3(0, 0, 1);
      const out = new Vector3().crossVectors(tangent, across).normalize();
      const thickness = handleThickness(share);
      for (let column = 0; column <= detail.handleAround; column++) {
        const angle = (column / detail.handleAround) * Math.PI * 2;
        // flatter than round: a strap of metal, wider seen from the side
        const normal = out
          .clone()
          .multiplyScalar(Math.cos(angle))
          .addScaledVector(across, Math.sin(angle) * 0.86)
          .normalize();
        const point = middle
          .clone()
          .addScaledVector(out, Math.cos(angle) * thickness * 0.82)
          .addScaledVector(across, Math.sin(angle) * thickness);
        positions.push(point.x, point.y, point.z);
        normals.push(normal.x, normal.y, normal.z);
        // darker where it meets the bowl
        looks.push(GOLD, 0.35 + 0.65 * Math.min(1, Math.sin(Math.PI * share) * 2.4));
      }
    }
    stitch(first, detail.handle + 1, detail.handleAround);
  }

  PROFILE.forEach(turn);
  for (const [radius, down] of RINGS)
    turn({
      points: [
        [radius - 0.6, down - 1.3],
        [radius + 0.5, down - 0.7],
        [radius + 0.8, down],
        [radius + 0.5, down + 0.7],
        [radius - 0.6, down + 1.3],
      ],
      finish: GOLD,
      light: [0.9, 0.9],
    });
  sweepHandle(1);
  sweepHandle(-1);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('aLook', new BufferAttribute(new Float32Array(looks), 2));
  geometry.setIndex(indices);
  return geometry;
}

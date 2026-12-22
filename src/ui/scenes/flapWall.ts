/* A wall of split flaps, thousands of them, in one draw call: each instance is four quads (the two still halves and the
   two faces of the falling one) and the shader turns them. `post` sends a new picture out from a point, each flap
   riffling through the palette on its way; `strike` rattles the ones around a hit. A wall that `comesAndGoes` starts as
   nothing at all: its flaps fall into being as a picture reaches them, and out of it where the picture is NO_FLAP. */
import {
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector4,
} from 'three';
import {cssColor} from './colors.ts';

export const FLAP_SIZE = 0.262;
export const WALL_COLUMNS = 52;
const FLIPS = 5;
const SECONDS_PER_FLIP = 0.1;
/** how long one flap takes to get through a turn */
export const FLAP_TURN_SECONDS = FLIPS * SECONDS_PER_FLIP;
/** seconds for the wave to cross one unit of wall */
const SPREAD = 0.085;
const STRIKES = 10;
/** what a flap can show, by index */
export const WALL_COLORS = [
  '--color-flap',
  '--color-accent',
  '--color-text',
  '--color-warm',
  '--color-chip-25',
] as const;
/** in a picture: no flap here (a wall that comes and goes) */
export const NO_FLAP = WALL_COLORS.length;
/** the glint that runs over the letters once they are up: when it starts and ends */
const GLINT = {from: 2.05, to: 3.7};
export const WALL_SETTLED_SECONDS = GLINT.to;

const VERTEX = `
attribute vec3 place;
attribute vec4 turn; // from, to, delay, seed
attribute float part; // 0 upper still, 1 lower still, 2 falling front, 3 falling back, 4 the well behind them
attribute float side;
uniform float time;
uniform float glint;
uniform float glintAt;
uniform vec3 colors[${WALL_COLORS.length}];
uniform vec4 strikes[${STRIKES}];
uniform vec3 seam;
varying vec3 flapColor;
varying float flapLight;
varying vec2 flapUv;
varying float flapSide;
float noise(float n) { return fract(sin(n * 127.1) * 43758.5453); }
const float NONE = ${WALL_COLORS.length}.;
vec3 colorAt(float index) { return index > NONE - .5 ? vec3(-1.) : colors[int(index + .5)]; }
vec3 faceColor(float flip) {
  if (flip < .5) return colorAt(turn.x);
  if (flip > ${FLIPS}. - .5) return colorAt(turn.y);
  if (noise(turn.w * 91.7 + flip * 3.1) > .86) return colors[0];
  return colors[flip < 1.5 ? 3 : flip < 2.5 ? 2 : flip < 3.5 ? 4 : 1];
}
void main() {
  float progress = clamp((time - turn.z) / ${SECONDS_PER_FLIP}, 0., ${FLIPS}.);
  float flip = floor(progress);
  float fall = fract(progress);
  if (progress >= ${FLIPS}.) { flip = ${FLIPS}.; fall = 0.; }
  fall = fall * fall * (1.6 - .6 * fall);
  bool still = fall == 0.;
  float lift = 0.;
  for (int i = 0; i < ${STRIKES}; i++) {
    float away = distance(place.xy, strikes[i].xy);
    float since = time - strikes[i].z;
    if (since > 0. && since < .7)
      lift += strikes[i].w * exp(-away * away * .7) * exp(-since * 7.) * abs(sin(since * 34. + turn.w * 6.));
  }
  float shine = 0.;
  if (time > glintAt && time < glintAt + ${GLINT.to - GLINT.from} && turn.y > .5) {
    float wave = place.x + place.y * .55 - ((time - glintAt) * 17. - 9.);
    shine = glint * .62 * exp(-wave * wave * .9);
    lift += shine;
  }
  vec3 corner = position;
  flapSide = side;
  flapUv = uv;
  float light = 1.;
  if (part < .5) {
    flapColor = faceColor(still ? flip : flip + 1.);
    light = still ? 1. : mix(.62, 1., smoothstep(.1, .7, fall));
  } else if (part < 1.5) {
    flapColor = faceColor(flip);
    light = still ? 1. : 1. - .38 * smoothstep(.45, .95, fall);
  } else {
    float angle = fall * 3.14159 + min(lift, 1.1);
    bool back = part > 2.5;
    flapColor = faceColor(back && !still ? flip + 1. : flip);
    float height = corner.y;
    corner.y = height * cos(angle);
    corner.z = height * sin(angle) + .012;
    light = .5 + .5 * max(back ? -cos(angle) : cos(angle), 0.) + .45 * pow(max(0., sin(angle)), 8.);
    // each face shows only while it is toward the room
    if (still ? back : back == (fall <= .5)) corner = vec3(0., 0., -9.);
  }
  if (part > 3.5) {
    // the well is there from the first flap that shows to the last one that goes
    bool isGone = (turn.x > NONE - .5 && progress < .5) || (turn.y > NONE - .5 && progress > ${FLIPS}. - .5);
    flapColor = isGone ? vec3(-1.) : seam;
    corner = position;
  }
  if (flapColor.x < 0.) corner = vec3(0., 0., -999.);
  flapLight = light * (.94 + .1 * noise(turn.w * 13.)) + shine * .35;
  gl_Position = projectionMatrix * viewMatrix * vec4(place + corner, 1.);
}`;
const FRAGMENT = `
varying vec3 flapColor;
varying float flapLight;
varying vec2 flapUv;
varying float flapSide;
void main() {
  float fromHinge = flapSide > 0. ? flapUv.y : 1. - flapUv.y;
  float shade = flapSide > 0. ? mix(.96, 1.07, flapUv.y) : mix(.84, .95, flapUv.y);
  gl_FragColor = vec4(flapColor * shade * flapLight * mix(.5, 1., smoothstep(0., .14, fromHinge)), 1.);
  #include <colorspace_fragment>
}`;

function flapGeometry(count: number, withWells: boolean) {
  const geometry = new InstancedBufferGeometry();
  const half = (FLAP_SIZE / 2) * 0.955;
  const halfWidth = (FLAP_SIZE * 0.93) / 2;
  const positions: number[] = [];
  const uvs: number[] = [];
  const parts: number[] = [];
  const sides: number[] = [];
  const indices: number[] = [];
  const quad = (bottom: number, top: number, part: number, side: number) => {
    const first = positions.length / 3;
    positions.push(-halfWidth, bottom, 0, halfWidth, bottom, 0, halfWidth, top, 0, -halfWidth, top, 0);
    const [from, to] = part === 3 ? [1, 0] : [0, 1];
    uvs.push(0, from, 1, from, 1, to, 0, to);
    for (let corner = 0; corner < 4; corner++) {
      parts.push(part);
      sides.push(side);
    }
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  quad(0.004, half, 0, 1);
  quad(-half, -0.004, 1, -1);
  quad(0.004, half, 2, 1);
  quad(0.004, half, 3, -1);
  if (withWells) {
    const cell = FLAP_SIZE / 2 + 0.002;
    quad(-cell, cell, 4, 1);
    // wider than a flap, and just behind it
    for (let corner = positions.length - 12; corner < positions.length; corner += 3) {
      positions[corner] = Math.sign(positions[corner]) * cell;
      positions[corner + 2] = -0.02;
    }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('part', new Float32BufferAttribute(parts, 1));
  geometry.setAttribute('side', new Float32BufferAttribute(sides, 1));
  geometry.setIndex(indices);
  geometry.instanceCount = count;
  return geometry;
}

/** `rows` from the floor up; a picture is one color index per flap, the bottom row first */
export function createFlapWall(rows: number, random: () => number, {comesAndGoes = false} = {}) {
  const count = rows * WALL_COLUMNS;
  const geometry = flapGeometry(count, comesAndGoes);
  const places = new Float32Array(count * 3);
  const turns = new Float32Array(count * 4);
  for (let index = 0; index < count; index++) {
    const column = index % WALL_COLUMNS;
    const row = Math.floor(index / WALL_COLUMNS);
    places.set([(column - (WALL_COLUMNS - 1) / 2) * FLAP_SIZE, (row + 0.5) * FLAP_SIZE, 0], index * 3);
    turns[index * 4 + 3] = random();
    if (comesAndGoes) turns[index * 4] = turns[index * 4 + 1] = NO_FLAP;
  }
  geometry.setAttribute('place', new InstancedBufferAttribute(places, 3));
  const turn = new InstancedBufferAttribute(turns, 4);
  geometry.setAttribute('turn', turn);
  const uniforms = {
    time: {value: 0},
    glint: {value: 1},
    glintAt: {value: GLINT.from},
    seam: {value: new Color(cssColor('--color-seam'))},
    colors: {value: WALL_COLORS.map((token) => new Color(cssColor(token)))},
    strikes: {value: Array.from({length: STRIKES}, () => new Vector4(0, 0, -99, 0))},
  };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  let strikeCount = 0;
  return {
    mesh,
    uniforms,
    /** turns to `picture`, spreading from a point on the wall as `uniforms.time` runs on from `startsAt`.
        `isChangeOnly`: a flap that already shows its color stays still, instead of riffling back to it */
    post(
      picture: Uint8Array,
      fromX: number,
      fromY: number,
      {startsAt = 0, isChangeOnly = false, spread = SPREAD} = {},
    ) {
      for (let index = 0; index < count; index++) {
        if (isChangeOnly && turns[index * 4 + 1] === picture[index]) continue;
        const away = Math.hypot((places[index * 3] - fromX) * 0.9, places[index * 3 + 1] - fromY);
        turns[index * 4] = turns[index * 4 + 1];
        turns[index * 4 + 1] = picture[index];
        turns[index * 4 + 2] = startsAt + away * spread + random() * 0.05;
      }
      turn.needsUpdate = true;
    },
    /** shows `picture` with nothing turning */
    show(picture: Uint8Array) {
      for (let index = 0; index < count; index++) {
        turns[index * 4] = turns[index * 4 + 1] = picture[index];
        turns[index * 4 + 2] = 0;
      }
      turn.needsUpdate = true;
    },
    strike(x: number, y: number, force: number) {
      uniforms.strikes.value[strikeCount++ % STRIKES].set(x, y, uniforms.time.value, force);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

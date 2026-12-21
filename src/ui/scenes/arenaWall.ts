/* The flap wall in three.js: every flap is one instance of a pair of halves with a third falling between them, turned in
   the vertex shader, so a change costs one small upload however many flaps turn. */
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
import {BOARD_COLUMNS, BOARD_ROWS, INK} from './arenaBoard.ts';
import type {Cells} from './arenaBoard.ts';

const FLAPS = BOARD_COLUMNS * BOARD_ROWS;
/** seconds one flap takes to fall */
const FALL_SECONDS = 0.075;
/** a shake of the wall lasts this long */
const RATTLE_SECONDS = 0.7;

// part 0: the upper half behind; 1: the lower half behind; 2 and 3: the falling flap's front and back
const VERTEX = /* glsl */ `
attribute vec2 place;
attribute vec2 faces;
attribute vec3 turn; // when it starts, how many times it falls, a number of its own
attribute float part;
uniform float time, fall, clearRows;
uniform vec3 inks[6];
uniform vec4 rattle; // where, since when, how hard
varying vec3 ink;
varying float light;
varying vec2 at;
varying float isUpper;
float chance(float n){ return fract(sin(n * 127.1) * 43758.5453); }
vec3 faceAt(float step){
  if (step < .5) return inks[int(faces.x + .5)];
  if (step > turn.y - .5) return inks[int(faces.y + .5)];
  float draw = chance(turn.z * 91.7 + step * 3.1);
  return inks[draw > .62 ? 1 : draw > .4 ? 4 : draw > .2 ? int(faces.y + .5) : 0];
}
void main(){
  float falls = clamp((time - turn.x) / fall, 0., turn.y);
  float step = floor(falls), through = fract(falls);
  through = through * through * (1.6 - .6 * through);
  bool isStill = through == 0.;
  vec3 spot = position;
  at = uv;
  isUpper = part < .5 || part > 1.5 && part < 2.5 ? 1. : 0.;
  light = 1.;
  float since = time - rattle.z;
  float shake = since > 0. && since < ${RATTLE_SECONDS.toFixed(2)}
    ? rattle.w * exp(-pow(distance(place, rattle.xy) * .055, 2.)) * exp(-since * 6.) * abs(sin(since * 36. + turn.z * 6.)) : 0.;
  if (part < .5) { ink = faceAt(isStill ? step : step + 1.); light = isStill ? 1. : mix(.6, 1., smoothstep(.1, .7, through)); }
  else if (part < 1.5) { ink = faceAt(step); light = isStill ? 1. : 1. - .4 * smoothstep(.45, .95, through); }
  else {
    bool isBack = part > 2.5;
    float angle = through * 3.14159 + min(shake, 1.);
    ink = faceAt(isBack && !isStill ? step + 1. : step);
    light = .55 + .45 * abs(cos(angle)) + .5 * pow(max(0., sin(angle)), 6.);
    float y = spot.y;
    spot.y = y * cos(angle);
    spot.z = y * sin(angle) + .02;
    bool isShown = isStill ? !isBack && shake > .01 : isBack == (through > .5);
    if (!isShown) spot = vec3(0., 0., -9.);
  }
  // every flap was painted by hand, and the top of the wall is out of the light
  light *= .93 + .1 * chance(turn.z * 13.);
  light *= mix(1., .4, smoothstep(clearRows - 2., clearRows + 7., place.y));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(spot + vec3(place, 0.), 1.);
}`;
const FRAGMENT = /* glsl */ `
varying vec3 ink;
varying float light;
varying vec2 at;
varying float isUpper;
uniform float level;
void main(){
  float fromHinge = isUpper > .5 ? at.y : 1. - at.y;
  float shade = isUpper > .5 ? mix(.98, 1.08, at.y) : mix(.82, .93, at.y);
  gl_FragColor = vec4(ink * shade * light * level * mix(.55, 1., smoothstep(0., .16, fromHinge)), 1.);
  #include <colorspace_fragment>
}`;

function flapGeometry() {
  const geometry = new InstancedBufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const parts: number[] = [];
  const index: number[] = [];
  const [halfWidth, halfHeight] = [0.465, 0.475];
  for (const [part, from, to] of [
    [0, 0, halfHeight],
    [1, -halfHeight, 0],
    [2, 0, halfHeight],
    [3, 0, halfHeight],
  ]) {
    const first = positions.length / 3;
    positions.push(-halfWidth, from, 0, halfWidth, from, 0, halfWidth, to, 0, -halfWidth, to, 0);
    // the falling flap's back reads the right way up only once it is down
    uvs.push(...(part === 3 ? [0, 1, 1, 1, 1, 0, 0, 0] : [0, 0, 1, 0, 1, 1, 0, 1]));
    parts.push(part, part, part, part);
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('part', new Float32BufferAttribute(parts, 1));
  geometry.setIndex(index);
  geometry.instanceCount = FLAPS;
  return geometry;
}

export interface FlapWall {
  mesh: Mesh;
  /** turns to these faces, spreading from `from` (units across, rows up) at `secondsPerUnit` */
  turnTo(cells: Cells, how: {from: [x: number, y: number]; secondsPerUnit: number; falls: number; all?: boolean}): void;
  /** the faces at once, without turning */
  set(cells: Cells): void;
  recolor(colors: string[]): void;
  rattle(x: number, y: number, strength: number): void;
  /** `clearRows`: how high the wall is fully lit; above it stands under the screen's bar, whose text is white */
  light(level: number, clearRows: number): void;
  /** returns true while something still turns */
  advance(seconds: number): boolean;
  dispose(): void;
}

export function createFlapWall(colors: string[]): FlapWall {
  const geometry = flapGeometry();
  const place = new Float32Array(FLAPS * 2);
  const faces = new Float32Array(FLAPS * 2);
  const turn = new Float32Array(FLAPS * 3);
  for (let flap = 0; flap < FLAPS; flap++) {
    place[flap * 2] = (flap % BOARD_COLUMNS) - (BOARD_COLUMNS - 1) / 2;
    place[flap * 2 + 1] = BOARD_ROWS - 1 - Math.floor(flap / BOARD_COLUMNS) + 0.5;
    turn.set([-99, 1, Math.random()], flap * 3);
  }
  geometry.setAttribute('place', new InstancedBufferAttribute(place, 2));
  const facesAttribute = new InstancedBufferAttribute(faces, 2);
  const turnAttribute = new InstancedBufferAttribute(turn, 3);
  geometry.setAttribute('faces', facesAttribute);
  geometry.setAttribute('turn', turnAttribute);
  const uniforms = {
    time: {value: 0},
    fall: {value: FALL_SECONDS},
    clearRows: {value: BOARD_ROWS},
    level: {value: 1},
    inks: {value: colors.map((color) => new Color(color))},
    rattle: {value: new Vector4(0, 0, -99, 0)},
  };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  let endsAt = 0;
  const upload = () => {
    facesAttribute.needsUpdate = true;
    turnAttribute.needsUpdate = true;
  };
  return {
    mesh,
    turnTo(cells, {from, secondsPerUnit, falls, all = false}) {
      const now = uniforms.time.value;
      for (let flap = 0; flap < FLAPS; flap++) {
        const showing = faces[flap * 2 + 1];
        if (cells[flap] === showing && !(all && (showing !== INK.blank || Math.random() < 0.12))) continue;
        const away = Math.hypot(place[flap * 2] - from[0], place[flap * 2 + 1] - from[1]);
        const startsAt = now + away * secondsPerUnit + Math.random() * 0.06;
        faces[flap * 2] = showing;
        faces[flap * 2 + 1] = cells[flap];
        turn[flap * 3] = startsAt;
        turn[flap * 3 + 1] = falls;
        endsAt = Math.max(endsAt, startsAt + falls * FALL_SECONDS);
      }
      upload();
    },
    set(cells) {
      for (let flap = 0; flap < FLAPS; flap++) {
        faces[flap * 2] = faces[flap * 2 + 1] = cells[flap];
        turn[flap * 3] = -99;
      }
      upload();
    },
    recolor(next) {
      next.forEach((color, index) => uniforms.inks.value[index].set(color));
    },
    rattle(x, y, strength) {
      uniforms.rattle.value.set(x, y, uniforms.time.value, strength);
      endsAt = Math.max(endsAt, uniforms.time.value + RATTLE_SECONDS);
    },
    light(level, clearRows) {
      uniforms.level.value = level;
      uniforms.clearRows.value = clearRows;
    },
    advance(seconds) {
      uniforms.time.value += seconds;
      return uniforms.time.value < endsAt;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

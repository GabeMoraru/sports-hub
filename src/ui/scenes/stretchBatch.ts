/* Everything on the home stretch in two draw calls: the runners' plaques, and all the ink (names, figures, lamps, lines,
   shadows). Both are written anew each frame from plain numbers; a plaque and the ink on it share one pose, so a turn, a
   lean or a jump carries them together. */
import {
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type BufferGeometry,
  type Scene,
} from 'three';
import {cssColor} from './colors.ts';
import type {Ink, StretchAtlas} from './stretchAtlas.ts';

/** a plaque or a mark, turned about its middle: `angle` about its long axis, `skew` leans it into its run */
export interface Pose {
  x: number;
  y: number;
  z: number;
  angle: number;
  scale: number;
  skew: number;
}
export type Rgb = readonly [number, number, number];
/** in the screen's own color space, like the CSS around the canvas */
export function rgb(token: string): Rgb {
  const color = new Color(token.startsWith('#') ? token : cssColor(token)).convertLinearToSRGB();
  return [color.r, color.g, color.b];
}

const POSE = `
attribute vec3 at;
attribute vec3 turn; // angle, scale, skew
vec3 posed(vec3 local) {
  local.x += local.y * turn.z;
  float c = cos(turn.x), s = sin(turn.x);
  return at + turn.y * vec3(local.x, local.y * c - local.z * s, local.y * s + local.z * c);
}`;

/** instanced attributes that are filled from the start each frame */
function growing(geometry: InstancedBufferGeometry, capacity: number, layout: Record<string, number>) {
  const attributes = Object.entries(layout).map(([name, size]) => {
    const attribute = new InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
    return attribute;
  });
  let count = 0;
  return {
    clear: () => void (count = 0),
    add(...values: (readonly number[])[]) {
      if (count >= capacity) return;
      attributes.forEach((attribute, index) => attribute.set(values[index], count * attribute.itemSize));
      count += 1;
    },
    flush() {
      geometry.instanceCount = count;
      for (const attribute of attributes) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    },
  };
}
function instanced(base: BufferGeometry) {
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(base.getIndex());
  for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, base.getAttribute(name));
  return geometry;
}
const turnOf = ({angle, scale, skew}: Pose) => [angle, scale, skew];

export function createPlaques(scene: Scene, capacity: number) {
  const base = new BoxGeometry(1, 1, 1);
  const geometry = instanced(base);
  const data = growing(geometry, capacity, {at: 3, turn: 3, size: 3, face: 3, light: 1});
  const material = new ShaderMaterial({
    uniforms: {dim: {value: 0}, ground: {value: rgb('--color-seam')}},
    vertexShader: `
${POSE}
attribute vec3 size;
attribute vec3 face;
attribute float light;
varying vec3 vFace;
varying vec3 vNormal;
varying vec2 vSpot;
varying vec2 vHalf;
varying float vLight;
void main() {
  vFace = face;
  vLight = light;
  vHalf = size.xy * .5;
  vSpot = position.xy * size.xy;
  float c = cos(turn.x), s = sin(turn.x);
  vNormal = vec3(normal.x, normal.y * c - normal.z * s, normal.y * s + normal.z * c);
  gl_Position = projectionMatrix * viewMatrix * vec4(posed(position * size), 1.);
}`,
    fragmentShader: `
uniform float dim;
uniform vec3 ground;
varying vec3 vFace;
varying vec3 vNormal;
varying vec2 vSpot;
varying vec2 vHalf;
varying float vLight;
void main() {
  // the lights stand high behind the far rail
  float lit = .62 + .5 * max(0., dot(normalize(vNormal), normalize(vec3(-.25, .9, .38))));
  vec3 color = vFace * lit;
  // the top edge catches them; the hinge is the flap's
  color += vec3(.1, .1, .15) * step(.5, vNormal.y);
  float hinge = smoothstep(1.1, .4, abs(vSpot.y));
  float pins = step(vHalf.x - 6., abs(vSpot.x));
  color *= 1. - .55 * hinge * pins;
  color *= vSpot.y > 0. ? 1. : .94;
  color += vFace * vLight + vec3(vLight * .12);
  // rounded like every flap
  vec2 corner = abs(vSpot) - vHalf + 4.;
  if (length(max(corner, 0.)) > 4.) discard;
  // a worn rim, so a black flap stands off the dark
  vec2 rim = vHalf - abs(vSpot);
  color += vec3(.13, .14, .2) * (1. - smoothstep(.5, 1.7, min(rim.x, rim.y))) * step(.5, vNormal.z);
  gl_FragColor = vec4(mix(color, ground, dim * (1. - step(.001, vLight))), 1.);
}`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    clear: data.clear,
    flush: data.flush,
    /** how far everyone but the lit one has gone dark, 0 to 1 */
    dim: (share: number) => void (material.uniforms.dim.value = share),
    add(pose: Pose, size: readonly [number, number, number], color: Rgb, light: number) {
      data.add([pose.x, pose.y, pose.z], turnOf(pose), size, color, [light]);
    },
    dispose() {
      base.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

export function createInk(scene: Scene, atlas: StretchAtlas, capacity: number) {
  const base = new PlaneGeometry(1, 1);
  const geometry = instanced(base);
  const data = growing(geometry, capacity, {at: 3, turn: 3, offset: 3, size: 2, cell: 4, tint: 4});
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {atlas: {value: atlas.texture}},
    vertexShader: `
${POSE}
attribute vec3 offset;
attribute vec2 size;
attribute vec4 cell;
attribute vec4 tint;
varying vec2 vCell;
varying vec4 vTint;
void main() {
  vCell = cell.xy + uv * cell.zw;
  vTint = tint;
  gl_Position = projectionMatrix * viewMatrix * vec4(posed(vec3(position.xy * size, 0.) + offset), 1.);
}`,
    fragmentShader: `
uniform sampler2D atlas;
varying vec2 vCell;
varying vec4 vTint;
void main() {
  float ink = texture2D(atlas, vCell).a * vTint.a;
  if (ink < .01) discard;
  gl_FragColor = vec4(vTint.rgb, ink);
}`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  scene.add(mesh);
  const add = (
    pose: Pose,
    [offsetX, offsetY, offsetZ]: readonly [number, number, number],
    ink: Ink,
    width: number,
    height: number,
    [red, green, blue]: Rgb,
    alpha = 1,
  ) =>
    data.add([pose.x, pose.y, pose.z], turnOf(pose), [offsetX, offsetY, offsetZ], [width, height], ink.uv, [
      red,
      green,
      blue,
      alpha,
    ]);
  return {
    clear: data.clear,
    flush: data.flush,
    add,
    /** figures in a line `height` tall, from `x` to the right, or to the left of it with `isRight`; returns the width */
    figures(
      pose: Pose,
      [x, y, z]: readonly [number, number, number],
      text: string,
      height: number,
      color: Rgb,
      {isRight = false, isCentered = false, alpha = 1} = {},
    ): number {
      const inks = [...text].flatMap((figure) => atlas.figures.get(figure) ?? []);
      const width = inks.reduce((sum, ink) => sum + ink.ratio * height, 0);
      let left = isRight ? x - width : isCentered ? x - width / 2 : x;
      for (const ink of inks) {
        const own = ink.ratio * height;
        add(pose, [left + own / 2, y, z], ink, own, height, color, alpha);
        left += own;
      }
      return width;
    },
    dispose() {
      base.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
export type InkBatch = ReturnType<typeof createInk>;

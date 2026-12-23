/* Paper slips by the hundred in one draw call: each bends as it turns over, lifts a corner, and throws its shadow on whatever
   lies under it. Drawn back to front without a depth buffer, so a shadow falls on the slip beneath and nowhere else. */
import {
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  type Texture,
} from 'three';
import {cssColor} from './colors.ts';
import type {PrintAt} from './slipPrints.ts';

export interface SheetPose {
  x: number;
  y: number;
  /** px over the table */
  z: number;
  width: number;
  height: number;
  tilt: number;
  /** 0 face down, 1 face up, 2 down again */
  turn: number;
  /** 0 to 1: how far its corner is up */
  curl: number;
  front: PrintAt;
  isMine: boolean;
}

const BENDS = 14;
const VERTEX = `
attribute float isShadow;
attribute vec4 place;
attribute vec4 shape;
attribute vec4 front;
attribute float mine;
uniform vec4 houseBack;
uniform vec4 myBack;
varying vec2 at;
varying vec2 size;
varying vec4 printed;
varying vec4 backed;
varying float light;
varying float soft;
varying float shadowed;
void main() {
  float angle = (1. - shape.z) * 3.14159265;
  float cosine = cos(angle), sine = sin(angle);
  float up = abs(sine) * shape.x * .5 + place.z;
  vec3 spot;
  size = shape.xy;
  printed = front;
  backed = mix(houseBack, myBack, mine);
  light = 1.;
  soft = 0.;
  shadowed = isShadow;
  if (isShadow > .5) {
    soft = 3. + up * .3 + shape.w * 3.;
    size.x = shape.x * max(abs(cosine), .06);
    at = position.xy * (size + soft * 2.);
    spot = vec3(at + vec2(up * .16 + 1., -up * .3 - 2.), 0.);
  } else {
    at = position.xy * size;
    // the free edge trails the one that leads
    float bow = sine * shape.x * .8 * (.25 - position.x * position.x);
    float slope = -2. * sine * .8 * position.x;
    spot = vec3(at.x * cosine + bow * sine, at.y, -at.x * sine + bow * cosine);
    vec3 normal = normalize(vec3(-slope * cosine + sine, 0., slope * sine + cosine));
    float corner = max(0., position.x * -sign(cosine) + position.y - .28);
    spot.z += up + shape.w * corner * corner * shape.x * 1.1;
    light = .74 + .26 * abs(normal.z) + .16 * normal.x * sign(normal.z) + shape.w * corner * .25;
  }
  float c = cos(place.w), s = sin(place.w);
  spot.xy = mat2(c, s, -s, c) * spot.xy;
  // a shadow leans one way whatever way its slip lies
  gl_Position = projectionMatrix * viewMatrix * vec4(place.xy + spot.xy, spot.z, 1.);
}`;
const FRAGMENT = `
uniform sampler2D prints;
uniform vec3 shade;
varying vec2 at;
varying vec2 size;
varying vec4 printed;
varying vec4 backed;
varying float light;
varying float soft;
varying float shadowed;
void main() {
  if (shadowed > .5) {
    vec2 outside = abs(at) - size * .5;
    float away = length(max(outside, 0.)) + min(max(outside.x, outside.y), 0.);
    gl_FragColor = vec4(shade, (1. - smoothstep(-soft, soft, away)) * .5 / (1. + soft * .035));
  } else {
    vec2 uv = at / size + .5;
    vec4 where = gl_FrontFacing ? printed : backed;
    if (!gl_FrontFacing) uv.x = 1. - uv.x;
    vec4 paper = texture2D(prints, where.xy + uv * where.zw);
    // punched along the top and the foot, like every ticket
    float grain = min(size.x, size.y * 1.62);
    float apart = size.x / floor(size.x / (grain * .075));
    vec2 hole = vec2(mod(at.x + size.x * .5, apart) - apart * .5, size.y * .5 - abs(at.y));
    float edge = length(hole) - grain * .019;
    float smoothing = fwidth(edge) * .7;
    gl_FragColor = vec4(paper.rgb * light, paper.a * smoothstep(-smoothing, smoothing, edge));
  }
  #include <colorspace_fragment>
}`;

/** a flat quad for the shadow, then a strip that can bend */
function sheetGeometry() {
  const geometry = new InstancedBufferGeometry();
  const positions = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
  const indices = [0, 1, 2, 0, 2, 3];
  const rows = 4;
  for (let row = 0; row <= rows; row++)
    for (let bend = 0; bend <= BENDS; bend++) positions.push(bend / BENDS - 0.5, row / rows - 0.5, 0);
  for (let row = 0; row < rows; row++)
    for (let bend = 0; bend < BENDS; bend++) {
      const first = 4 + row * (BENDS + 1) + bend;
      const above = first + BENDS + 1;
      indices.push(first, first + 1, above + 1, first, above + 1, above);
    }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const isShadow = Array.from({length: positions.length / 3}, (_, index) => Number(index < 4));
  geometry.setAttribute('isShadow', new Float32BufferAttribute(isShadow, 1));
  geometry.setIndex(indices);
  return geometry;
}

export function createSlipSheets(capacity: number) {
  const geometry = sheetGeometry();
  const attribute = (size: number) => {
    const made = new InstancedBufferAttribute(new Float32Array(capacity * size), size);
    made.setUsage(DynamicDrawUsage);
    return made;
  };
  const [place, shape, front, mine] = [attribute(4), attribute(4), attribute(4), attribute(1)];
  Object.entries({place, shape, front, mine}).forEach(([name, one]) => geometry.setAttribute(name, one));
  const uniforms = {
    prints: {value: null as Texture | null},
    houseBack: {value: [0, 0, 1, 1]},
    myBack: {value: [0, 0, 1, 1]},
    shade: {value: new Color(cssColor('--color-seam'))},
  };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    side: DoubleSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    print(texture: Texture, houseBack: PrintAt, myBack: PrintAt) {
      uniforms.prints.value = texture;
      uniforms.houseBack.value = [...houseBack];
      uniforms.myBack.value = [...myBack];
    },
    /** `poses` from the lowest to the highest */
    draw(poses: readonly SheetPose[]) {
      poses.forEach((pose, index) => {
        place.setXYZW(index, pose.x, pose.y, pose.z, pose.tilt);
        shape.setXYZW(index, pose.width, pose.height, pose.turn, pose.curl);
        front.setXYZW(index, ...(pose.front as [number, number, number, number]));
        mine.setX(index, Number(pose.isMine));
      });
      for (const one of [place, shape, front, mine]) one.needsUpdate = true;
      geometry.instanceCount = poses.length;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

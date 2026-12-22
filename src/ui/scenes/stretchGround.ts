/* The track: dark enamel under lights, a line across every lane at each 250 chips, and the color of a team that has just
   scored running down it. */
import {Mesh, PlaneGeometry, ShaderMaterial, Vector2, type Scene} from 'three';
import {rgb, type Rgb} from './stretchBatch.ts';

const MOST_LINES = 12;
/** seconds the color takes to run down the track, and to drain from it */
const RUN_SECONDS = 0.55;
const DRAIN_SECONDS = 1.5;
export const FLOOD_SECONDS = RUN_SECONDS + DRAIN_SECONDS;

export function createGround(scene: Scene) {
  const geometry = new PlaneGeometry(6000, 6000);
  geometry.rotateX(-Math.PI / 2);
  const uniforms = {
    enamel: {value: rgb('--color-background')},
    dark: {value: rgb('--color-seam')},
    ivory: {value: rgb('--color-text')},
    lines: {value: new Float32Array(MOST_LINES)},
    strengths: {value: new Float32Array(MOST_LINES)},
    flood: {value: rgb('--color-text')},
    floodAge: {value: 99},
    lights: {value: 1},
    field: {value: new Vector2(200, 400)},
    edges: {value: new Vector2(-400, 0)},
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `
varying vec2 spot;
void main() {
  spot = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`,
    fragmentShader: `
uniform vec3 enamel, dark, ivory, flood;
uniform float lines[${MOST_LINES}];
uniform float strengths[${MOST_LINES}];
uniform float floodAge, lights;
uniform vec2 field; // half the width, and the depth
uniform vec2 edges; // the first lane's and the last one's
varying vec2 spot;
void main() {
  vec2 away = vec2(spot.x / field.x, (spot.y + field.y * .5) / field.y);
  float pool = exp(-dot(away * vec2(.62, .9), away * vec2(.62, .9)));
  vec3 color = mix(dark, enamel * 1.22, pool * lights);
  float wide = fwidth(spot.x);
  for (int i = 0; i < ${MOST_LINES}; i++) {
    float line = 1. - smoothstep(.45, 1.35, abs(spot.x - lines[i]) / wide);
    color = mix(color, ivory, line * strengths[i] * lights);
  }
  if (floodAge < ${FLOOD_SECONDS.toFixed(2)}) {
    // it leaves the near left corner and runs to the far right
    float front = (floodAge / ${RUN_SECONDS.toFixed(2)}) * 3.4 - 1.7;
    float behind = front - (away.x - away.y * .5);
    float isPainted = smoothstep(0., .12, behind);
    float drained = smoothstep(${RUN_SECONDS.toFixed(2)}, ${FLOOD_SECONDS.toFixed(2)}, floodAge);
    float edge = exp(-behind * behind * 26.) * (1. - drained);
    // only the lanes: the words above and below stay on dark
    float inLanes = smoothstep(edges.x - 24., edges.x + 12., spot.y) * (1. - smoothstep(edges.y, edges.y + 40., spot.y));
    isPainted *= inLanes;
    edge *= inLanes;
    color = mix(color, flood * (.62 + .3 * pool), isPainted * (1. - drained) * .92);
    color += flood * edge * .55 + vec3(edge * .16);
  }
  gl_FragColor = vec4(color, 1.);
}`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  scene.add(mesh);
  return {
    uniforms,
    /** the chips' marks: where each is, and how plainly it is drawn */
    mark(lines: {x: number; strength: number}[]) {
      for (let index = 0; index < MOST_LINES; index++) {
        uniforms.lines.value[index] = lines[index]?.x ?? 0;
        uniforms.strengths.value[index] = lines[index]?.strength ?? 0;
      }
    },
    paint(color: Rgb) {
      uniforms.flood.value = color;
      uniforms.floodAge.value = 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

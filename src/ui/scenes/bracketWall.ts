/* The champion's board: a wall of split flaps in 3D, one draw call. It starts close and low along the running flaps,
   pulls back as they settle, and spells the name. Drag to look along it. Sleeps once everything has landed. */
import {
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  BufferAttribute,
  DynamicDrawUsage,
  Mesh,
  PerspectiveCamera,
  Scene as ThreeScene,
  ShaderMaterial,
  Vector3,
} from 'three';
import type {Scene, SceneContext, SceneFactory, ScenePointer} from '../../kit/stage/scene.ts';
import {createThreeRenderer} from '../../kit/stage/three.ts';
import {drawGlyphs, GLYPH_COLUMNS} from './bracketGlyphs.ts';
import {cellAt, planWall} from './bracketWallCells.ts';
import {FRAGMENT_SHADER, VERTEX_SHADER} from './bracketWallShaders.ts';
import {cssColor} from './colors.ts';

export interface WallOptions {
  rows: {text: string; isName: boolean}[];
  letters: number;
  /** the champion is the one looking: their name goes up in canary */
  isMine: boolean;
  /** false: already landed */
  shouldPlay: boolean;
  /** the name is up */
  onlanded: () => void;
  /** set by the scene: runs it again */
  controls: {replay?: () => void};
}

/** a flap's width over its height; one unit is a flap's height */
const FLAP_RATIO = 0.68;
const GAP = 0.05;
const PITCH = {x: FLAP_RATIO + GAP, y: 1 + GAP};
const PIECES = 3;
const FIELD_OF_VIEW = 28;
const PULL_BACK_MS = 2600;
const START = {yaw: -0.62, pitch: 0.5, closeness: 0.5};
const MAX_YAW = 0.5;

const easeOut = (t: number) => 1 - (1 - Math.min(1, t)) ** 3;

export const createWall =
  ({rows, letters, isMine, shouldPlay, onlanded, controls}: WallOptions): SceneFactory =>
  async (context: SceneContext): Promise<Scene> => {
    const {renderer, fit, dispose} = createThreeRenderer(context);
    const glyphs = await drawGlyphs(FLAP_RATIO);
    let wall = planWall(rows, letters, {columnsBeside: 3, rowsBeside: 2});
    const pieces = wall.cells.length * PIECES;

    // ---- one quad per half flap: x -0.5..0.5, y 0..1 from the hinge outward
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3),
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.instanceCount = pieces;
    const places = new Float32Array(pieces * 3);
    const faces = new InstancedBufferAttribute(new Float32Array(pieces * 4), 4).setUsage(DynamicDrawUsage);
    const falls = new InstancedBufferAttribute(new Float32Array(pieces), 1).setUsage(DynamicDrawUsage);
    wall.cells.forEach(({column, row}, index) => {
      for (let piece = 0; piece < PIECES; piece++)
        places.set(
          [(column - (letters - 1) / 2) * PITCH.x, ((rows.length - 1) / 2 - row) * PITCH.y, piece],
          (index * PIECES + piece) * 3,
        );
    });
    geometry.setAttribute('place', new InstancedBufferAttribute(places, 3));
    geometry.setAttribute('faces', faces);
    geometry.setAttribute('fallen', falls);

    // the shader works in the screen's own color space, like the CSS flaps beside it
    const color = (token: string) => new Color(cssColor(token)).convertLinearToSRGB();
    const material = new ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      side: DoubleSide,
      uniforms: {
        glyphs: {value: glyphs},
        glyphColumns: {value: GLYPH_COLUMNS},
        flapWidth: {value: FLAP_RATIO},
        black: {value: color('--color-flap-top')},
        ivory: {value: color('--color-text')},
        prize: {value: color(isMine ? '--color-accent' : '--color-text')},
        ink: {value: color('--color-on-accent')},
        light: {value: new Vector3()},
      },
    });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    const scene = new ThreeScene();
    scene.add(mesh);
    const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 100);

    // ---- time and the look along the wall
    let startedAt: number | null = null;
    let isRunning = shouldPlay && !context.reducedMotion;
    let hasLanded = false;
    const look = {yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0};
    let grabbedAt: {x: number; y: number} | null = null;

    function writeCells(time: number) {
      wall.cells.forEach((cell, index) => {
        const {from, to, fallen} = cellAt(cell, time);
        for (let piece = 0; piece < PIECES; piece++) {
          faces.setXYZW(index * PIECES + piece, from.glyph, from.palette, to.glyph, to.palette);
          falls.setX(index * PIECES + piece, fallen);
        }
      });
      faces.needsUpdate = falls.needsUpdate = true;
    }
    function placeCamera(time: number) {
      const pulled = easeOut(time / PULL_BACK_MS);
      const {width, height} = context;
      camera.aspect = width / height;
      const halfHeight = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
      // the lettered columns, and a little of the next ones, fill the width
      const wide = ((letters + 0.7) * PITCH.x) / 2 / (halfHeight * camera.aspect);
      const distance = wide * (START.closeness + (1 - START.closeness) * pulled);
      const yaw = START.yaw * (1 - pulled) + look.yaw;
      const pitch = START.pitch * (1 - pulled) + look.pitch;
      camera.position.set(
        Math.sin(yaw) * Math.cos(pitch) * distance,
        -Math.sin(pitch) * distance,
        Math.cos(yaw) * Math.cos(pitch) * distance,
      );
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      // the lamp crosses the wall as the camera pulls back, and stays off to one side so the hinges keep their shadow
      (material.uniforms.light.value as Vector3).set(-5 + 3.2 * pulled - look.yaw * 7, 4.5 + look.pitch * 6, 3.4);
    }
    function start() {
      startedAt = null;
      isRunning = !context.reducedMotion;
      wall = planWall(rows, letters, {columnsBeside: 3, rowsBeside: 2});
      context.invalidate();
    }
    controls.replay = start;

    return {
      resize: fit,
      frame(now, delta) {
        startedAt ??= now;
        const time = isRunning ? now - startedAt : Infinity;
        writeCells(time);
        const follow = 1 - Math.exp(-delta / 90);
        look.yaw += (look.targetYaw - look.yaw) * follow;
        look.pitch += (look.targetPitch - look.pitch) * follow;
        placeCamera(Math.min(time, PULL_BACK_MS));
        renderer.render(scene, camera);
        if (!hasLanded && time >= wall.landsAt) {
          hasLanded = true;
          onlanded();
        }
        if (time >= Math.max(wall.endsAt, PULL_BACK_MS)) isRunning = false;
        const isLooking = Math.abs(look.targetYaw - look.yaw) + Math.abs(look.targetPitch - look.pitch) > 0.001;
        return isRunning || isLooking;
      },
      pointer({type, x, y}: ScenePointer) {
        if (type === 'down') grabbedAt = {x, y};
        if (type === 'up') grabbedAt = null;
        if (!grabbedAt) look.targetYaw = look.targetPitch = 0;
        else {
          const clamp = (value: number) => Math.max(-MAX_YAW, Math.min(MAX_YAW, value));
          look.targetYaw = clamp(((grabbedAt.x - x) / context.width) * 1.2);
          look.targetPitch = clamp(((y - grabbedAt.y) / context.width) * 0.8);
        }
      },
      dispose() {
        controls.replay = undefined;
        geometry.dispose();
        material.dispose();
        glyphs.dispose();
        dispose();
      },
    };
  };

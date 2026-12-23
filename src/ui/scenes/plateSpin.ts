/* The Plate is won. A silver plate rings down on the counter the way a dropped one does, lower and faster until it lies
   still; the shadow of a press comes over it, and the name is struck into it. Seen from straight above, so it ends facing
   whoever is watching; after that a finger moves the light. The same foil as the trophy case. It draws only while
   something moves. */
import {Group, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Scene as ThreeScene, Vector2} from 'three';
import type {SceneContext, SceneModule} from '../../kit/stage/scene.ts';
import {createThreeRenderer} from '../../kit/stage/three.ts';
import {settle, spring} from './springs.ts';
import {drawShards, drawTrophy, loadTrophyFonts, type TrophyPiece} from './trophyArt.ts';
import {CAMERA_Z, createFoil, SHADOW_SPREAD, shardTexture} from './trophyFoil.ts';
import {OUTLINES} from './trophyShapes.ts';

export interface PlateSpinControls {
  /** straight to the strike */
  skip(): void;
  replay(): void;
  /** a finger or the phone's tilt, -1 to 1 each way */
  lean(x: number, y: number): void;
}
export interface PlateSpinOptions {
  piece: TrophyPiece;
  shouldPlay: boolean;
  /** its middle and how wide it lies, in CSS px */
  placeAt: () => {y: number; width: number};
  /** how many times slower than usual the show runs: a test holds it still */
  slowness: () => number;
  onstruck: () => void;
  onlanded: () => void;
  connect: (controls: PlateSpinControls) => void;
}

const RING_SECONDS = 2.1;
/** a breath with it lying there blank, then the press comes down */
const STILL_SECONDS = 0.3;
const PRESS_SECONDS = 0.2;
const STRUCK_AT = RING_SECONDS + STILL_SECONDS + PRESS_SECONDS;
const LAND_AFTER = 0.75;
const ENDS_AT = STRUCK_AT + 1.3;
/** how far it leans as it comes down, radians, and how fast its low side runs round: faster than this is only a blur */
const LEAN_FROM = 1.12;
const SLOWEST = 7;
const FASTEST = 30;
const REST_LIGHT = {x: 0.1, y: 0.04};
const EDGE_CUTS = [-1.4, -2.8, -4.2, -5.6];

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
/** how far it leans; the last of it goes quickly, as it does on a table */
const leanAt = (seconds: number) => LEAN_FROM * clamp(1 - seconds / RING_SECONDS) ** 0.62;
const speedAt = (seconds: number) =>
  Math.min(FASTEST, SLOWEST * Math.sqrt(LEAN_FROM / Math.max(0.01, leanAt(seconds))));
/** the angle its low side has come round to at each hundredth of a second: any moment can be shown by itself */
const roundTo = (() => {
  const angles = [0];
  for (let step = 0; step < RING_SECONDS * 100; step++) angles.push(angles[step] + speedAt(step / 100) / 100);
  return (seconds: number) => {
    const at = clamp(seconds * 100, 0, angles.length - 1.001);
    const index = Math.floor(at);
    return angles[index] + (angles[index + 1] - angles[index]) * (at - index);
  };
})();

export const plateSpin = (options: PlateSpinOptions): SceneModule => ({
  default: (context) => createPlateSpin(context, options),
});

async function createPlateSpin(context: SceneContext, options: PlateSpinOptions) {
  const {piece, slowness, placeAt} = options;
  await loadTrophyFonts();
  const {renderer, fit, dispose: disposeRenderer} = await createThreeRenderer(context);
  const outline = OUTLINES[piece.shape];
  const scene = new ThreeScene();
  const camera = new PerspectiveCamera(30, 1, 200, 1800);
  camera.position.z = CAMERA_Z;
  const light = {value: new Vector2(REST_LIGHT.x, REST_LIGHT.y)};
  const shards = shardTexture(drawShards());
  const square = new PlaneGeometry(1, 1);
  const pixels = Math.round(placeAt().width * context.pixelRatio);
  // blank, and with the name in it: the strike is the one taking the other's place
  const plates = [{...piece, words: []}, piece].map((one) => {
    const foil = createFoil(drawTrophy(one, pixels), outline.width, piece.finish, light, shards);
    const face = new Mesh(square, foil.face);
    foil.face.uniforms.uSweep.value = 1;
    return {foil, face};
  });
  const [blank, struck] = plates;
  const plate = new Group();
  for (const depth of EDGE_CUTS.toReversed()) {
    const cut = new Mesh(square, blank.foil.edge);
    cut.position.z = depth;
    plate.add(cut);
  }
  plate.add(blank.face, struck.face);
  plate.children.forEach((child, index) => (child.renderOrder = 2 + index));
  const shadow = new Mesh(square, blank.foil.shadow);
  shadow.renderOrder = 1;
  scene.add(shadow, plate);
  const [leanX, leanY] = [spring(), spring()];

  let seconds = options.shouldPlay && !context.reducedMotion ? 0 : ENDS_AT;
  let isStruck = seconds >= STRUCK_AT;
  let hasLanded = false;

  function measure() {
    camera.fov = (2 * Math.atan(context.height / 2 / CAMERA_Z) * 180) / Math.PI;
    camera.aspect = context.width / context.height;
    camera.updateProjectionMatrix();
  }
  measure();

  const [round, tip, back, turn] = [new Matrix4(), new Matrix4(), new Matrix4(), new Matrix4()];
  function pose() {
    const place = placeAt();
    const height = (place.width * outline.height) / outline.width;
    for (const {foil} of plates) foil.face.uniforms.uSize.value.set(place.width, height);
    const lean = leanAt(seconds);
    const angle = roundTo(seconds);
    const since = seconds - STRUCK_AT;
    // it turns a little as it rings, and ends with the name upright
    const spun = -1.9 * clamp(1 - seconds / RING_SECONDS) ** 1.4;
    round.makeRotationZ(angle);
    tip.makeRotationX(lean);
    back.makeRotationZ(-angle + spun);
    turn.multiplyMatrices(round, tip).multiply(back);
    plate.setRotationFromMatrix(turn);
    plate.rotation.x -= leanY.value * 0.34;
    plate.rotation.y += leanX.value * 0.34;
    // it comes in from above the counter; its low side touches from then on
    const drop = clamp(seconds / 0.22);
    const up = (Math.sin(lean) * place.width) / 2 + (1 - drop) ** 2 * 260;
    const y = context.height / 2 - place.y;
    // the press gives it a knock, and it comes back up to size
    const knock = since > 0 ? 1 - 0.05 * Math.exp(-since * 9) * Math.cos(since * 26) : 1;
    plate.position.set(0, y, up * 0.45);
    plate.scale.set(place.width * knock, height * knock, 1);
    plate.visible = true;
    blank.face.visible = since < 0;
    struck.face.visible = since >= 0;
    // under the leaning plate the shadow is short on one side and long on the other
    const away = Math.sin(lean) * place.width * 0.12;
    shadow.position.set(4 + Math.sin(angle) * away, y - 8 - Math.cos(angle) * away - up * 0.08, -9);
    shadow.scale.set(
      place.width * SHADOW_SPREAD * (1 + lean * 0.06),
      height * SHADOW_SPREAD * (0.72 + 0.28 * Math.cos(lean)),
      1,
    );
    shadow.rotation.z = angle;
    blank.foil.shadow.uniforms.uStrength.value = 0.75 - lean * 0.3;
    // the shadow of the press; as it lifts, the light runs across the new edges
    const under = clamp((seconds - RING_SECONDS - STILL_SECONDS) / PRESS_SECONDS) ** 2;
    const dim = since < 0 ? under * 0.92 : 0.92 * Math.exp(-since * 7);
    for (const {foil} of plates) foil.face.uniforms.uDim.value = dim;
    const across = since > 0 && since < 1.3 ? -1.1 * (1 - since / 1.3) ** 2 : 0;
    light.value.set(REST_LIGHT.x + leanX.value * 0.62 + across, REST_LIGHT.y + leanY.value * 0.4);
  }

  function land() {
    if (hasLanded) return;
    hasLanded = true;
    options.onlanded();
  }

  options.connect({
    skip() {
      if (seconds < STRUCK_AT) seconds = STRUCK_AT;
      land();
      context.invalidate();
    },
    replay() {
      if (context.reducedMotion) return;
      seconds = 0;
      leanX.goal = leanY.goal = 0;
      isStruck = hasLanded = false;
      context.invalidate();
    },
    lean(x, y) {
      if (context.reducedMotion || seconds < STRUCK_AT) return;
      leanX.goal = clamp(x, -1, 1);
      leanY.goal = clamp(y, -1, 1);
      context.invalidate();
    },
  });

  return {
    resize(latest: SceneContext) {
      fit(latest);
      measure();
    },
    frame(_time: number, delta: number) {
      const step = delta / 1000;
      const isShowing = seconds < ENDS_AT;
      // a frame that comes late must not jump over the strike
      if (isShowing) seconds = Math.min(ENDS_AT, seconds + Math.min(step, 0.05) / slowness());
      if (!isStruck && seconds >= STRUCK_AT) {
        isStruck = true;
        options.onstruck();
      }
      if (seconds >= STRUCK_AT + LAND_AFTER) land();
      let isLeaning = false;
      for (const one of [leanX, leanY]) if (settle(one, step, context.reducedMotion, 90, 16)) isLeaning = true;
      pose();
      renderer.render(scene, camera);
      return isShowing || isLeaning;
    },
    dispose() {
      for (const {foil} of plates) foil.dispose();
      shards.dispose();
      square.dispose();
      disposeRenderer();
    },
  };
}

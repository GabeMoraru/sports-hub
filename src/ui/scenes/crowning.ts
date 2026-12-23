/* The crowning. In a dark room an engraver cuts the champion's name into the cup, letter by letter; the lights strike, the
   cup turns once and stands there to be handled: a finger turns it, and the run is engraved on its back. For the one who won
   it, it comes closer and paper falls. It draws only while something moves. */
import {Matrix3, Mesh, PerspectiveCamera, Scene as ThreeScene, Vector3, Vector4} from 'three';
import type {SceneContext, SceneModule} from '../../kit/stage/scene.ts';
import {createThreeRenderer} from '../../kit/stage/three.ts';
import {createPaper, createRoom, createSparks, createTable, createTool, PAPER_SECONDS} from './crownParts.ts';
import {BEFORE_THE_NAME, createCupMaterial, cutUpTo} from './cupMetal.ts';
import {createCupGeometry, FOOT_Y, FULL_DETAIL} from './cupShape.ts';
import {drawEngraving, loadEngravingFonts, onCup, type CupWords} from './cupEngraving.ts';
import {createFrameBudget} from './frameBudget.ts';
import {CUP_HEIGHT} from './caseLayout.ts';

/** where the cup stands on the screen when all is done, in CSS px */
export interface CupPlace {
  /** its middle */
  y: number;
  height: number;
}
/** the cup as it was left, for the trophy case to take over */
export interface CupLeft extends CupPlace {
  x: number;
  /** radians */
  turn: number;
  picture: HTMLCanvasElement;
}
export interface CrowningControls {
  /** straight to the lights */
  skip(): void;
  replay(): void;
  /** a finger went this many px across */
  turnBy(pixels: number): void;
  /** and let go at this speed, px a millisecond */
  release(speed: number): void;
  leave(): CupLeft;
}
export interface CrowningOptions {
  words: CupWords;
  /** the watcher won it */
  isMine: boolean;
  shouldPlay: boolean;
  placeAt: () => CupPlace;
  /** how many times slower than usual the show runs: a test holds it still */
  slowness: () => number;
  onlit: () => void;
  onlanded: () => void;
  connect: (controls: CrowningControls) => void;
}

/** across one side of the bowl: sharp in the close look, 4 MB with its smaller copies */
const ENGRAVING_PIXELS = 1024;
const CUT_FROM = 0.95;
/** the lights, after the last letter: a breath to read it */
const BREATH = 0.55;
const LAND_AFTER = 1.35;
const SETTLE_SECONDS = 2.5;
/** px of finger to a radian */
const PIXELS_A_RADIAN = 118;
const MAX_SPIN = 14;

const CLOSE = {yaw: 0.2, pitch: -0.1, fov: 40, unitsWide: 66};
/** before the tool touches it: wide enough for the season, and the empty place under it */
const WIDE = 98;
const REST = {yaw: 0, pitch: 0.15, fov: 20};

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smooth = (share: number) => {
  const at = clamp(share);
  return at * at * at * (at * (at * 6 - 15) + 10);
};
const easeOut = (share: number) => 1 - (1 - clamp(share)) ** 4;
const mix = (from: number, to: number, share: number) => from + (to - from) * share;
/** a lamp coming on: a flash past full, then steady */
const strike = (seconds: number) =>
  seconds <= 0 ? 0 : seconds < 0.05 ? seconds / 0.05 : 1 + 0.9 * Math.exp(-(seconds - 0.05) * 7);

/** each letter is cut, then the tool lifts for a moment */
const LIFT_SHARE = 0.16;
const cutShare = (share: number, letters: number) => {
  const at = clamp(share) * letters;
  const letter = Math.min(letters - 1, Math.floor(at));
  return (letter + Math.min(1, (at - letter) / (1 - LIFT_SHARE))) / letters;
};

export const crowning = (options: CrowningOptions): SceneModule => ({
  default: (context) => createCrowning(context, options),
});

async function createCrowning(context: SceneContext, options: CrowningOptions) {
  const {words, isMine, slowness, placeAt} = options;
  await loadEngravingFonts();
  const {renderer, fit, dispose: disposeRenderer} = await createThreeRenderer(context);
  const engraving = drawEngraving(words, ENGRAVING_PIXELS);
  const {letters} = engraving;
  const cutSeconds = clamp(letters * 0.2, 1.3, 2.7);
  const litAt = CUT_FROM + cutSeconds + BREATH;
  const endsAt = litAt + (isMine ? PAPER_SECONDS : SETTLE_SECONDS);

  const scene = new ThreeScene();
  const camera = new PerspectiveCamera(REST.fov, 1, 20, 4000);
  const geometry = createCupGeometry(FULL_DETAIL);
  const metal = createCupMaterial(engraving);
  const cup = new Mesh(geometry, metal);
  const lights = metal.uniforms.uLights as {value: Vector4};
  const sway = metal.uniforms.uSway as {value: number};
  const turnMatrix = new Matrix3();
  metal.uniforms.uTurn.value = turnMatrix;

  const reflected = metal.clone();
  // the picture on the table shares everything with the cup but that it is one
  for (const [name, uniform] of Object.entries(metal.uniforms))
    if (name !== 'uMirror') reflected.uniforms[name] = uniform;
  reflected.uniforms.uMirror = {value: 1};
  const picture = new Mesh(geometry, reflected);
  picture.scale.y = -1;
  picture.position.y = FOOT_Y * 2;
  const room = createRoom(lights);
  const table = createTable(51, lights);
  table.position.y = FOOT_Y;
  const tool = createTool(lights, sway);
  const sparks = createSparks(
    engraving,
    (share) => ((Math.floor(share * letters) + ((share * letters) % 1) * (1 - LIFT_SHARE)) / letters) * cutSeconds,
  );
  const paper = isMine ? createPaper() : null;
  [room, picture, table, cup, tool, sparks].forEach((one, order) => {
    one.renderOrder = order;
    scene.add(one);
  });
  if (paper) {
    paper.renderOrder = 9;
    scene.add(paper);
  }

  let seconds = options.shouldPlay && !context.reducedMotion ? 0 : endsAt;
  let hasLit = seconds >= litAt;
  let hasLanded = false;
  /** a finger's own turning of it, radians, and how fast it still goes */
  let turned = 0;
  let spin = 0;
  let isHeld = false;
  const budget = createFrameBudget(() => (picture.visible = false));
  const target = new Vector3();

  function look(at: {yaw: number; pitch: number; fov: number}, distance: number) {
    camera.fov = at.fov;
    camera.aspect = context.width / context.height;
    camera.position.set(
      target.x + Math.sin(at.yaw) * Math.cos(at.pitch) * distance,
      target.y + Math.sin(at.pitch) * distance,
      target.z + Math.cos(at.yaw) * Math.cos(at.pitch) * distance,
    );
    camera.lookAt(target);
    camera.updateProjectionMatrix();
  }
  const halfTan = (fov: number) => Math.tan((fov * Math.PI) / 360);

  /** the camera between the engraver's bench (0) and the last look (1); `near`: how far it has come to the bench */
  function aim(share: number, tip: Vector3, near: number) {
    const {width, height} = context;
    const place = placeAt();
    const restDistance = (CUP_HEIGHT * height) / (place.height * 2 * halfTan(REST.fov));
    const closeDistance = mix(WIDE, CLOSE.unitsWide, near) / (2 * halfTan(CLOSE.fov) * (width / height));
    const at = {
      yaw: mix(CLOSE.yaw * near, REST.yaw, share),
      pitch: mix(CLOSE.pitch, REST.pitch, share),
      fov: mix(CLOSE.fov, REST.fov, share),
    };
    // by its size on the screen, so the pull back is even to the eye
    const closeView = closeDistance * halfTan(CLOSE.fov);
    const restView = restDistance * halfTan(REST.fov);
    const view = closeView * (restView / closeView) ** share;
    const restShift = ((place.y - height / 2) / height) * 2 * restView;
    // the name sits a little above the middle of the screen while it is cut
    target.set(
      mix(tip.x * 0.5 * near, 0, share),
      mix(tip.y * 0.35 + 38 - closeView * 0.12, 5 + restShift, share),
      mix(48, 0, share),
    );
    look(at, view / halfTan(at.fov));
    const middle = new Vector3(0, 10, 0).project(camera);
    room.material.uniforms.uMiddle.value.set(middle.x, middle.y);
    const reach = (place.height / height) * 1.25;
    room.material.uniforms.uReach.value.set((reach * height) / width, reach);
  }

  const tip = new Vector3();
  function pose() {
    const cutting = seconds - CUT_FROM;
    const share = cutShare(cutting / cutSeconds, letters);
    const isCut = cutting >= cutSeconds;
    const sinceLit = seconds - litAt;
    const at = onCup(engraving.tipAt(share));
    // it turns under the tool, as on an engraver's block, then once round as the lights come up
    const near = smooth((seconds - 0.2) / 0.8);
    const block = -at.angle * 0.62 * near;
    const whirl = easeOut(sinceLit / SETTLE_SECONDS);
    cup.rotation.y = (sinceLit > 0 ? mix(block, Math.PI * 2, whirl) : block) + turned;
    picture.rotation.y = cup.rotation.y;
    cup.updateMatrixWorld();
    turnMatrix.setFromMatrix4(cup.matrixWorld);
    const angle = at.angle + block;
    tip.set(Math.sin(angle) * at.radius, at.up, Math.cos(angle) * at.radius);

    const dawn = clamp(seconds / 0.9);
    const bench = 1 - clamp(sinceLit / 0.3);
    lights.value.set(
      Math.max(strike(sinceLit), dawn * 0.075 * bench),
      Math.max(strike(sinceLit - 0.16), dawn * 0.05 * bench),
      mix(dawn * 0.75, 1, 1 - bench),
      strike(sinceLit - 0.32),
    );
    sway.value =
      0.75 * (1 - easeOut(sinceLit / 1.9)) * (sinceLit > 0 ? 1 : 0) +
      (sinceLit > 0 ? 0 : 0.28 - seconds * 0.05) +
      Math.sin(turned) * 0.2;
    metal.uniforms.uCut.value = cutting <= 0 ? BEFORE_THE_NAME : cutUpTo(isCut ? 1.05 : share);
    metal.uniforms.uHot.value = isCut ? Math.exp(-(cutting - cutSeconds) * 3.4) : 1;

    // the tool comes in, works, and is gone before the lights
    const isWorking = cutting > -0.5 && cutting < cutSeconds + 0.35;
    tool.visible = isWorking;
    if (isWorking) {
      const away = Math.max(clamp(-cutting / 0.5) ** 2, clamp((cutting - cutSeconds) / 0.35) ** 2) * 90;
      const lettersIn = clamp(cutting / cutSeconds) * letters;
      const isLifted = !isCut && lettersIn % 1 > 1 - LIFT_SHARE;
      const chatter = isCut || isLifted ? 0 : Math.sin(seconds * 230) * 0.16;
      tool.position
        .set(0.56, -0.5, 0.66)
        .multiplyScalar(away + (isLifted ? 1.6 : 0) + chatter)
        .add(tip);
      tool.material.uniforms.uHeat.value = cutting > 0 && !isCut ? 1 : 0;
    }
    sparks.visible = cutting > 0 && cutting < cutSeconds + 0.7;
    sparks.rotation.y = cup.rotation.y;
    sparks.material.uniforms.uSeconds.value = cutting;
    sparks.material.uniforms.uPixels.value = context.height * context.pixelRatio * 2.1;

    aim(smooth((sinceLit + 0.12) / 1.75), tip, near);
    if (paper) {
      paper.visible = sinceLit > 0 && sinceLit < PAPER_SECONDS;
      const {uSeconds, uTop, uFall} = paper.material.uniforms;
      uSeconds.value = sinceLit;
      const view = (CUP_HEIGHT * context.height) / placeAt().height;
      uTop.value = target.y + view * 0.56;
      uFall.value = view * 1.02;
    }
  }

  function land() {
    if (hasLanded) return;
    hasLanded = true;
    options.onlanded();
  }

  options.connect({
    skip() {
      if (seconds < litAt) seconds = litAt;
      land();
      context.invalidate();
    },
    replay() {
      if (context.reducedMotion) return;
      seconds = turned = spin = 0;
      hasLit = false;
      context.invalidate();
    },
    turnBy(pixels) {
      isHeld = true;
      turned += pixels / PIXELS_A_RADIAN;
      context.invalidate();
    },
    release(speed) {
      isHeld = false;
      spin = context.reducedMotion ? 0 : clamp((speed * 1000) / PIXELS_A_RADIAN, -MAX_SPIN, MAX_SPIN);
      context.invalidate();
    },
    leave() {
      // the cup alone, on nothing, just as it stands
      const place = placeAt();
      const others = [room, table, picture, tool, sparks, ...(paper ? [paper] : [])];
      const were = others.map((one) => one.visible);
      others.forEach((one) => (one.visible = false));
      renderer.setClearColor(0x000000, 0);
      renderer.render(scene, camera);
      const copy = document.createElement('canvas');
      const ratio = context.pixelRatio;
      const top = Math.max(0, place.y - place.height * 0.6);
      copy.width = context.canvas.width;
      copy.height = Math.round(place.height * 1.2 * ratio);
      copy.getContext('2d')?.drawImage(context.canvas, 0, -Math.round(top * ratio));
      others.forEach((one, index) => (one.visible = were[index]));
      renderer.render(scene, camera);
      return {x: context.width / 2, ...place, turn: turned, picture: copy};
    },
  });

  return {
    resize(latest: SceneContext) {
      fit(latest);
    },
    frame(_time: number, delta: number) {
      const step = delta / 1000;
      const isShowing = seconds < endsAt;
      if (isShowing) {
        seconds = Math.min(endsAt, seconds + step / slowness());
        budget.measure(delta);
      }
      if (!hasLit && seconds >= litAt) {
        hasLit = true;
        options.onlit();
      }
      if (seconds >= litAt + LAND_AFTER) land();
      if (!isHeld && spin) {
        turned += spin * step;
        spin *= Math.exp(-step * 1.7);
        if (Math.abs(spin) < 0.02) spin = 0;
      }
      pose();
      renderer.render(scene, camera);
      return isShowing || spin !== 0;
    },
    dispose() {
      for (const one of [room, table, tool, sparks, ...(paper ? [paper] : [])]) {
        one.geometry.dispose();
        one.material.dispose();
      }
      metal.uniforms.uWords.value.dispose();
      metal.dispose();
      reflected.dispose();
      geometry.dispose();
      disposeRenderer();
    },
  };
}

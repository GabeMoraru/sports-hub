/* A season's cup in the trophy case: the same solid cup the crowning engraved (cupShape.ts, cupMetal.ts), small on its
   shelf among the foil, turned once as it is picked up, and turned by a finger while it is held. */
import {Color, Matrix3, Mesh, PlaneGeometry, ShaderMaterial, Vector4, type BufferGeometry, type Scene} from 'three';
import {cssColor} from './colors.ts';
import {drawEngraving, type CupWords} from './cupEngraving.ts';
import {createCupMaterial, setEngraving} from './cupMetal.ts';
import {FOOT_Y} from './cupShape.ts';
import {settle, spring, type Spring} from './springs.ts';
import {HELD, type Place} from './caseLayout.ts';
import {OUTLINES} from './trophyShapes.ts';

/** the cup leans to whoever looks, as much as it stood in the crowning: its mouth shows */
const PITCH = 0.13;
const LIGHT_SECONDS = 0.7;
const ARRIVAL_PAUSE = 0.18;
const PIXELS_A_RADIAN = 118;
const MAX_SPIN = 14;
/** engraving, px across one side */
const SHELF_PIXELS = 256;
const HELD_PIXELS = 640;

export interface CaseCup {
  held: Spring;
  dim: Spring;
  hold(isHeld: boolean): void;
  /** it is on its way from the crowning: its place stays empty until it arrives */
  expect(): void;
  /** it comes from the crowning, turned as it was left there: held up at first */
  arrive(turn: number): void;
  turnBy(pixels: number): void;
  release(speed: number): void;
  /** true while it moves */
  frame(seconds: number, place: Place, width: number, height: number, lightX: number): boolean;
  dispose(): void;
}

export function createCaseCup(options: {
  words: CupWords;
  geometry: BufferGeometry;
  scene: Scene;
  reducedMotion: boolean;
  /** seconds until its lights come on */
  wait: number;
  restTurn: number;
}): CaseCup {
  const {words, geometry, scene, reducedMotion, restTurn} = options;
  const metal = createCupMaterial(drawEngraving(words, SHELF_PIXELS));
  const turnMatrix = new Matrix3();
  metal.uniforms.uTurn.value = turnMatrix;
  const lights = metal.uniforms.uLights.value as Vector4;
  const cup = new Mesh(geometry, metal);
  cup.rotation.order = 'XYZ';
  // held up, it stands before everything on the shelves
  cup.onBeforeRender = (renderer) => {
    if (cup.renderOrder > 2) renderer.clearDepth();
  };
  const shadowInk = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    vertexShader: `varying vec2 vAt;void main(){vAt=position.xy*2.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `precision highp float;varying vec2 vAt;uniform float uDark;uniform vec3 uShade;void main(){float a=smoothstep(1.,.25,length(vAt))*uDark;gl_FragColor=vec4(uShade,a);}`,
    uniforms: {uDark: {value: 0}, uShade: {value: new Color().setStyle(cssColor('--color-seam'), 'srgb-linear')}},
  });
  const shadow = new Mesh(new PlaneGeometry(1, 1), shadowInk);
  scene.add(shadow, cup);

  const held = spring();
  const dim = spring();
  let lit = reducedMotion ? LIGHT_SECONDS : -options.wait;
  let isLarge = false;
  let turned = 0;
  let spin = 0;
  let isHandled = false;
  /** seconds it is still held as it arrived, while its picture fades over it */
  let pause = 0;

  function draw(large: boolean) {
    if (isLarge === large) return;
    isLarge = large;
    setEngraving(metal, drawEngraving(words, large ? HELD_PIXELS : SHELF_PIXELS));
  }

  return {
    held,
    dim,
    hold(isHeld) {
      held.goal = isHeld ? 1 : 0;
      if (isHeld) draw(true);
    },
    expect: () => void (cup.visible = shadow.visible = false),
    arrive(turn) {
      cup.visible = shadow.visible = true;
      draw(true);
      held.value = 1;
      held.speed = 0;
      // the nearest whole turn: it must not unwind every one a finger gave it
      turned = Math.atan2(Math.sin(turn), Math.cos(turn));
      lit = LIGHT_SECONDS;
      pause = ARRIVAL_PAUSE;
    },
    turnBy(pixels) {
      isHandled = true;
      spin = 0;
      turned += pixels / PIXELS_A_RADIAN;
    },
    release(speed) {
      isHandled = false;
      spin = reducedMotion ? 0 : Math.min(MAX_SPIN, Math.max(-MAX_SPIN, (speed * 1000) / PIXELS_A_RADIAN));
    },
    frame(seconds, place, width, height, lightX) {
      pause = Math.max(0, pause - seconds);
      let isMoving = pause > 0 || settle(held, seconds, reducedMotion, 95, 16.5);
      if (settle(dim, seconds, reducedMotion)) isMoving = true;
      if (!isMoving && !held.goal) {
        draw(false);
        turned = spin = 0;
      }
      if (lit < LIGHT_SECONDS) {
        lit += seconds;
        isMoving = true;
      }
      if (!isHandled && spin) {
        turned += spin * seconds;
        spin *= Math.exp(-seconds * 1.7);
        if (Math.abs(spin) < 0.02) spin = 0;
        isMoving = true;
      }
      const lift = held.value;
      const share = Math.min(1, Math.max(0, lift));
      const across = place.width + (HELD.width - place.width) * lift;
      const scale = across / OUTLINES.champion.width;
      const x = place.x + (width / 2 - place.x) * lift - width / 2;
      const y = height / 2 - (place.y + (HELD.middle - place.y) * lift);
      cup.scale.setScalar(scale);
      cup.position.set(x, y, 0);
      // once round on its way up, and once on its way back
      cup.rotation.set(PITCH, restTurn * (1 - lift) + turned * share - (1 - share) * Math.PI * 2, 0);
      cup.renderOrder = lift > 0.01 ? 20 : 2;
      cup.updateMatrixWorld();
      turnMatrix.setFromMatrix4(cup.matrixWorld).multiplyScalar(1 / scale);
      const on = Math.min(1, Math.max(0, lit / LIGHT_SECONDS));
      const bright = on * (1 - dim.value * 0.94);
      lights.set(bright, bright, bright, bright);
      metal.uniforms.uSway.value = lightX * 1.1 + (1 - on) * 1.6 + turned * 0.05;
      shadow.position.set(x, y + (FOOT_Y + 1) * scale, -60 * scale);
      shadow.scale.set(150 * scale, 20 * scale, 1);
      shadow.renderOrder = cup.renderOrder - 1;
      shadowInk.uniforms.uDark.value = 0.75 * (1 - share) * on;
      return isMoving;
    },
    dispose() {
      metal.uniforms.uWords.value.dispose();
      metal.dispose();
      shadow.geometry.dispose();
      shadowInk.dispose();
    },
  };
}

/* The house pays: chips come across to my side of the counter, at the foot of the results. It lies over the whole screen
   and is clear where nothing is drawn, so chips fall past the real ticket. An event first turns the screen into the big
   board: flaps fall into being from where the stamp hit, post what happened, let the chips burst out, and are gone. When
   the next result comes, the chips are raked in, off the near edge. Sleeps between payouts. */
import {
  DirectionalLight,
  HemisphereLight,
  Mesh,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene as ThreeScene,
  ShadowMaterial,
} from 'three';
import type {SceneFactory} from '../../kit/stage/scene.ts';
import {createThreeRenderer} from '../../kit/stage/three.ts';
import type {WinSize} from '../../model/winSize.ts';
import {createChipMeshes} from './betChips.ts';
import {seededRandom} from './chipToss.ts';
import {cssColor} from './colors.ts';
import {createFlapWall, FLAP_SIZE, NO_FLAP, WALL_COLUMNS} from './flapWall.ts';
import {createFrameBudget} from './frameBudget.ts';
import {createPour, MOST_CHIPS, type Pour} from './payoutPour.ts';
import {BURST_AFTER_MS, COUNTER_SHARE, WALL_STANDS_MS} from './payoutTiming.ts';
import type {SceneLink} from './sceneLink.ts';
import {eventPicture} from './wallPicture.ts';

export interface Payout {
  /** the stake and the winnings */
  chips: number;
  size: WinSize;
  /** an event's two lines */
  words: [headline: string, under: string] | null;
  /** seen before: the chips are simply there */
  isStill: boolean;
  /** in pixels from the canvas's top: clear of what stands there, the ticket's upper edge, and where its stamp hit */
  clearTop: number;
  ledge: number;
  stamp: {x: number; y: number};
}
export interface PayoutValues {
  /** null: whatever lies on the counter is raked in */
  payout: Payout | null;
  /** run what is left of it quickly */
  isHurried: boolean;
  /** pixels at the foot the button takes */
  coveredBottom: number;
}

const FIELD_OF_VIEW = 50;
const CAMERA_HEIGHT = 11;
/** the wall's width in view */
const VIEW_WIDTH = WALL_COLUMNS * FLAP_SIZE - 0.3;
const HURRY = 7;
const RAKE = {pull: 105, seconds: 0.55, lag: 0.03};
/** seconds for the wall's wave to cross one unit */
const WALL_SPREAD = {in: 0.044, out: 0.034};
const SHAKE = {size: 0.34, fadePerSecond: 5.5};
/** words stay over the heap, in rows of flaps from the counter */
const LOWEST_WORD_ROW = 10;

export const payoutScene =
  (link: SceneLink<PayoutValues>): SceneFactory =>
  async (context) => {
    const three = await createThreeRenderer(context, {transparent: true});
    const {renderer} = three;
    renderer.toneMapping = NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    const scene = new ThreeScene();
    const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 90);
    scene.add(new HemisphereLight(cssColor('--color-text'), cssColor('--color-surface-raised'), 2));
    const sun = new DirectionalLight(cssColor('--color-lamp'), 2.3);
    sun.position.set(-5, 14, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, {left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 34});
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    const floor = new Mesh(new PlaneGeometry(40, 24), new ShadowMaterial({opacity: 0.42}));
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = 12;
    floor.receiveShadow = true;
    scene.add(floor);
    const chipMeshes = await createChipMeshes(scene, MOST_CHIPS);

    let unitsPerPixel = 1;
    let footPixels = 0;
    /** square on to the page, slid so the counter's far edge stands over the button: a pixel is the same everywhere on it */
    function aim() {
      const {width, height} = context;
      camera.aspect = width / height;
      const tangent = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
      const distance = VIEW_WIDTH / 2 / (tangent * camera.aspect);
      unitsPerPixel = VIEW_WIDTH / width;
      footPixels = link.values.coveredBottom + COUNTER_SHARE * width;
      const middle = (height / 2 - footPixels) * unitsPerPixel;
      camera.position.set(0, CAMERA_HEIGHT, distance);
      camera.setViewOffset(width, height, 0, (CAMERA_HEIGHT - middle) / unitsPerPixel, width, height);
      camera.updateProjectionMatrix();
    }
    const heightAt = (pixelsFromTop: number) => (context.height - footPixels - pixelsFromTop) * unitsPerPixel;

    let wall: ReturnType<typeof createFlapWall> | null = null;
    let rows = 0;
    /** made for the first event: most results never need it */
    function wallFor(viewTop: number) {
      const needed = Math.ceil(viewTop / FLAP_SIZE) + 1;
      if (wall && rows >= needed) return wall;
      if (wall) scene.remove(wall.mesh);
      wall?.dispose();
      rows = needed;
      wall = createFlapWall(rows, seededRandom(11), {comesAndGoes: true});
      if (budget.quality !== 'full') wall.uniforms.glint.value = 0;
      scene.add(wall.mesh);
      return wall;
    }

    const budget = createFrameBudget((quality) => {
      if (quality === 'lighter') {
        sun.shadow.mapSize.set(512, 512);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
        if (wall) wall.uniforms.glint.value = 0;
      } else sun.castShadow = renderer.shadowMap.autoUpdate = false;
    });

    let shown: Payout | null = null;
    let pour: Pour | null = null;
    let seconds = 0;
    let endsAt = 0;
    let shake = 0;
    let hasBurst = false;
    let isWallUp = false;
    /** seconds since the rake took hold; null: nothing is being raked in */
    let raked: number | null = null;

    function start(payout: Payout) {
      const top = heightAt(0);
      const highest = heightAt(payout.clearTop);
      const burst = {x: 0, y: (LOWEST_WORD_ROW * FLAP_SIZE + highest) / 2};
      const place = {top, halfWidth: VIEW_WIDTH / 2, ledge: heightAt(payout.ledge), burst};
      pour = createPour(payout.chips, payout.size, place, seededRandom(payout.chips));
      raked = null;
      seconds = payout.isStill ? Infinity : 0;
      hasBurst = isWallUp = false;
      endsAt = pour.settledAt;
      if (!payout.words || payout.isStill || context.reducedMotion) return;
      const flaps = wallFor(top);
      const picture = eventPicture(payout.words, rows, LOWEST_WORD_ROW, Math.floor(highest / FLAP_SIZE));
      flaps.uniforms.time.value = 0;
      flaps.post(picture, payout.stamp.x * unitsPerPixel - VIEW_WIDTH / 2, heightAt(payout.stamp.y), {
        spread: WALL_SPREAD.in,
      });
      isWallUp = true;
      // until its last flap has gone
      endsAt = Math.max(endsAt, WALL_STANDS_MS / 1000 + 1.5);
    }
    function follow({payout}: PayoutValues) {
      if (payout !== shown) {
        shown = payout;
        if (payout) start(payout);
        else if (pour) {
          raked = 0;
          wall?.show(new Uint8Array(rows * WALL_COLUMNS).fill(NO_FLAP));
        }
      }
      context.invalidate();
    }

    /** the wall's own turns on the payout's clock */
    function moveWall(step: number) {
      if (!wall) return;
      wall.uniforms.time.value += step;
      if (isWallUp && seconds >= WALL_STANDS_MS / 1000) {
        isWallUp = false;
        wall.uniforms.time.value = 0;
        wall.post(new Uint8Array(rows * WALL_COLUMNS).fill(NO_FLAP), 0, heightAt(0), {spread: WALL_SPREAD.out});
      }
      if (shown?.words && !hasBurst && seconds >= BURST_AFTER_MS / 1000 && seconds < Infinity) {
        hasBurst = true;
        shake = SHAKE.size;
        const middle = (LOWEST_WORD_ROW * FLAP_SIZE + heightAt(shown.clearTop)) / 2;
        for (let blow = 0; blow < 9; blow++)
          wall.strike(((blow % 3) - 1) * 3.6, middle + (Math.floor(blow / 3) - 1) * 2.6, 1.1);
      }
    }
    /** pulled toward me and off the near edge, the nearest first; false once the last one is gone */
    function rakeIn(chips: Pour, step: number): boolean {
      raked = (raked ?? 0) + step;
      const lying = chips.at(Infinity);
      for (const {position} of lying) {
        const since = Math.max(0, raked - (6 - position.z) * RAKE.lag);
        position.z += (RAKE.pull / 2) * since * since;
      }
      return raked < RAKE.seconds;
    }

    link.listen((values) => {
      aim();
      follow(values);
    });
    aim();
    follow(link.values);

    return {
      resize(latest) {
        three.fit(latest);
        aim();
      },
      frame(_time, delta) {
        const step = (delta / 1000) * (link.values.isHurried ? HURRY : 1);
        let isMoving = false;
        if (pour && raked !== null) {
          isMoving = !context.reducedMotion && rakeIn(pour, step);
          if (!isMoving) pour = raked = null;
        } else if (pour) {
          seconds = context.reducedMotion ? Infinity : seconds + step;
          moveWall(step);
          isMoving = seconds < endsAt;
        }
        shake = isMoving ? shake * Math.exp(-step * SHAKE.fadePerSecond) : 0;
        camera.position.x = Math.sin(seconds * 71) * shake || 0;
        camera.position.y = CAMERA_HEIGHT + (Math.sin(seconds * 93) * shake || 0);
        if (isMoving) budget.measure(delta);
        chipMeshes.draw(pour ? (raked === null ? pour.at(seconds) : pour.bodies) : []);
        renderer.render(scene, camera);
        return isMoving;
      },
      dispose() {
        link.listen(null);
        wall?.dispose();
        chipMeshes.dispose();
        floor.geometry.dispose();
        floor.material.dispose();
        sun.shadow.map?.dispose();
        three.dispose();
      },
    };
  };

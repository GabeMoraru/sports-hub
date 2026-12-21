/* All in: every chip I had flies at a wall of flaps, and the wall answers from where the first one hits, turning to
   ALL IN and the amount while the chips fall into a pile at its foot. Plays once, about four seconds, then sleeps.
   The words and the pile are composed between the top of the screen and `coveredBottom`, where the ticket goes. */
import {
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene as ThreeScene,
  ShadowMaterial,
} from 'three';
import type {SceneFactory} from '../../kit/stage/scene.ts';
import {createThreeRenderer} from '../../kit/stage/three.ts';
import {createChipMeshes} from './betChips.ts';
import {createChipToss} from './chipToss.ts';
import {cssColor} from './colors.ts';
import {createFlapWall, FLAP_SIZE, WALL_COLUMNS, WALL_SETTLED_SECONDS} from './flapWall.ts';
import {createFrameBudget} from './frameBudget.ts';
import {wordsPicture} from './wallPicture.ts';

export interface BigBoardValues {
  chips: number;
  /** px at the top nothing readable goes in, and px at the foot the ticket will cover */
  clearTop: number;
  coveredBottom: number;
  /** the wall has turned: time for the ticket */
  onPosted: () => void;
}

const FIELD_OF_VIEW = 50;
const CAMERA_HEIGHT = 11;
/** px between the wall's foot and the ticket, for the pile */
const PILE_PIXELS = 116;
/** words stay above the pile, in rows of flaps from the floor */
const LOWEST_WORD_ROW = 9;
const POSTED_SECONDS = 1.7;
const SHAKE = {size: 0.26, fadePerSecond: 6.5};

/** the same dice every time: a throw composed once */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export const bigBoardScene =
  (values: BigBoardValues): SceneFactory =>
  async (context) => {
    const three = createThreeRenderer(context, {transparent: true});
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
    const floor = new Mesh(new PlaneGeometry(40, 24), new ShadowMaterial({opacity: 0.4}));
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = 12;
    floor.receiveShadow = true;
    scene.add(floor);

    /** aims at the wall square on, slid up so its foot stands above the ticket; returns the wall in view, in units */
    function aim() {
      const {width, height} = context;
      camera.aspect = width / height;
      const wallWidth = WALL_COLUMNS * FLAP_SIZE - 0.3;
      const tangent = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
      const distance = wallWidth / 2 / (tangent * camera.aspect);
      const unitsPerPixel = (2 * distance * tangent) / height;
      const footPixels = values.coveredBottom + PILE_PIXELS;
      const middle = (height / 2 - footPixels) * unitsPerPixel;
      camera.position.set(0, CAMERA_HEIGHT, distance);
      camera.setViewOffset(width, height, 0, (CAMERA_HEIGHT - middle) / unitsPerPixel, width, height);
      camera.updateProjectionMatrix();
      return {
        top: (height - footPixels) * unitsPerPixel,
        clearTop: (height - footPixels - values.clearTop) * unitsPerPixel,
      };
    }

    const random = seeded(7);
    const view = aim();
    // a little spare, in case the screen grows
    const rows = Math.max(20, Math.ceil(view.top / FLAP_SIZE) + 6);
    const wall = createFlapWall(rows, random);
    scene.add(wall.mesh);
    const backing = new Mesh(
      new PlaneGeometry(WALL_COLUMNS * FLAP_SIZE, rows * FLAP_SIZE),
      new MeshBasicMaterial({color: cssColor('--color-seam')}),
    );
    backing.position.set(0, (rows * FLAP_SIZE) / 2, -0.15);
    scene.add(backing);
    const chipMeshes = await createChipMeshes(scene, 60);
    const highestRow = Math.floor(view.clearTop / FLAP_SIZE);
    const picture = wordsPicture(values.chips, rows, LOWEST_WORD_ROW, highestRow);
    const toss = createChipToss(values.chips, view.clearTop * 0.75, random);

    const budget = createFrameBudget((quality) => {
      if (quality === 'lighter') {
        sun.shadow.mapSize.set(512, 512);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
        wall.uniforms.glint.value = 0;
      } else sun.castShadow = renderer.shadowMap.autoUpdate = false;
    });

    let seconds = 0;
    let shake = 0;
    let isPosted = false;
    const post = () => {
      if (isPosted) return;
      isPosted = true;
      values.onPosted();
    };
    let isStruck = false;
    function strike(x: number, y: number, force: number) {
      if (!isStruck) {
        isStruck = true;
        shake = SHAKE.size;
        wall.uniforms.time.value = 0;
        wall.post(picture, x, y);
      }
      wall.strike(x, y, force);
    }
    const endsAt = Math.max(toss.settledAt, toss.firstHitAt + WALL_SETTLED_SECONDS);

    return {
      resize(latest) {
        three.fit(latest);
        aim();
      },
      frame(_time, delta) {
        if (context.reducedMotion) {
          wall.show(picture);
          toss.settle();
          seconds = endsAt;
          post();
        } else {
          const step = Math.min(delta, 50) / 1000;
          seconds += step;
          wall.uniforms.time.value += step;
          toss.move(seconds, strike);
          shake *= Math.exp(-step * SHAKE.fadePerSecond);
          camera.position.x = Math.sin(seconds * 71) * shake;
          camera.position.y = CAMERA_HEIGHT + Math.sin(seconds * 93) * shake;
          if (seconds > toss.firstHitAt + POSTED_SECONDS) post();
          budget.measure(delta);
        }
        chipMeshes.draw(toss.bodies);
        renderer.render(scene, camera);
        return seconds < endsAt;
      },
      dispose() {
        wall.dispose();
        chipMeshes.dispose();
        for (const mesh of [floor, backing]) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
        sun.shadow.map?.dispose();
        three.dispose();
      },
    };
  };

/** the moment on its own, for a look without the app around it */
export default bigBoardScene({chips: 1000, clearTop: 82, coveredBottom: 330, onPosted: () => {}});

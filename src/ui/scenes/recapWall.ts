/* The week's recap on a wall of thousands of split flaps that fills the screen, in one draw call. Each beat spreads from
   the finger that asked for it, then plays its own few pictures (parts/recap/beatPictures.ts) and comes to rest; the
   next one interrupts it wherever it is. Asleep between beats. */
import {Mesh, MeshBasicMaterial, NoToneMapping, PerspectiveCamera, PlaneGeometry, Scene as ThreeScene} from 'three';
import type {SceneFactory} from '../../kit/stage/scene.ts';
import {createThreeRenderer} from '../../kit/stage/three.ts';
import {framesFor, type Telling, type WallFrame, type WallSpace} from '../parts/recap/beatPictures.ts';
import {fontsForFlaps} from '../parts/recap/flapGrid.ts';
import {cssColor} from './colors.ts';
import {createFlapWall, FLAP_SIZE, WALL_COLUMNS} from './flapWall.ts';
import type {SceneLink} from './sceneLink.ts';

export interface RecapWallValues {
  telling: Telling;
  /** where it was asked for, in px; null: the middle */
  tappedAt: {x: number; y: number} | null;
  /** px at the top and at the foot that something else covers */
  covered: {top: number; bottom: number};
  /** the wall has come to the beat's last picture: time to say it */
  ontold: () => void;
}

const FIELD_OF_VIEW = 40;
const SHAKE = {size: 0.13, fadePerSecond: 7};
/** the camera steps back a little as a beat begins, and comes to rest */
const STEP_BACK = {size: 0.055, fadePerSecond: 2.6};
const REST_SECONDS = 1.9;
const GLINT_SECONDS = 1.1;
/** the flaps have mostly landed */
const TOLD_AFTER_SECONDS = 0.55;
/** and a beat of one picture has crossed the wall */
const SHORTEST_WAIT_SECONDS = 1.3;
/** then the clock starts over with the next beat, before the shader's numbers get coarse */
const LONGEST_SECONDS = 600;

export const recapWallScene =
  (link: SceneLink<RecapWallValues>): SceneFactory =>
  async (context) => {
    await fontsForFlaps();
    const three = await createThreeRenderer(context, {transparent: true});
    const {renderer} = three;
    renderer.toneMapping = NoToneMapping;
    const scene = new ThreeScene();
    const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 90);
    const tangent = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
    const backing = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({color: cssColor('--color-seam')}));
    backing.position.z = -0.15;
    scene.add(backing);

    let wall: ReturnType<typeof createFlapWall> | null = null;
    let rows = 0;
    let unitsPerPixel = 1;
    let distance = 10;
    let seconds = 0;
    let beatStart = 0;
    let endsAt = 0;
    let lastAt = 0;
    let waiting: WallFrame[] = [];
    let isTold = false;
    let shake = 0;
    let stepBack = 0;

    /** the wall's rows and its scale for this screen; true when it had to be built again */
    function fitWall(): boolean {
      const {width, height} = context;
      camera.aspect = width / height;
      const wide = WALL_COLUMNS * FLAP_SIZE - 0.2;
      unitsPerPixel = wide / width;
      distance = wide / 2 / (tangent * camera.aspect);
      camera.updateProjectionMatrix();
      const needed = Math.ceil((height * unitsPerPixel) / FLAP_SIZE) + 2;
      if (needed === rows) return false;
      rows = needed;
      if (wall) {
        scene.remove(wall.mesh);
        wall.dispose();
      }
      wall = createFlapWall(rows, Math.random);
      // the wall stands on the floor: hang it with its top at the top of the screen, a row to spare
      wall.mesh.position.y = 0;
      scene.add(wall.mesh);
      backing.scale.set(WALL_COLUMNS * FLAP_SIZE, rows * FLAP_SIZE, 1);
      backing.position.y = (rows * FLAP_SIZE) / 2;
      return true;
    }
    const wallTop = () => rows * FLAP_SIZE;
    const space = (): WallSpace => {
      const {covered} = link.values;
      const rowAt = (px: number) => (px * unitsPerPixel) / FLAP_SIZE;
      return {
        rows,
        top: Math.ceil(rowAt(covered.top)) + 1,
        bottom: Math.floor(rowAt(context.height - covered.bottom)) - 1,
      };
    };

    const framesNow = () => framesFor(link.values.telling.beat, link.values.telling.recap, space());

    function showFrame(frame: WallFrame, isFirst: boolean) {
      if (!wall) return;
      const tapped = link.values.tappedAt ?? {x: context.width / 2, y: context.height / 3};
      const [x, y] = frame.from
        ? [(frame.from[0] - (WALL_COLUMNS - 1) / 2) * FLAP_SIZE, wallTop() - (frame.from[1] + 0.5) * FLAP_SIZE]
        : [(tapped.x - context.width / 2) * unitsPerPixel, wallTop() - tapped.y * unitsPerPixel];
      wall.post(frame.picture, x, y, {startsAt: seconds, isChangeOnly: !isFirst});
      if (isFirst) wall.strike(x, y, 0.9);
      if (frame.force) {
        wall.strike(x, y, frame.force);
        shake = Math.max(shake, SHAKE.size * frame.force);
      }
    }
    function rest() {
      const frames = framesNow();
      wall?.show(frames.at(-1)!.picture);
      waiting = [];
      endsAt = seconds;
      link.values.ontold();
    }
    function begin() {
      if (context.reducedMotion) return rest();
      if (seconds > LONGEST_SECONDS) seconds = 0;
      const frames = framesNow();
      beatStart = seconds;
      waiting = frames.slice(1);
      isTold = false;
      stepBack = STEP_BACK.size;
      if (wall) wall.uniforms.time.value = seconds;
      showFrame(frames[0], true);
      lastAt = beatStart + frames.at(-1)!.at;
      endsAt = lastAt + REST_SECONDS + GLINT_SECONDS;
      // once the last picture is up, a light runs over it
      if (wall) wall.uniforms.glintAt.value = lastAt + REST_SECONDS - 0.6;
    }

    fitWall();
    begin();
    link.listen(() => {
      begin();
      context.invalidate();
    });

    // the shaders are compiled beside the page, not in the first frame
    await renderer.compileAsync(scene, camera);
    return {
      resize(latest) {
        three.fit(latest);
        if (fitWall()) rest();
      },
      frame(_time, delta) {
        if (!wall) return false;
        const step = Math.min(delta, 50) / 1000;
        seconds += step;
        wall.uniforms.time.value = seconds;
        while (waiting.length && seconds - beatStart >= waiting[0].at) showFrame(waiting.shift()!, false);
        if (
          !isTold &&
          !waiting.length &&
          seconds > Math.max(lastAt + TOLD_AFTER_SECONDS, beatStart + SHORTEST_WAIT_SECONDS)
        ) {
          isTold = true;
          link.values.ontold();
        }
        shake *= Math.exp(-step * SHAKE.fadePerSecond);
        stepBack *= Math.exp(-step * STEP_BACK.fadePerSecond);
        const middle = wallTop() - (context.height / 2) * unitsPerPixel;
        // closer, never further: past its edges there is no wall
        camera.position.set(
          Math.sin(seconds * 71) * shake * 0.5,
          middle + Math.sin(seconds * 93) * shake * 0.5,
          distance * (1 - stepBack - Math.min(0.02, shake * 0.1)),
        );
        renderer.render(scene, camera);
        return seconds < endsAt;
      },
      dispose() {
        link.listen(null);
        wall?.dispose();
        backing.geometry.dispose();
        backing.material.dispose();
        three.dispose();
      },
    };
  };

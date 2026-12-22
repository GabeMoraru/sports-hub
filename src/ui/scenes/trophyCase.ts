/* The trophy case: the season ticket, every trophy earned and the past seasons under them, as pressed foil on one canvas. It draws only while
   something moves: the light (a finger, the phone's tilt, the page scrolling by), the foil being pressed on when the
   case first shows, or a piece picked up. Reduced motion: the finished pieces under a light that stays put. */
import {Group, Mesh, PerspectiveCamera, PlaneGeometry, Scene as ThreeScene, Vector2} from 'three';
import type {SceneContext, SceneModule} from '../../kit/stage/scene.ts';
import {createThreeRenderer} from '../../kit/stage/three.ts';
import {drawShards, drawTrophy, loadTrophyFonts, type TrophyPiece} from './trophyArt.ts';
import {CAMERA_Z, createFoil, SHADOW_SPREAD, shardTexture, type Foil} from './trophyFoil.ts';
import {HELD, layoutCase, OUTLINES, type CaseCounts, type Place} from './trophyShapes.ts';

/** what the page around the case tells it */
export interface CaseControls {
  /** picks a piece up, or puts it back (null) */
  hold(id: string | null): void;
  /** a finger or the phone's tilt, -1 to 1 each way */
  lean(x: number, y: number): void;
  /** where the case is on the screen, -1 (leaving at the top) to 1 (arriving at the foot) */
  scrollTo(share: number): void;
}
export interface CasePiece extends TrophyPiece {
  /** its place on the shelves; null for the season ticket */
  place: number | null;
}

interface Spring {
  value: number;
  speed: number;
  goal: number;
}
const spring = (value = 0): Spring => ({value, speed: 0, goal: value});
const STEP_SECONDS = 1 / 120;

const REST_LIGHT = {x: 0.1, y: 0.04};
const PRESS_SECONDS = 0.8;
const PRESS_EVERY_SECONDS = 0.11;
/** how thick the board is, in px, and how many cuts of it are drawn */
const EDGE_CUTS = [-1.4, -2.8, -4.2];
const LIFT = 150;

interface Standing {
  piece: CasePiece;
  foil: Foil;
  card: Group;
  shadow: Mesh;
  /** 0 on its shelf, 1 held up */
  held: Spring;
  dim: Spring;
  /** its art is drawn for being held up; on its shelf it takes a fifth of that */
  isDrawnLarge: boolean;
  /** seconds of being pressed; the whole of it is PRESS_SECONDS */
  pressed: number;
  /** no two pieces stand quite the same, so the light never crosses them all at once */
  restTurn: number;
}

export function trophyCase(
  pieces: readonly CasePiece[],
  counts: CaseCounts,
  connect: (controls: CaseControls) => void,
): SceneModule {
  return {default: (context) => createCase(context, pieces, counts, connect)};
}

async function createCase(
  context: SceneContext,
  pieces: readonly CasePiece[],
  counts: CaseCounts,
  connect: (controls: CaseControls) => void,
) {
  const {renderer, fit, dispose: disposeRenderer} = createThreeRenderer(context);
  const scene = new ThreeScene();
  const camera = new PerspectiveCamera(30, 1, 300, 1700);
  camera.position.z = CAMERA_Z;
  const light = {value: new Vector2(REST_LIGHT.x, REST_LIGHT.y)};
  const square = new PlaneGeometry(1, 1);
  const standings: Standing[] = [];
  const [leanX, leanY] = [spring(), spring()];
  const lightX = spring(REST_LIGHT.x);
  let scrollShare = 0;
  let heldId: string | null = null;
  let layout = layoutCase(context.width, counts);
  let isDisposed = false;
  // the full ratio: the stage lowers its own while frames run slow
  const {pixelRatio} = context;
  const placeOf = (piece: CasePiece): Place => (piece.place === null ? layout.ticket : layout.places[piece.place]);
  const artOf = (piece: CasePiece, isLarge: boolean) =>
    drawTrophy(piece, Math.round(Math.max(placeOf(piece).width, isLarge ? HELD.width : 0) * pixelRatio));

  await loadTrophyFonts();
  const shards = shardTexture(drawShards());

  function stand(piece: CasePiece, index: number) {
    const foil = createFoil(artOf(piece, false), OUTLINES[piece.shape].width, piece.finish, light, shards);
    const card = new Group();
    for (const depth of EDGE_CUTS.toReversed()) {
      const cut = new Mesh(square, foil.edge);
      cut.position.z = depth;
      card.add(cut);
    }
    card.add(new Mesh(square, foil.face));
    const shadow = new Mesh(square, foil.shadow);
    scene.add(shadow, card);
    standings.push({
      piece,
      foil,
      card,
      shadow,
      held: spring(),
      dim: spring(),
      isDrawnLarge: false,
      pressed: context.reducedMotion ? PRESS_SECONDS : -index * PRESS_EVERY_SECONDS,
      restTurn: piece.place === null ? 0 : (((piece.place * 5) % 7) - 3) * 0.022,
    });
  }

  function measure() {
    layout = layoutCase(context.width, counts);
    camera.fov = (2 * Math.atan(context.height / 2 / CAMERA_Z) * 180) / Math.PI;
    camera.aspect = context.width / context.height;
    camera.updateProjectionMatrix();
  }
  measure();

  /** moves a spring; true while it is still going */
  function settle(one: Spring, seconds: number, stiffness = 130, damping = 17): boolean {
    if (context.reducedMotion) {
      one.value = one.goal;
      return false;
    }
    for (let left = seconds; left > 0; left -= STEP_SECONDS) {
      const step = Math.min(left, STEP_SECONDS);
      one.speed += ((one.goal - one.value) * stiffness - one.speed * damping) * step;
      one.value += one.speed * step;
    }
    if (Math.abs(one.goal - one.value) > 0.001 || Math.abs(one.speed) > 0.005) return true;
    one.value = one.goal;
    one.speed = 0;
    return false;
  }

  const smooth = (share: number) => share * share * (3 - 2 * share);
  function pose(one: Standing) {
    const place = placeOf(one.piece);
    const {width: outlineWidth, height: outlineHeight} = OUTLINES[one.piece.shape];
    const lift = one.held.value;
    const heldScale = HELD.width / place.width;
    const width = place.width * (1 + (heldScale - 1) * lift);
    const height = (width * outlineHeight) / outlineWidth;
    const x = place.x + (context.width / 2 - place.x) * lift - context.width / 2;
    const y = context.height / 2 - (place.y + (HELD.middle - place.y) * lift);
    const z = Math.sin(Math.min(1, Math.max(0, lift)) * Math.PI) * LIFT;
    const give = 0.16 + 0.34 * lift;
    one.card.position.set(x, y, z);
    // it swings on its way up, so the foil goes past every light
    one.card.rotation.set(
      -leanY.value * give,
      one.restTurn * (1 - lift) + leanX.value * give + Math.sin(lift * Math.PI) * 0.9,
      0,
    );
    one.card.scale.set(width, height, 1);
    one.card.renderOrder = lift > 0.01 ? 2 : 0;
    one.card.children.forEach((child, index) => (child.renderOrder = (lift > 0.01 ? 20 : 2) + index));
    one.shadow.renderOrder = lift > 0.01 ? 19 : 1;
    one.shadow.position.set(x + 3 + lift * 6, y - 6 - lift * 16, z - 8);
    one.shadow.scale.set(width * SHADOW_SPREAD, height * SHADOW_SPREAD, 1);
    const {uSize, uSweep, uDim} = one.foil.face.uniforms;
    // the pattern keeps its size on the shelf: held up, it grows with the piece
    (uSize.value as Vector2).set(place.width, (place.width * outlineHeight) / outlineWidth);
    uSweep.value = smooth(Math.min(1, Math.max(0, one.pressed / PRESS_SECONDS)));
    uDim.value = one.dim.value;
  }

  // the pieces arrive one a frame, so opening the screen never stalls on drawing them all
  void (async () => {
    for (const [index, piece] of pieces.entries()) {
      if (isDisposed) return;
      stand(piece, index);
      hold(heldId);
      context.invalidate();
      await new Promise(requestAnimationFrame);
    }
  })();

  function drawFor(one: Standing, isLarge: boolean) {
    if (one.isDrawnLarge === isLarge || placeOf(one.piece).width >= HELD.width) return;
    one.isDrawnLarge = isLarge;
    one.foil.setArt(artOf(one.piece, isLarge));
  }
  function hold(id: string | null) {
    heldId = id;
    for (const one of standings) {
      one.held.goal = one.piece.id === id ? 1 : 0;
      one.dim.goal = id !== null && one.piece.id !== id ? 1 : 0;
      if (one.held.goal) drawFor(one, true);
    }
    context.invalidate();
  }
  connect({
    hold,
    lean(x, y) {
      if (context.reducedMotion) return;
      leanX.goal = Math.min(1, Math.max(-1, x));
      leanY.goal = Math.min(1, Math.max(-1, y));
      context.invalidate();
    },
    scrollTo(share) {
      if (context.reducedMotion || Math.abs(share - scrollShare) < 0.002) return;
      scrollShare = share;
      context.invalidate();
    },
  });

  return {
    resize(latest: SceneContext) {
      fit(latest);
      measure();
    },
    frame(_time: number, delta: number) {
      const seconds = delta / 1000;
      let isMoving = false;
      lightX.goal = REST_LIGHT.x + leanX.goal * 0.62 + scrollShare * 0.7;
      for (const one of [leanX, leanY, lightX]) if (settle(one, seconds, 90, 16)) isMoving = true;
      light.value.set(lightX.value, REST_LIGHT.y + leanY.value * 0.4);
      for (const one of standings) {
        if (one.pressed < PRESS_SECONDS) {
          one.pressed += seconds;
          isMoving = true;
        }
        if (settle(one.held, seconds)) isMoving = true;
        else if (!one.held.goal) drawFor(one, false);
        if (settle(one.dim, seconds)) isMoving = true;
        pose(one);
      }
      renderer.render(scene, camera);
      return isMoving;
    },
    dispose() {
      isDisposed = true;
      for (const one of standings) one.foil.dispose();
      shards.dispose();
      square.dispose();
      disposeRenderer();
    },
  };
}

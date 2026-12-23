/* The trophy case: the season ticket, every trophy earned and the past seasons under them, as pressed foil on one canvas,
   but for a season's cup, which is the solid one the crowning engraved (caseCup.ts). It draws only while
   something moves: the light (a finger, the phone's tilt, the page scrolling by), the foil being pressed on when the
   case first shows, or a piece picked up. Reduced motion: the finished pieces under a light that stays put. */
import {Group, Mesh, PerspectiveCamera, PlaneGeometry, Scene as ThreeScene, Vector2} from 'three';
import type {SceneContext, SceneModule} from '../../kit/stage/scene.ts';
import {createThreeRenderer, nextTask} from '../../kit/stage/three.ts';
import {createCaseCup, type CaseCup} from './caseCup.ts';
import {loadEngravingFonts, type CupWords} from './cupEngraving.ts';
import {createCupGeometry, SHELF_DETAIL} from './cupShape.ts';
import {settle as settleSpring, spring, type Spring} from './springs.ts';
import {drawShards, drawTrophy, loadTrophyFonts, type TrophyPiece} from './trophyArt.ts';
import {CAMERA_Z, createFoil, SHADOW_SPREAD, shardTexture, type Foil} from './trophyFoil.ts';
import {HELD, layoutCase, type CaseCounts, type Place} from './caseLayout.ts';
import {OUTLINES} from './trophyShapes.ts';

/** what the page around the case tells it */
export interface CaseControls {
  /** picks a piece up, or puts it back (null) */
  hold(id: string | null): void;
  /** a finger or the phone's tilt, -1 to 1 each way */
  lean(x: number, y: number): void;
  /** where the case is on the screen, -1 (leaving at the top) to 1 (arriving at the foot) */
  scrollTo(share: number): void;
  /** a finger turns the cup that is held up: px across, then its speed as it lets go, px a millisecond */
  turnBy(pixels: number): void;
  release(speed: number): void;
  /** a cup is on its way from the crowning: its place is empty until `arrive` */
  expect(id: string): void;
  /** a cup comes from the crowning, held up and turned as it was, and goes to its shelf */
  arrive(id: string, turn: number): void;
}
export interface CasePiece extends TrophyPiece {
  /** its place on the shelves; null for the season ticket */
  place: number | null;
  /** a season won: the cup, with what is engraved on it */
  cup?: CupWords;
}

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
  const {renderer, fit, dispose: disposeRenderer} = await createThreeRenderer(context);
  const scene = new ThreeScene();
  const camera = new PerspectiveCamera(30, 1, 300, 1700);
  camera.position.z = CAMERA_Z;
  const light = {value: new Vector2(REST_LIGHT.x, REST_LIGHT.y)};
  const square = new PlaneGeometry(1, 1);
  const standings: Standing[] = [];
  const cups: {piece: CasePiece; cup: CaseCup}[] = [];
  const cupGeometry = pieces.some((piece) => piece.cup) ? createCupGeometry(SHELF_DETAIL) : null;
  const [leanX, leanY] = [spring(), spring()];
  const lightX = spring(REST_LIGHT.x);
  let scrollShare = 0;
  let heldId: string | null = null;
  let layout = layoutCase(context.width, counts);
  let isDisposed = false;
  /** `turn` null: still on its way */
  let arriving: {id: string; turn: number | null} | null = null;
  // the full ratio: the stage lowers its own while frames run slow
  const {pixelRatio} = context;
  const placeOf = (piece: CasePiece): Place => (piece.place === null ? layout.ticket : layout.places[piece.place]);
  const artOf = (piece: CasePiece, isLarge: boolean) =>
    drawTrophy(piece, Math.round(Math.max(placeOf(piece).width, isLarge ? HELD.width : 0) * pixelRatio));

  await Promise.all([loadTrophyFonts(), cupGeometry && loadEngravingFonts()]);
  const shards = shardTexture(drawShards());
  await nextTask();

  function stand(piece: CasePiece, index: number) {
    if (piece.cup && cupGeometry) {
      const {reducedMotion} = context;
      const wait = index * PRESS_EVERY_SECONDS;
      const restTurn = restTurnOf(piece) * 4;
      cups.push({
        piece,
        cup: createCaseCup({words: piece.cup, geometry: cupGeometry, scene, reducedMotion, wait, restTurn}),
      });
      if (arriving?.id === piece.id) receive();
      return;
    }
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
      restTurn: restTurnOf(piece),
    });
  }

  function measure() {
    layout = layoutCase(context.width, counts);
    camera.fov = (2 * Math.atan(context.height / 2 / CAMERA_Z) * 180) / Math.PI;
    camera.aspect = context.width / context.height;
    camera.updateProjectionMatrix();
  }
  measure();

  const settle = (one: Spring, seconds: number, stiffness?: number, damping?: number) =>
    settleSpring(one, seconds, context.reducedMotion, stiffness, damping);

  const restTurnOf = ({place}: CasePiece) => (place === null ? 0 : (((place * 5) % 7) - 3) * 0.022);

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
      // the first of them brings the shaders: compiled beside the page, not in its first frame
      if (index === 0) await renderer.compileAsync(scene, camera);
      context.invalidate();
      await new Promise(requestAnimationFrame);
    }
  })();

  function receive() {
    const cup = cups.find(({piece}) => piece.id === arriving?.id)?.cup;
    if (!cup || !arriving) return;
    if (arriving.turn === null) cup.expect();
    else cup.arrive(arriving.turn);
    context.invalidate();
  }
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
    for (const {piece, cup} of cups) {
      cup.hold(piece.id === id);
      cup.dim.goal = id !== null && piece.id !== id ? 1 : 0;
    }
    context.invalidate();
  }
  const cupInHand = () => cups.find(({piece}) => piece.id === heldId)?.cup;
  connect({
    hold,
    lean(x, y) {
      if (context.reducedMotion) return;
      leanX.goal = Math.min(1, Math.max(-1, x));
      leanY.goal = Math.min(1, Math.max(-1, y));
      context.invalidate();
    },
    turnBy(pixels) {
      cupInHand()?.turnBy(pixels);
      context.invalidate();
    },
    release(speed) {
      cupInHand()?.release(speed);
      context.invalidate();
    },
    arrive(id, turn) {
      arriving = {id, turn};
      receive();
    },
    expect(id) {
      arriving = {id, turn: null};
      receive();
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
      for (const {piece, cup} of cups)
        if (cup.frame(seconds, placeOf(piece), context.width, context.height, lightX.value)) isMoving = true;
      renderer.render(scene, camera);
      return isMoving;
    },
    dispose() {
      isDisposed = true;
      for (const one of standings) one.foil.dispose();
      for (const {cup} of cups) cup.dispose();
      cupGeometry?.dispose();
      shards.dispose();
      square.dispose();
      disposeRenderer();
    },
  };
}

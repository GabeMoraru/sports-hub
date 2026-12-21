/* The counter under the bet slip: my chips in stacks of 100, 25 and 5, and the line they cross to be bet. It draws
   what it is told (`CounterValues`) and moves each chip on a spring; the finger is the screen's (StakeLane.svelte).
   The ground is clear, so the screen's own enamel shows through and only shadows are drawn on it. */
import {
  CanvasTexture,
  DirectionalLight,
  Euler,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene as ThreeScene,
  ShadowMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type {SceneFactory} from '../../kit/stage/scene.ts';
import {createThreeRenderer} from '../../kit/stage/three.ts';
import {
  CHIP_HEIGHT,
  CHIP_RADIUS,
  CHIP_WORTHS,
  chipsToPush,
  createChipMeshes,
  rackFor,
  type ChipBody,
  type ChipWorth,
} from './betChips.ts';
import {cssColor} from './colors.ts';
import {createFrameBudget} from './frameBudget.ts';
import {createSceneLink, type SceneLink} from './sceneLink.ts';

export interface CounterValues {
  bankroll: number;
  stake: number;
}

const MOST_HUNDREDS = 33;
const CHIPS_PER_STACK = 11;
const STACK_GAP = CHIP_RADIUS * 2 + 0.18;
const RACK_Z = 1.75;
const BET_Z = -1.55;
const LINE_Z = 0.1;
/** the printed words: width on the counter, and width over height */
const WORDS_WIDTH = 2.4;
const WORDS_SHAPE = 4.8;
const HALF_DEPTH = 2.75;
const CAMERA_TILT = 0.92;
const FIELD_OF_VIEW = 24;
const SPRING = {stiffness: 210, damping: 23};
/** each chip up a stack follows a little later, so a stack leans into the push */
const LAG_PER_CHIP = 0.018;
const HOP = 0.85;
const SETTLED = 0.0015;

interface CounterChip extends ChipBody {
  /** 0 in the rack, 1 across the line */
  travel: number;
  speed: number;
  /** its number among chips of its worth; the first ones go first */
  order: number;
  turn: number;
  nudge: number;
}

export const counterScene =
  (link: SceneLink<CounterValues>): SceneFactory =>
  async (context) => {
    const three = createThreeRenderer(context, {transparent: true});
    const {renderer} = three;
    renderer.toneMapping = NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    const scene = new ThreeScene();
    const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 80);

    scene.add(new HemisphereLight(cssColor('--color-text'), cssColor('--color-surface-raised'), 2.1));
    const sun = new DirectionalLight(cssColor('--color-lamp'), 2.3);
    sun.position.set(-4, 11, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, {left: -6, right: 6, top: 5, bottom: -5, near: 1, far: 24});
    sun.shadow.radius = 4;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    const ground = new Mesh(new PlaneGeometry(30, 20), new ShadowMaterial({opacity: 0.42}));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const chipMeshes = await createChipMeshes(scene, MOST_HUNDREDS + 9);
    const line = new Mesh(new PlaneGeometry(40, 0.07), new MeshBasicMaterial({color: cssColor('--color-text-muted')}));
    line.rotation.x = -Math.PI / 2;
    line.position.set(0, 0.004, LINE_Z);
    // at the left end of the line, clear of the stacks
    const wordsTexture = printWords('Push to bet');
    const words = new Mesh(
      new PlaneGeometry(WORDS_WIDTH, WORDS_WIDTH / WORDS_SHAPE),
      new MeshBasicMaterial({map: wordsTexture, transparent: true}),
    );
    words.rotation.x = -Math.PI / 2;
    scene.add(line, words);

    const budget = createFrameBudget((quality) => {
      if (quality === 'lighter') {
        sun.shadow.mapSize.set(512, 512);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      } else renderer.shadowMap.autoUpdate = sun.castShadow = false;
    });

    let chips: CounterChip[] = [];
    let stacks: {worth: ChipWorth; first: number; size: number}[] = [];
    let rack = rackFor(0);
    let rackedBankroll = -1;
    let pushed = chipsToPush(rack, 0);

    function setRack(bankroll: number) {
      rackedBankroll = bankroll;
      rack = rackFor(bankroll);
      rack[100] = Math.min(rack[100], MOST_HUNDREDS);
      chips = [];
      stacks = [];
      for (const worth of CHIP_WORTHS) {
        for (let first = 0; first < rack[worth]; first += CHIPS_PER_STACK)
          stacks.push({worth, first, size: Math.min(CHIPS_PER_STACK, rack[worth] - first)});
        for (let order = 0; order < rack[worth]; order++)
          chips.push({
            worth,
            order,
            travel: 0,
            speed: 0,
            // the same small disorder every time: a stack straightened by hand
            turn: (order * 2.4 + worth) % (Math.PI * 2),
            nudge: Math.sin(order * 7.3 + worth) * 0.045,
            position: new Vector3(),
            rotation: new Quaternion(),
          });
      }
    }

    const tilt = new Euler();
    function place(chip: CounterChip) {
      const stackIndex = stacks.findIndex(
        ({worth, first, size}) => worth === chip.worth && chip.order >= first && chip.order < first + size,
      );
      const stack = stacks[stackIndex];
      const inStack = chip.order - stack.first;
      const travel = Math.min(1, Math.max(0, chip.travel));
      const hop = Math.sin(travel * Math.PI);
      const fromTop = stack.size - 1 - inStack;
      chip.position.set(
        (stackIndex - (stacks.length - 1) / 2) * STACK_GAP + chip.nudge,
        // off the top of one stack, onto the bottom of the other
        CHIP_HEIGHT * (0.5 + fromTop + (inStack - fromTop) * travel) + hop * HOP,
        RACK_Z + (BET_Z - RACK_Z) * chip.travel + chip.nudge,
      );
      chip.rotation.setFromEuler(tilt.set(-hop * 0.5, chip.turn + travel * 0.6, 0));
    }

    /** true while a chip is still moving */
    function step(seconds: number): boolean {
      let isMoving = false;
      for (const chip of chips) {
        const goal = chip.order < pushed[chip.worth] ? 1 : 0;
        const lag = 1 - (chip.order % CHIPS_PER_STACK) * LAG_PER_CHIP;
        chip.speed += ((goal - chip.travel) * SPRING.stiffness * lag - chip.speed * SPRING.damping) * seconds;
        chip.travel += chip.speed * seconds;
        if (Math.abs(goal - chip.travel) + Math.abs(chip.speed) > SETTLED) isMoving = true;
        else [chip.travel, chip.speed] = [goal, 0];
        place(chip);
      }
      return isMoving;
    }
    function settle() {
      for (const chip of chips) {
        [chip.travel, chip.speed] = [chip.order < pushed[chip.worth] ? 1 : 0, 0];
        place(chip);
      }
    }
    function follow({bankroll, stake}: CounterValues) {
      const isNewRack = bankroll !== rackedBankroll;
      if (isNewRack) setRack(bankroll);
      // chips can't show a bankroll that isn't a multiple of 5, or one past the rack: all of it is every chip
      pushed = stake >= bankroll ? {...rack} : chipsToPush(rack, stake);
      if (isNewRack) settle();
      context.invalidate();
    }

    function aim() {
      camera.aspect = context.width / context.height;
      // both rows in view whatever the lane's shape: as far back as the wider need asks
      const halfWidth = Math.max(3, (stacks.length * STACK_GAP) / 2) + 0.35;
      const tangent = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
      const forHeight = (HALF_DEPTH * Math.sin(CAMERA_TILT) + 1) / tangent;
      const distance = Math.max(forHeight, halfWidth / (tangent * camera.aspect)) + 1;
      camera.position.set(0, 0.7 + Math.sin(CAMERA_TILT) * distance, Math.cos(CAMERA_TILT) * distance);
      camera.lookAt(0, 0.7, 0);
      camera.updateProjectionMatrix();
      const visibleHalfWidth = tangent * camera.aspect * distance;
      words.position.set(-visibleHalfWidth + WORDS_WIDTH / 2 + 0.35, 0.005, LINE_Z - 0.36);
    }

    link.listen((values) => {
      follow(values);
      aim();
    });
    follow(link.values);
    aim();

    return {
      resize(latest) {
        three.fit(latest);
        aim();
      },
      frame(_time, delta) {
        let isMoving = false;
        if (context.reducedMotion) settle();
        else {
          // two small steps a frame: the springs are stiff
          const seconds = Math.min(delta, 34) / 2000;
          step(seconds);
          isMoving = step(seconds);
          if (isMoving) budget.measure(delta);
        }
        chipMeshes.draw(chips);
        renderer.render(scene, camera);
        return isMoving;
      },
      dispose() {
        link.listen(null);
        chipMeshes.dispose();
        wordsTexture.dispose();
        for (const mesh of [ground, line, words]) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
        sun.shadow.map?.dispose();
        three.dispose();
      },
    };
  };

/** words printed on the counter, left to right from the texture's left edge */
function printWords(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = canvas.width / WORDS_SHAPE;
  const context = canvas.getContext('2d')!;
  context.fillStyle = cssColor('--color-text-muted');
  context.font = `650 62px ${cssColor('--font-family-display')}`;
  context.textBaseline = 'middle';
  context.fillText(text, 4, canvas.height / 2 + 3, canvas.width - 8);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** a counter of its own, for a look without the app around it */
export default counterScene(createSceneLink({bankroll: 1000, stake: 100}));

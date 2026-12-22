/* The end of the home stretch: the lights go down on everyone else, the winner's plaque leaves its lane, turning, and
   stands in front of the track in a ring of lamps, and the chips it finished with are thrown at it and pile up. */
import {DirectionalLight, Group, HemisphereLight, type Scene} from 'three';
import {createChipMeshes} from './betChips.ts';
import {createChipToss} from './chipToss.ts';
import {cssColor} from './colors.ts';
import type {InkBatch, Pose, Rgb} from './stretchBatch.ts';
import type {StretchAtlas} from './stretchAtlas.ts';

/** px on screen to one of the chips' units */
const CHIP_SCALE = 29;
/** the pile is seen from a little above */
const PILE_TILT = 0.62;
const RISE_SECONDS = 1.15;
const CHIPS_AT = 0.75;
const LAMP_GAP = 9.5;

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}
const easeOut = (t: number) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 4;

export async function createFinish(scene: Scene, chips: number) {
  const group = new Group();
  scene.add(group);
  const lights = [
    new HemisphereLight(cssColor('--color-text'), cssColor('--color-surface-raised'), 2.2),
    new DirectionalLight(cssColor('--color-lamp'), 2.4),
  ];
  lights[1].position.set(-400, 1600, 900);
  for (const light of lights) scene.add(light);
  const meshes = await createChipMeshes(group, 60);
  const toss = createChipToss(chips, 6.4, seeded(11));
  let seconds = 0;
  let jolt = 0;
  const endsAt = Math.max(CHIPS_AT + toss.settledAt, 3.4);
  const state = {rise: 0, joltNow: 0};

  return {
    state,
    get seconds() {
      return seconds;
    },
    /** at the end of it, nothing moving */
    settle() {
      seconds = endsAt;
      toss.settle();
      Object.assign(state, {rise: 1, joltNow: 0});
    },
    step(delta: number): boolean {
      seconds = Math.min(endsAt, seconds + delta);
      state.rise = easeOut(seconds / RISE_SECONDS);
      if (seconds > CHIPS_AT)
        toss.move(seconds - CHIPS_AT, (_x, _y, force) => (jolt = Math.min(1, jolt + force * 0.3)));
      jolt *= Math.exp(-delta * 9);
      state.joltNow = jolt * Math.sin(seconds * 70);
      return seconds < endsAt;
    },
    /** the pile lies below and in front of the winner; `scale`: smaller where there is little room */
    place(at: [x: number, y: number, z: number], pitch: number, scale: number) {
      group.position.set(...at);
      group.rotation.x = -pitch + PILE_TILT;
      group.scale.setScalar(CHIP_SCALE * scale);
      group.visible = seconds > CHIPS_AT + 0.3;
      meshes.draw(toss.bodies);
    },
    /** the ring of lamps: they chase while it rises, then all stay lit */
    ring(ink: InkBatch, {shapes}: StretchAtlas, pose: Pose, width: number, height: number, lit: Rgb, off: Rgb) {
      const [halfWidth, halfHeight] = [width / 2 + 8, height / 2 + 8];
      const across = Math.round((halfWidth * 2) / LAMP_GAP);
      const down = Math.max(2, Math.round((halfHeight * 2) / LAMP_GAP));
      const total = (across + down) * 2;
      const isSteady = seconds >= endsAt - 0.7;
      for (let index = 0; index < total; index++) {
        const [x, y] =
          index < across
            ? [-halfWidth + (index / across) * halfWidth * 2, halfHeight]
            : index < across + down
              ? [halfWidth, halfHeight - ((index - across) / down) * halfHeight * 2]
              : index < across * 2 + down
                ? [halfWidth - ((index - across - down) / across) * halfWidth * 2, -halfHeight]
                : [-halfWidth, -halfHeight + ((index - across * 2 - down) / down) * halfHeight * 2];
        const isLit = isSteady || (index + Math.floor(seconds * 13)) % 4 < 2;
        ink.add(pose, [x, y, 1], shapes.lamp, 5.4, 5.4, isLit ? lit : off, Math.min(1, state.rise * 1.4));
      }
    },
    dispose() {
      meshes.dispose();
      for (const light of lights) light.dispose();
    },
  };
}
export type Finish = Awaited<ReturnType<typeof createFinish>>;

/* The chips under the turnover's piles: dropped in stacks beside what they were put on, seen a little from the front. */
import {DirectionalLight, Group, HemisphereLight, Quaternion, Vector3, type Scene as ThreeScene} from 'three';
import type {ChipPlace} from '../parts/turnover/arrange.ts';
import {CHIP_HEIGHT, CHIP_RADIUS, CHIP_WORTHS, createChipMeshes, type ChipBody, type ChipWorth} from './betChips.ts';
import {cssColor} from './colors.ts';

const LEAN = 0.56;
const IN_A_STACK = 11;
const APART = CHIP_RADIUS * 2 + 0.12;
const CAPACITY = 160;
const FALL_SECONDS = 0.34;
const FALL_FROM = 16;
const LEAVE_SECONDS = 0.35;

interface FallingChip extends ChipBody {
  landsAt: number;
  restsAt: number;
}

/** biggest first. More than there is room for: only hundreds, and every place on the screen by the same measure */
function chipsAt({chips, width, scale}: ChipPlace, most: number): ChipWorth[] {
  const room = Math.floor(width / (APART * scale)) * IN_A_STACK;
  if (most / 100 > room - 7) return Array<ChipWorth>(Math.max(1, Math.round((chips / most) * room))).fill(100);
  let left = chips;
  return CHIP_WORTHS.flatMap((worth) => {
    const count = Math.floor(left / worth);
    left -= count * worth;
    return Array<ChipWorth>(count).fill(worth);
  });
}
export const chipsWidth = (place: ChipPlace, most: number) =>
  Math.ceil(chipsAt(place, most).length / IN_A_STACK) * APART * place.scale;

export async function createTurnoverChips(scene: ThreeScene) {
  const group = new Group();
  group.rotation.x = LEAN;
  scene.add(group);
  scene.add(new HemisphereLight(cssColor('--color-text'), cssColor('--color-surface-raised'), 2.1));
  const lamp = new DirectionalLight(cssColor('--color-lamp'), 2.1);
  lamp.position.set(-4, 7, 9);
  scene.add(lamp);
  const meshes = await createChipMeshes(group, CAPACITY);

  let falling: FallingChip[] = [];
  let leftAt = -1;
  let waiting: {places: readonly ChipPlace[]; from: number} | null = null;

  function lay(places: readonly ChipPlace[], from: number) {
    const most = Math.max(...places.map(({chips}) => chips));
    group.scale.setScalar(places[0]?.scale ?? 1);
    falling = places.flatMap((place) => {
      const chips = chipsAt(place, most);
      const stacks = Math.ceil(chips.length / IN_A_STACK);
      return chips.map((worth, index): FallingChip => {
        const stack = Math.floor(index / IN_A_STACK);
        const nudge = Math.sin(index * 7.3 + worth) * 0.05;
        const restsAt = (index % IN_A_STACK) * CHIP_HEIGHT;
        return {
          worth,
          landsAt: from + place.delay + (index / chips.length) * 0.5 + FALL_SECONDS,
          restsAt: restsAt + place.y / place.scale / Math.cos(LEAN),
          position: new Vector3(place.x / place.scale + (stack - (stacks - 1) / 2) * APART + nudge, 0, 0),
          rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.sin(index * 2.4) * 0.4),
        };
      });
    });
  }
  return {
    /** what stands there leaves, and then the new ones fall. `at`: now, in seconds */
    show(places: readonly ChipPlace[], at: number) {
      if (falling.length) leftAt = at;
      waiting = {places, from: at};
    },
    /** true while something moves */
    draw(at: number): boolean {
      const left = leftAt < 0 ? 0 : (at - leftAt) / LEAVE_SECONDS;
      if (left >= 1) {
        falling = [];
        leftAt = -1;
      }
      if (!falling.length && waiting) {
        lay(waiting.places, waiting.from);
        waiting = null;
      }
      const isLeaving = leftAt >= 0;
      for (const chip of falling) {
        const above = Math.min(1, Math.max(0, (chip.landsAt - at) / FALL_SECONDS));
        chip.position.y = chip.restsAt + (1 - (1 - above) ** 2) * FALL_FROM - (isLeaving ? left ** 2 * 14 : 0);
      }
      meshes.draw(falling.filter((chip) => at > chip.landsAt - FALL_SECONDS));
      return isLeaving || falling.some((chip) => at < chip.landsAt);
    },
    dispose: () => meshes.dispose(),
  };
}

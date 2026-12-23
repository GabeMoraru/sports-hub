/* Slips thrown over the rail, on one 2D canvas in front of the arena's field: each goes up from whoever threw it, shows
   its mark at the top, flutters down and stays on the ground, as at an old track. A fixed pool: a slip beyond what can fly
   at once is dropped, and the ground keeps only the newest. Reduced motion: each slip shows still for a moment instead. */
import {afterPaced} from '../../kit/pace.svelte.ts';
import type {Scene, SceneContext, SceneFactory} from '../../kit/stage/scene.ts';
import type {Reaction} from '../../model/types.ts';
import {ICON_PATHS} from '../parts/icons.ts';
import {cssColor} from './colors.ts';

export interface RailSlipsLink {
  /** `from`: where along the rail, 0 to 1. Null until the scene is up */
  throwSlip: ((from: number, reaction: Reaction) => void) | null;
}

const MOST_FLYING = 12;
const MOST_ON_THE_GROUND = 18;
const SLIP = {width: 26, height: 34};
/** the scale the slips are painted at, once, for a sharp mark at any size they fly */
const PAINTED_AT = 3;
const RISE_MS = 440;
const HANG_MS = 420;
const FALL_MS = 1150;
const FLIGHT_MS = RISE_MS + HANG_MS + FALL_MS;
const STILL_MS = 1600;
const GROUND_HEIGHT = 13;
/** torn off as it is thrown */
const SCRAPS = 3;
const SCRAP_MS = 800;

interface Slip {
  picture: HTMLCanvasElement;
  startsAt: number;
  from: number;
  /** where it comes down, 0 to 1 */
  to: number;
  /** how high it goes, as a share of the canvas */
  apex: number;
  spins: number;
  sway: number;
  lean: number;
}

function paint(reaction: Reaction | null): HTMLCanvasElement {
  const picture = document.createElement('canvas');
  const {width, height} = SLIP;
  picture.width = width * PAINTED_AT;
  picture.height = height * PAINTED_AT;
  const context = picture.getContext('2d')!;
  context.scale(PAINTED_AT, PAINTED_AT);
  context.fillStyle = cssColor(reaction ? '--color-paper-plain' : '--color-paper-plain-wave');
  // torn along the bottom, punched along the top
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(width, 0);
  context.lineTo(width, height - 2);
  for (let x = width; x > 0; x -= 3.25) context.lineTo(x - 1.6, height - (Math.round(x) % 2 ? 0 : 2.4));
  context.lineTo(0, height - 1);
  context.fill();
  context.globalCompositeOperation = 'destination-out';
  for (let x = 3.25; x < width; x += 6.5) {
    context.beginPath();
    context.arc(x, 0, 1.4, 0, Math.PI * 2);
    context.fill();
  }
  context.globalCompositeOperation = 'source-over';
  if (reaction) {
    context.translate(3, 6);
    context.scale(20 / 24, 20 / 24);
    context.strokeStyle = cssColor('--color-paper-ink');
    context.lineWidth = 2.1;
    context.lineCap = context.lineJoin = 'round';
    context.stroke(new Path2D(ICON_PATHS[reaction]));
  }
  return picture;
}

export const railSlipsScene =
  (link: RailSlipsLink): SceneFactory =>
  (stage: SceneContext): Scene => {
    const context = stage.canvas.getContext('2d');
    if (!context) throw new Error('No 2D canvas for the rail');
    const back = paint(null);
    const pictures = new Map<Reaction, HTMLCanvasElement>();
    const pictureOf = (reaction: Reaction) => {
      let picture = pictures.get(reaction);
      if (!picture) pictures.set(reaction, (picture = paint(reaction)));
      return picture;
    };
    let flying: Slip[] = [];
    let ground: Slip[] = [];
    const cancels = new Set<() => void>();

    function draw(picture: HTMLCanvasElement, x: number, y: number, lean: number, scaleX: number, scaleY: number) {
      const {width, height} = SLIP;
      context!.save();
      context!.translate(x, y);
      context!.rotate(lean);
      context!.scale(scaleX, scaleY);
      context!.drawImage(picture, -width / 2, -height / 2, width, height);
      context!.restore();
    }
    const groundY = ({lean}: Slip) => stage.height - 3 - (Math.abs(lean * 97) % 1) * (GROUND_HEIGHT - 4);
    function drawFlying(slip: Slip, elapsed: number) {
      const {picture, from, to, apex, spins, sway, lean} = slip;
      const {width, height} = stage;
      const rise = Math.min(1, elapsed / RISE_MS);
      const up = 1 - (1 - rise) ** 3;
      const fall = Math.max(0, elapsed - RISE_MS - HANG_MS) / FALL_MS;
      const drop = fall ** 1.35;
      // thrown away from us: smaller as it goes over the field
      const size = 1.25 - 0.3 * up - 0.4 * drop;
      const across = 0.62 * up + 0.38 * Math.min(1, elapsed / FLIGHT_MS);
      const x = (from + (to - from) * across) * width + Math.sin(fall * Math.PI * 3) * sway * (1 - fall * 0.5);
      const top = height * (1 - apex);
      const start = height + SLIP.height * 0.7;
      const y = start + (top - start) * up - Math.sin(Math.min(1, rise) * Math.PI) * 4 + (groundY(slip) - top) * drop;
      // it turns fast, faces us at the top, and rocks on the way down until it lies flat
      const turn = (1 - up) * spins * Math.PI * 2 + Math.sin(fall * Math.PI * 4) * 1.1 * (1 - fall);
      const facing = Math.cos(turn);
      const flat = 1 - 0.62 * drop ** 3;
      draw(
        facing < 0 ? back : picture,
        x,
        y,
        lean * (0.35 + fall) + Math.cos(fall * Math.PI * 3) * 0.3 * Math.sign(sway) * Math.min(1, fall * 4),
        Math.max(0.06, Math.abs(facing)) * size,
        size * flat,
      );
      if (elapsed > SCRAP_MS) return;
      const gone = elapsed / SCRAP_MS;
      context!.fillStyle = cssColor('--color-paper-plain-wave');
      for (let scrap = 0; scrap < SCRAPS; scrap++) {
        const way = (scrap - 1) * 26 + sway;
        context!.save();
        context!.translate(from * width + way * gone, height - Math.sin(gone * Math.PI) * (26 + scrap * 11));
        context!.rotate(gone * (5 + scrap * 2));
        context!.fillRect(-2.2, -1.4, 4.4 * Math.abs(Math.cos(gone * 9 + scrap)), 2.8);
        context!.restore();
      }
    }

    link.throwSlip = (from, reaction) => {
      if (flying.length >= MOST_FLYING) return;
      const random = (low: number, high: number) => low + Math.random() * (high - low);
      const slip: Slip = {
        picture: pictureOf(reaction),
        startsAt: performance.now() + (flying.length ? random(0, 160) : 0),
        from,
        to: Math.min(0.96, Math.max(0.04, from + random(-0.22, 0.22))),
        apex: random(0.6, 0.78),
        spins: random(0.8, 1.6),
        sway: random(8, 18) * (Math.random() < 0.5 ? -1 : 1),
        lean: random(-0.5, 0.5),
      };
      flying.push(slip);
      if (stage.reducedMotion) {
        const cancel = afterPaced(STILL_MS, () => {
          cancels.delete(cancel);
          land(slip);
          stage.invalidate();
        });
        cancels.add(cancel);
      }
      stage.invalidate();
    };
    function land(slip: Slip) {
      flying = flying.filter((one) => one !== slip);
      ground = [...ground, slip].slice(-MOST_ON_THE_GROUND);
    }

    return {
      frame() {
        const now = performance.now();
        if (!stage.reducedMotion) for (const slip of flying) if (now - slip.startsAt >= FLIGHT_MS) land(slip);
        const {width, height, pixelRatio} = stage;
        context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        context.clearRect(0, 0, width, height);
        // out of the light, so that they never compete with what is played
        context.globalAlpha = 0.5;
        for (const slip of ground)
          draw(slip.picture, slip.to * width, groundY(slip), slip.lean * 1.35, 0.55, 0.55 * 0.38);
        context.globalAlpha = 1;
        for (const slip of flying) {
          if (stage.reducedMotion) draw(slip.picture, slip.from * width, height * 0.5, 0, 0.95, 0.95);
          else drawFlying(slip, Math.max(0, now - slip.startsAt));
        }
        return flying.length > 0;
      },
      dispose() {
        link.throwSlip = null;
        cancels.forEach((cancel) => cancel());
      },
    };
  };

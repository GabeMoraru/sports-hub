/* The home stretch: everyone in the week on one track, placed by what they would have if the games ended now. A plaque's
   right edge is its profit; under it a solid rail runs to the profit that is settled, and lamps from there to the plaque:
   lit for what open bets are winning now, dark rings for chips they stand to lose. A score paints the track in its
   team's color, the plaques run, then jump over whoever they pass. Sleeps between scores. */
import {NoToneMapping, PerspectiveCamera, Scene as ThreeScene} from 'three';
import type {SceneFactory} from '../../kit/stage/scene.ts';
import {createThreeRenderer} from '../../kit/stage/three.ts';
import type {SceneLink} from './sceneLink.ts';
import {drawAtlas, LINE_BOX} from './stretchAtlas.ts';
import {createInk, createPlaques, rgb} from './stretchBatch.ts';
import {createFinish, type Finish} from './stretchFinish.ts';
import {createGround, FLOOD_SECONDS} from './stretchGround.ts';
import {drawRunner, plaqueWidths, type RunnerInks, type RunnerSizes} from './stretchPlaque.ts';
import {createRunner, type RunnerMotion} from './stretchRunners.ts';
import {createView} from './stretchView.ts';

export interface StretchRunner {
  id: string;
  name: string;
  isMe: boolean;
  /** "1", "T2", "" for none */
  place: string;
  settled: number;
  now: number;
  /** what the open bets are doing: the chips they add or take as it stands, or why there are none */
  note: 'settled' | 'riding' | 'level' | 'swing';
}
export interface StretchValues {
  /** first place first */
  runners: StretchRunner[];
  /** px on screen: where the lanes start and end, and how tall each is */
  top: number;
  bottom: number;
  rowHeight: number;
  scroll: number;
  /** the least and the most profit the track has room for */
  range: readonly [low: number, high: number];
  /** the newest score: each new id paints the track once */
  flood: {id: number; color: string} | null;
  /** counts readings of the games: each one runs a pulse along the lamps that are lit */
  beat: number;
  /** the week being run from level: places change quicker */
  isReplay: boolean;
  winner: {id: string; isStill: boolean} | null;
  /** where on screen the winner stands, px from the top */
  winnerY: number;
}
export type StretchLink = SceneLink<StretchValues>;

const ENTRANCE_SECONDS = 1.5;
const PULSE_SECONDS = 1.1;
const MARK_EVERY = 250;
/** units kept free at the right for the numbers, as a share of a lane's height, and at the least */
const FIGURES_ROOM = 66;

export const stretchScene =
  (link: StretchLink): SceneFactory =>
  async (context) => {
    const three = await createThreeRenderer(context);
    three.renderer.toneMapping = NoToneMapping;
    const scene = new ThreeScene();
    const camera = new PerspectiveCamera();
    const view = createView(camera);
    let values = link.values;
    const typeSize = () => Math.min(values.rowHeight * 0.4, 30);
    const ids = values.runners.map(({id}) => id);
    const atlas = await drawAtlas(
      values.runners.map(({name}) => name),
      Math.min(56, Math.max(34, typeSize() * 2)),
    );
    const ground = createGround(scene);
    const plaques = createPlaques(scene, ids.length);
    const ink = createInk(scene, atlas, 2600);
    const inks: RunnerInks = {
      flap: rgb('--color-flap'),
      flapEdge: rgb('--color-surface'),
      mine: rgb('--color-accent'),
      ink: rgb('--color-on-accent'),
      ivory: rgb('--color-text'),
      muted: rgb('--color-text-muted'),
      lamp: rgb('--color-lamp'),
      gain: rgb('--color-success'),
      risk: rgb('--color-warm'),
      line: rgb('--color-line'),
      shadow: rgb('--color-seam'),
    };

    const runners = new Map<string, RunnerMotion & {along: {x: number}; settled: {x: number}}>();
    /** what the track spans now: chips, and where its left end is */
    const range = {low: values.range[0], high: values.range[1], left: 0};
    let entrance = 0;
    let dip = 0;
    let dipGoal = 0;
    let pulseAge = Infinity;
    let floodId = values.flood?.id ?? 0;
    let beat = values.beat;
    let finish: Finish | null = null;
    let isFinishAsked = false;
    let isDisposed = false;
    let clock = 0;

    function sizes(): RunnerSizes {
      const {rowHeight} = values;
      const half = context.width / 2 - 10;
      const plaque = Math.min(62, rowHeight * 0.62);
      const mostName = Math.min(150, context.width * 0.32 + (values.runners.length <= 2 ? 30 : 0));
      return {
        half,
        plaque,
        type: Math.min(28, plaque * 0.62),
        mostName,
        left: range.left,
        right: half - FIGURES_ROOM * Math.max(1, Math.min(1.5, rowHeight / 48)),
      };
    }
    /** as far left as it goes with every plaque still whole on screen */
    function leftEnd(size: RunnerSizes): number {
      const [low, high] = values.range;
      const needs = values.runners.map(({id, now}) => {
        const share = Math.max(0, Math.min(0.9, (now - low) / (high - low)));
        const {width} = plaqueWidths(size, atlas.names[ids.indexOf(id)], LINE_BOX);
        return (width - size.half - size.right * share) / (1 - share);
      });
      return Math.max(-size.half + size.plaque * 2.4, ...needs);
    }
    function across(chips: number, {left, right}: RunnerSizes) {
      const share = (chips - range.low) / Math.max(1, range.high - range.low);
      return left + (right - left) * Math.max(-0.03, Math.min(1.03, share));
    }
    function aim(isStill: boolean) {
      if (isStill) {
        [range.low, range.high] = values.range;
        range.left = leftEnd(sizes());
      }
      const size = sizes();
      values.runners.forEach((runner, lane) => {
        const target = {x: across(runner.now, size), lane, figure: runner.now};
        let one = runners.get(runner.id);
        if (!one) {
          one = {...createRunner(target), along: {x: target.x}, settled: {x: across(runner.settled, size)}};
          runners.set(runner.id, one);
        }
        one.aim(target, values.isReplay);
        if (!isStill) return;
        one.settle();
        one.along.x = target.x;
        one.settled.x = across(runner.settled, size);
      });
    }
    function fit() {
      three.fit(context);
      view.fit({width: context.width, height: context.height, top: values.top, bottom: values.bottom});
      ground.uniforms.field.value.set(context.width / 2, view.groundZ(values.bottom) - view.groundZ(values.top));
      ground.uniforms.edges.value.set(view.groundZ(values.top), view.groundZ(values.bottom));
    }
    async function openFinish(id: string, isStill: boolean) {
      isFinishAsked = true;
      const winner = values.runners.find((one) => one.id === id);
      const made = await createFinish(scene, 1000 + (winner?.now ?? 0));
      if (isDisposed) return made.dispose();
      if (isStill || context.reducedMotion) made.settle();
      finish = made;
      context.invalidate();
    }
    function take(next: StretchValues) {
      const before = values;
      values = next;
      const isRefit = before.top !== next.top || before.bottom !== next.bottom || before.rowHeight !== next.rowHeight;
      if (isRefit) fit();
      if (isRefit || before.runners !== next.runners || before.range !== next.range) aim(context.reducedMotion);
      if (next.flood && next.flood.id !== floodId) {
        floodId = next.flood.id;
        if (!context.reducedMotion) {
          ground.paint(rgb(next.flood.color));
          dipGoal = 1;
        }
      }
      if (next.beat !== beat) {
        beat = next.beat;
        pulseAge = 0;
      }
      if (next.winner && !isFinishAsked) void openFinish(next.winner.id, next.winner.isStill);
      context.invalidate();
    }

    fit();
    aim(true);
    if (values.winner) void openFinish(values.winner.id, values.winner.isStill);
    if (!values.isReplay) entrance = 1;
    link.listen(take);

    function drawGround(size: RunnerSizes) {
      const lines: {x: number; strength: number}[] = [];
      const every = MARK_EVERY * Math.ceil((range.high - range.low) / (MARK_EVERY * 8));
      for (let chips = Math.ceil(range.low / every) * every; chips <= range.high; chips += every)
        lines.push({x: across(chips, size), strength: chips === 0 ? 0.42 : 0.1});
      ground.mark(lines);
    }

    return {
      resize() {
        // also asked for when only the resolution drops: the runners then run on
        const isWider = view.box.width !== context.width || view.box.height !== context.height;
        fit();
        if (isWider) aim(true);
      },
      frame(_time, delta) {
        const isStill = context.reducedMotion;
        const step = isStill ? 0 : Math.min(delta, 60) / 1000;
        clock += step * 1000;
        const size = sizes();
        let isMoving = false;

        // the track first gives way to a wider range, then the runners find their marks on it
        const follow = 1 - Math.exp(-step * 5);
        const [low, high] = values.range;
        const left = leftEnd(size);
        if (Math.abs(low - range.low) + Math.abs(high - range.high) + Math.abs(left - range.left) > 1) {
          range.left += (left - range.left) * follow;
          range.low += (low - range.low) * follow;
          range.high += (high - range.high) * follow;
          values.runners.forEach((runner, lane) =>
            runners.get(runner.id)?.aim({x: across(runner.now, size), lane, figure: runner.now}, values.isReplay),
          );
          isMoving = !isStill;
        }
        if (isStill) aim(true);
        entrance = isStill ? 1 : Math.min(1, entrance + step / ENTRANCE_SECONDS);
        pulseAge = isStill ? Infinity : pulseAge + step;
        ground.uniforms.floodAge.value += isStill ? 99 : step;
        dip += (dipGoal - dip) * (1 - Math.exp(-step * (dipGoal ? 9 : 2.6)));
        if (dip > 0.8) dipGoal = 0;
        const opened = 1 - (1 - entrance) ** 3;
        const lowered = Math.max(dip, (1 - opened) * 1.7);
        view.aim({dip: lowered, shake: 0}, clock);
        drawGround(size);

        if (finish) isMoving = (!isStill && finish.step(step)) || isMoving;
        const rise = finish?.state.rise ?? 0;
        ground.uniforms.lights.value = 1 - rise * 0.8;
        plaques.dim(rise * 0.95);
        plaques.clear();
        ink.clear();

        const drawn = values.runners.flatMap((runner, lane) => {
          const motion = runners.get(runner.id);
          const name = atlas.names[ids.indexOf(runner.id)];
          if (!motion || !name) return [];
          if (motion.step(step, motion.along)) isMoving = true;
          const settledAt = across(runner.settled, size);
          const gap = settledAt - motion.settled.x;
          motion.settled.x =
            Math.abs(gap) < 0.2 || isStill ? settledAt : motion.settled.x + gap * (1 - Math.exp(-step * 6));
          if (motion.settled.x !== settledAt) isMoving = true;
          return [{runner, motion, name, lane}];
        });
        // whoever is in the air is drawn last, over the ones it passes
        for (const {runner, motion, name} of drawn.sort((a, b) => Number(a.runner.isMe) - Number(b.runner.isMe)))
          drawRunner({
            runner,
            body: motion.body,
            noseX: motion.along.x,
            settledX: motion.settled.x,
            name,
            values,
            size,
            view,
            plaques,
            ink,
            atlas,
            inks,
            pulse: pulseAge / PULSE_SECONDS,
            fade: 1 - rise * 0.93,
            finish: finish && values.winner?.id === runner.id ? finish : null,
            lineBox: LINE_BOX,
          });
        plaques.flush();
        ink.flush();
        three.renderer.render(scene, camera);
        return (
          isMoving ||
          entrance < 1 ||
          dipGoal > 0 ||
          dip > 0.002 ||
          pulseAge < PULSE_SECONDS ||
          ground.uniforms.floodAge.value < FLOOD_SECONDS
        );
      },
      dispose() {
        isDisposed = true;
        link.listen(null);
        finish?.dispose();
        ground.dispose();
        plaques.dispose();
        ink.dispose();
        atlas.dispose();
        three.dispose();
      },
    };
  };

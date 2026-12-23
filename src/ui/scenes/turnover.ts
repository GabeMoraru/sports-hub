/* The turnover: every slip of the week on one table. They lie face down, a stack a member; the corners lift, and a wave
   turns them all. Then the same slips slide into the week's pictures (parts/turnover/arrange.ts says where), and the
   places are dealt from last to first. A picture can be interrupted wherever it is: each slip goes on from where it lies.
   Asleep once everything lies still. */
import {NoToneMapping, PerspectiveCamera, Scene as ThreeScene} from 'three';
import type {SceneFactory} from '../../kit/stage/scene.ts';
import {createThreeRenderer} from '../../kit/stage/three.ts';
import {liesFor, shownStacks, SLIP_SHAPE, wallOf, type Area, type Lie, type Print} from '../parts/turnover/arrange.ts';
import type {NamedSlip, Picture, TableOfSlips, TableSlip} from '../parts/turnover/pictures.ts';
import {allInLandsAt, HUSH_AT, placeLandsAt, TURN_AT} from '../parts/turnover/timing.ts';
import type {SceneLink} from './sceneLink.ts';
import {printSlips, type PrintedSlip} from './slipPrints.ts';
import {createSlipSheets, type SheetPose} from './slipSheets.ts';
import {chipsWidth, createTurnoverChips} from './turnoverChips.ts';

export interface TurnoverValues {
  table: TableOfSlips;
  index: number;
  /** the picture as it ends, with nothing on its way */
  isFinished: boolean;
  covered: {top: number; bottom: number};
  /** how much larger than usual type is set on this phone */
  typeScale: number;
  /** how many times slower than usual the show runs: a test holds it still */
  slowness: () => number;
  /** something lands hard enough to feel */
  onthump: () => void;
}

const FIELD_OF_VIEW = 32;
const LONG_AGO = -1000;
/** the pictures' own clock runs on after the last landing until everything has come to rest */
const REST_SECONDS = 0.9;
const STRIP_HEIGHT = 46;
const STRIP_SECONDS = 0.5;

interface Body {
  id: string;
  isMine: boolean;
  from: Spot;
  to: Spot;
  /** on the scene's clock */
  setsOffAt: number;
  seconds: number;
  /** px it rises on its way */
  lift: number;
  /** its corner lifts before it turns */
  hasCurl: boolean;
  front: string;
  nextFront: string;
}
interface Spot {
  x: number;
  y: number;
  width: number;
  tilt: number;
  layer: number;
  turn: number;
}
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => value * value * (3 - 2 * value);
const mix = (from: number, to: number, share: number) => from + (to - from) * share;
const stakeKey = ({isMine, stake, owner = ''}: TableSlip) => `stake ${isMine} ${stake} ${owner}`;

export const turnoverScene =
  (link: SceneLink<TurnoverValues>): SceneFactory =>
  async (context) => {
    const three = await createThreeRenderer(context, {transparent: true});
    const {renderer} = three;
    renderer.toneMapping = NoToneMapping;
    renderer.autoClear = false;
    const slipScene = new ThreeScene();
    const chipScene = new ThreeScene();
    const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 50, 6000);
    const chips = await createTurnoverChips(chipScene);

    const {pictures} = link.values.table;
    const stacks = shownStacks(link.values.table.stacks);
    const strips = pictures.flatMap((picture) => (picture.kind === 'places' ? picture.strips : []));
    const slips = stacks.flat();
    const sheets = createSlipSheets(slips.length + strips.length + 8);
    slipScene.add(sheets.mesh);

    const area = (): Area => {
      const {top, bottom} = link.values.covered;
      const {typeScale} = link.values;
      return {width: context.width, height: context.height, top, bottom, typeScale};
    };
    const stripSize = () => ({
      width: Math.min(400, context.width - 28),
      height: STRIP_HEIGHT * link.values.typeScale,
    });

    // ---- the print, for this screen's sizes
    let prints: Awaited<ReturnType<typeof printSlips>> | null = null;
    const namedOf = (picture: Picture): NamedSlip[] =>
      picture.kind === 'shared'
        ? picture.pile
        : picture.kind === 'split'
          ? picture.sides.flatMap(({pile}) => pile)
          : picture.kind === 'allIns'
            ? picture.slips
            : [];
    const wordsKey = (index: number, id: string) => `${index} ${id}`;
    async function printAll() {
      const wanted = new Map<string, PrintedSlip>();
      const add = (
        key: string,
        print: PrintedSlip['print'],
        isMine: boolean,
        words: string[],
        width: number,
        height = width * SLIP_SHAPE,
      ) => wanted.set(key, {key, print, isMine, words, width, height});
      const [{width: onWall}] = wallOf(stacks, area(), false);
      add('none', 'none', false, [], 12);
      add('back', 'back', false, [], Math.max(120, onWall));
      add('my back', 'back', true, [], Math.max(120, onWall));
      for (const slip of slips) add(stakeKey(slip), 'stake', slip.isMine, [slip.stake, slip.owner ?? ''], onWall);
      pictures.forEach((picture, index) => {
        const lies = new Map(liesFor(picture, area()).slips.map((lie) => [lie.id, lie]));
        for (const {id, isMine, name, stake, pick} of namedOf(picture)) {
          const lie = lies.get(id);
          if (lie) add(wordsKey(index, id), lie.print, isMine, [name, stake, pick], lie.width);
        }
        for (const {id, words, width} of lies.values())
          if (words) add(wordsKey(index, id), 'named', false, [words, '', ''], width);
      });
      const {width, height} = stripSize();
      for (const {id, isMine, place, name, profit} of strips)
        add(id, 'place', isMine, [place, name, profit], width, height);
      const made = await printSlips([...wanted.values()], context.pixelRatio);
      prints?.dispose();
      prints = made;
      sheets.print(made.texture, made.at('back'), made.at('my back'));
    }

    // ---- where everything is
    let seconds = 0;
    let startedAt = 0;
    let isWaveDue = false;
    let endsAt = 0;
    let thumps: number[] = [];
    let shake = 0;
    let bodies: Body[] = [];

    const progressOf = ({setsOffAt, seconds: takes}: Body) => clamp((seconds - setsOffAt) / takes);
    /** the way there, on from where it is */
    function spotOf(body: Body): Spot & {z: number; curl: number} {
      const progress = progressOf(body);
      const {from, to, lift, hasCurl} = body;
      const way = smooth(progress);
      const waiting = hasCurl ? smooth(clamp((seconds - startedAt - HUSH_AT) / 0.55)) * (1 - way) : 0;
      return {
        x: mix(from.x, to.x, way),
        y: mix(from.y, to.y, way),
        width: mix(from.width, to.width, way),
        tilt: mix(from.tilt, to.tilt, way) + Math.sin(progress * Math.PI) * (to.tilt - from.tilt) * 0.6,
        layer: mix(from.layer, to.layer, way),
        turn: mix(from.turn, to.turn, way),
        z: mix(from.layer, to.layer, way) * 0.7 + Math.sin(Math.PI * progress ** 0.75) * lift,
        curl: waiting * (0.75 + 0.25 * Math.sin(seconds * 9 + from.x)),
      };
    }
    function send(
      body: Body,
      to: Omit<Spot, 'turn'>,
      front: string,
      {delay = 0, takes = 0.7, isFaceUp = true, lift = 60} = {},
    ) {
      const {z: _z, curl: _curl, ...from} = spotOf(body);
      if (progressOf(body) > 0.5) body.front = body.nextFront;
      from.turn %= 2;
      const rest = isFaceUp ? 1 : 0;
      // another print: it turns right over, and shows it as it comes round
      const turn = isFaceUp && from.turn > 0.5 && front !== body.front ? 3 : rest;
      Object.assign(body, {
        from,
        to: {...to, turn},
        nextFront: front,
        setsOffAt: startedAt + delay,
        seconds: takes,
        lift,
      });
      if (turn === 1 && from.turn < 0.5) body.front = front;
    }
    /** off the table, straight away from its middle */
    function away({x, y, width, tilt, layer}: Spot): Omit<Spot, 'turn'> {
      const reach = Math.hypot(context.width, context.height) / 2 + width;
      const angle = Math.hypot(x, y) < 1 ? -Math.PI / 2 : Math.atan2(y, x);
      return {x: Math.cos(angle) * reach, y: Math.sin(angle) * reach, width, tilt: tilt + Math.cos(angle) * 0.7, layer};
    }
    const asSpot = ({x, y, width, tilt, layer}: Lie) => ({x, y, width, tilt, layer});

    function layStacks() {
      const lies = new Map(wallOf(stacks, area(), false).map((lie) => [lie.id, lie]));
      const tops = new Set(stacks.map(([top]) => top.id));
      bodies = slips.map((slip): Body => {
        const lie = lies.get(slip.id)!;
        const to = {...asSpot(lie), turn: 0};
        return {
          id: slip.id,
          isMine: slip.isMine,
          // dropped onto the table from over its top edge
          from: {...to, y: to.y + context.height, tilt: to.tilt * 9},
          to,
          setsOffAt: startedAt + lie.delay,
          seconds: lie.seconds,
          lift: 40,
          hasCurl: tops.has(slip.id),
          front: stakeKey(slip),
          nextFront: stakeKey(slip),
        };
      });
    }
    function turnWave() {
      isWaveDue = false;
      const lies = new Map(wallOf(stacks, area(), true).map((lie) => [lie.id, lie]));
      for (const body of bodies) {
        const lie = lies.get(body.id);
        if (lie) send(body, asSpot(lie), body.nextFront, {delay: lie.delay, takes: lie.seconds, lift: 14});
      }
      link.values.onthump();
    }
    const bodyOf = (id: string, isMine: boolean, at: Spot, front: string) => {
      const found = bodies.find((one) => one.id === id);
      if (found) return found;
      const made: Body = {
        ...{id, isMine, front, nextFront: front, setsOffAt: LONG_AGO, seconds: 1, lift: 0, hasCurl: false},
        from: at,
        to: at,
      };
      bodies.push(made);
      return made;
    };

    function begin() {
      const {index, isFinished} = link.values;
      const picture = pictures[index];
      startedAt = seconds;
      thumps = [];
      isWaveDue = picture.kind === 'turn';
      if (picture.kind === 'turn' || !bodies.length) layStacks();
      const {slips: lies, chips: places} = liesFor(picture, area());
      if (picture.kind !== 'turn') {
        for (const body of bodies) body.hasCurl = false;
        const taken = new Set(lies.map(({id}) => id));
        bodies.forEach((body, order) => {
          if (!taken.has(body.id))
            send(body, away(spotOf(body)), body.nextFront, {delay: (order % 9) * 0.02, takes: 0.6, lift: 30});
        });
        for (const lie of lies) {
          const print = wordsKey(index, lie.id);
          const start = {...away({...asSpot(lie), turn: 1}), turn: 1};
          const body = bodyOf(lie.id, slips.find(({id}) => id === lie.id)?.isMine ?? false, start, print);
          send(body, asSpot(lie), print, {delay: lie.delay, takes: lie.seconds, lift: LIFTS[lie.print]});
        }
      }
      if (picture.kind === 'allIns') thumps = lies.map((_, order) => startedAt + allInLandsAt(order));
      if (picture.kind === 'places') thumps = [startedAt + placeLandsAt(0, strips.length)];
      const chipsLaid = places.map(({delay}) => delay + 0.9);
      const landed = lies.map(({delay, seconds: takes}) => delay + takes);
      const last =
        picture.kind === 'turn' ? TURN_AT + 2.4 : picture.kind === 'places' ? placeLandsAt(0, strips.length) : 0.7;
      endsAt = startedAt + Math.max(last, ...chipsLaid, ...landed) + REST_SECONDS;
      chips.show(places, seconds);
      if (isFinished) {
        if (isWaveDue) turnWave();
        thumps = [];
        seconds = endsAt;
      }
    }
    const LIFTS: Record<Print, number> = {stake: 14, named: 70, large: 260};

    // ---- the places: strips dealt from last to first, the list running down as the higher ones come; mine stays in sight
    function stripPoses(): SheetPose[] {
      const isOn = pictures[link.values.index].kind === 'places';
      if (!isOn || !prints) return [];
      const since = seconds - startedAt;
      const {width, height} = stripSize();
      const pitch = height + 7;
      const {top, bottom, height: screen} = area();
      const listTop = screen / 2 - top - 14;
      const room = screen - top - bottom - 28;
      const longest = strips.length * pitch - 7;
      const landed = (at: number) => clamp((since - placeLandsAt(at, strips.length) + STRIP_SECONDS) / STRIP_SECONDS);
      const highest = strips.length - strips.reduce((sum, _, at) => sum + smooth(landed(at)), 0);
      const hidden = Math.min(Math.max(0, longest - room), Math.max(0, highest * pitch - pitch * 1.5));
      const inset = Math.max(0, (room - longest) / 2);
      return strips.flatMap(({id, isMine}, at): SheetPose[] => {
        const progress = landed(at);
        if (!progress) return [];
        const way = 1 - (1 - progress) ** 3;
        let down = inset + at * pitch - hidden;
        if (isMine) down = Math.min(room - height, Math.max(0, down));
        if (down > room + pitch * 3) return [];
        return [
          {
            x: (1 - way) * (context.width * 0.95),
            y: listTop - down - height / 2,
            z: (isMine ? 6 : 1) + Math.sin(progress * Math.PI) * 60,
            ...{width, height},
            tilt: (1 - way) * -0.3 + Math.sin(at * 5.7) * 0.006,
            turn: smooth(clamp((progress - 0.25) / 0.7)),
            curl: 0,
            front: prints!.at(id),
            isMine,
          },
        ];
      });
    }

    function pose(): {sheet: SheetPose; order: number}[] {
      const none = prints!.at('none');
      const picture = pictures[link.values.index];
      const {chips: places} = liesFor(picture, area());
      const most = Math.max(1, ...places.map(({chips: stake}) => stake));
      const shadows = places
        .filter(({delay}) => seconds - startedAt > delay + 0.3)
        .map((place) => ({
          order: -1,
          sheet: {
            ...{x: place.x, y: place.y + 6, z: 26, width: chipsWidth(place, most) * 0.86, height: 6},
            ...{tilt: 0, turn: 1, curl: 0, front: none, isMine: false},
          },
        }));
      const lying = bodies.map((body) => {
        const {x, y, z, width, tilt, turn, curl} = spotOf(body);
        // the new print comes on while its back is up
        const front = prints!.at(turn >= 2 || progressOf(body) === 1 ? body.nextFront : body.front);
        return {
          order: z + Math.abs(Math.sin(turn * Math.PI)) * width,
          sheet: {x, y, z, width, height: width * SLIP_SHAPE, tilt, turn, curl, front, isMine: body.isMine},
        };
      });
      const dealt = stripPoses().map((sheet) => ({order: 1000 + sheet.z, sheet}));
      return [...shadows, ...lying, ...dealt].sort((a, b) => a.order - b.order);
    }

    function measure() {
      const distance = context.height / 2 / Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
      camera.aspect = context.width / context.height;
      camera.position.z = distance;
      camera.updateProjectionMatrix();
    }
    measure();
    await printAll();
    let printedFor = '';
    const sizeNow = () => JSON.stringify([context.width, context.height, link.values.covered]);
    printedFor = sizeNow();
    let isGone = false;
    begin();
    link.listen(() => {
      begin();
      context.invalidate();
    });

    // the shaders are compiled beside the page, not in the first frame
    await renderer.compileAsync(slipScene, camera);
    await renderer.compileAsync(chipScene, camera);
    return {
      resize(latest) {
        three.fit(latest);
        measure();
        if (sizeNow() === printedFor) return;
        // turned, or the window dragged: printed anew for its size, and everything lies where it ends
        printedFor = sizeNow();
        void printAll().then(() => {
          if (isGone) return;
          begin();
          seconds = endsAt;
          if (isWaveDue) turnWave();
          context.invalidate();
        });
      },
      frame(_time, delta) {
        if (!prints) return false;
        const step = Math.min(delta, 50) / 1000;
        seconds += step / link.values.slowness();
        if (isWaveDue && seconds - startedAt >= TURN_AT) turnWave();
        while (thumps.length && seconds >= thumps[0]) {
          thumps.shift();
          shake = 1;
          link.values.onthump();
        }
        shake *= Math.exp(-step * 9);
        camera.position.y = Math.sin(seconds * 88) * shake * 5;
        sheets.draw(pose().map(({sheet}) => sheet));
        const areChipsMoving = chips.draw(seconds);
        renderer.clear();
        renderer.render(slipScene, camera);
        renderer.clearDepth();
        renderer.render(chipScene, camera);
        return areChipsMoving || seconds < endsAt;
      },
      dispose() {
        isGone = true;
        link.listen(null);
        chips.dispose();
        sheets.dispose();
        prints?.dispose();
        three.dispose();
      },
    };
  };

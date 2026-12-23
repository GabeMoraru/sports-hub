<!-- What is told of my rival once, on a board set into Home. The draw: two flaps turned to each other, the other one running
     through everybody's names, slower and slower, blank for a moment, then the name, and the two swing round and lock. The
     verdict: the week's profits turn over, the loser's flap drops a notch and the series moves on; brief for a loss, theirs
     last for a win, and the series itself steps forward when the win put me ahead in it.
     It starts once it is in sight. A tap ends it; reduced motion shows the end. `onnext`: the draw waits behind a verdict. -->
<script lang="ts">
  import {onDestroy, untrack} from 'svelte';
  import {hub, me, memberById} from '../../../app/hub.svelte.ts';
  import {navigator} from '../../../app/navigation.ts';
  import {markRivalShowWatched, type RivalShow} from '../../../app/rival.svelte.ts';
  import {haptic} from '../../../kit/haptics.ts';
  import {reducedMotion} from '../../../kit/motion.ts';
  import {afterPaced} from '../../../kit/pace.svelte.ts';
  import {fold, rise} from '../../../kit/transitions.ts';
  import {signed} from '../figures.ts';
  import FlapCard from '../FlapCard.svelte';
  import {BLANK_FACE} from '../flapFaces.ts';
  import {DRAW, planOf, VERDICT} from './rivalMoments.ts';
  import {drawText, drawTitle, verdictText, verdictTitle} from './rivalWords.ts';

  let {show, onover, onnext}: {show: RivalShow; onover: () => void; onnext?: (event: MouseEvent) => void} = $props();

  const told = untrack(() => show);
  const verdict = told.kind === 'verdict' ? told : null;
  const names = told.rivals.map(({memberId}) => memberById(memberId)?.username ?? 'Someone');
  const everyoneElse = (hub.members ?? [])
    .filter(({id}) => id !== hub.memberId && !told.rivals.some(({memberId}) => memberId === id))
    .map(({username}) => username);

  interface Moment {
    isMyNameUp: boolean;
    /** what the other flaps read; null: blank */
    theirNames: (string | null)[];
    /** blank for a moment, before the name that stays */
    isHeldBlank: boolean[];
    areLocked: boolean[];
    isMyProfitUp: boolean;
    areTheirProfitsUp: boolean[];
    /** the verdict has fallen: whoever lost hangs a notch lower */
    areDecided: boolean[];
    seriesUp: ('blank' | 'before' | 'after')[];
    isLeadShown: boolean;
    isOver: boolean;
  }
  const all = <Value,>(value: Value) => names.map(() => value);
  const start: Moment = {
    isMyNameUp: !!verdict,
    theirNames: verdict ? names : all(null),
    isHeldBlank: all(false),
    areLocked: all(!!verdict),
    isMyProfitUp: false,
    areTheirProfitsUp: all(false),
    areDecided: all(false),
    seriesUp: all(verdict ? 'before' : 'blank'),
    isLeadShown: false,
    isOver: false,
  };
  const end: Moment = {
    isMyNameUp: true,
    theirNames: names,
    isHeldBlank: all(false),
    areLocked: all(true),
    isMyProfitUp: true,
    areTheirProfitsUp: all(true),
    areDecided: all(true),
    seriesUp: all('after'),
    isLeadShown: !!verdict?.rivals.some(({isTurned}) => isTurned),
    isOver: true,
  };
  let now = $state.raw<Moment>(reducedMotion.matches ? end : start);
  /** the names a flap runs through at full speed on its way to the next one */
  let running: string[] = [];

  const at = <Value,>(values: Value[], index: number, value: Value) => values.with(index, value);
  const nameFrom = (turn: number) => everyoneElse[turn % everyoneElse.length];

  function planDraw() {
    const plan = planOf();
    plan.then(DRAW.myName, () => (now = {...now, isMyNameUp: true}));
    plan.wait(DRAW.beforeTheRun);
    names.forEach((name, index) => {
      const turnTo = (text: string | null) => (now = {...now, theirNames: at(now.theirNames, index, text)});
      if (everyoneElse.length > 1) {
        const first = index * 5;
        plan.then(0, () => {
          running = Array.from({length: DRAW.fastNames}, (_, turn) => nameFrom(first + turn));
          turnTo(nameFrom(first + DRAW.fastNames));
          running = [];
        });
        plan.wait(DRAW.fastRun);
        DRAW.slowingDown.forEach((gap, turn) =>
          plan.then(gap, () => turnTo(nameFrom(first + DRAW.fastNames + 1 + turn))),
        );
        plan.wait(DRAW.lastName);
      }
      plan.then(0, () => {
        turnTo(null);
        now = {...now, isHeldBlank: at(now.isHeldBlank, index, true)};
      });
      plan.then(DRAW.heldBlank, () => turnTo(name));
      plan.then(DRAW.nameLands, () => {
        now = {
          ...now,
          areLocked: at(now.areLocked, index, true),
          isHeldBlank: at(now.isHeldBlank, index, false),
        };
        haptic();
      });
      plan.then(DRAW.series, () => (now = {...now, seriesUp: at(now.seriesUp, index, 'after')}));
    });
    return plan.then(DRAW.rest, finish);
  }

  function planVerdict({rivals}: NonNullable<typeof verdict>) {
    const plan = planOf();
    const isWon = rivals.some(({outcome}) => outcome === 'won');
    const timing = isWon ? VERDICT.won : VERDICT.brief;
    plan.then(timing.mine, () => (now = {...now, isMyProfitUp: true}));
    rivals.forEach(({outcome}, index) => {
      plan.then(timing.theirs, () => (now = {...now, areTheirProfitsUp: at(now.areTheirProfitsUp, index, true)}));
      plan.then(timing.drop, () => {
        now = {...now, areDecided: at(now.areDecided, index, true)};
        if (outcome === 'won') haptic();
      });
      plan.then(timing.series, () => (now = {...now, seriesUp: at(now.seriesUp, index, 'after')}));
    });
    if (end.isLeadShown)
      plan.then(VERDICT.lead, () => {
        now = {...now, isLeadShown: true};
        haptic();
      });
    return plan.then(timing.rest, finish);
  }

  let stops: (() => void)[] = [];
  const stop = () => stops.splice(0).forEach((cancel) => cancel());
  function finish() {
    stop();
    now = end;
    onover();
    markRivalShowWatched(told.kind);
  }
  onDestroy(stop);

  /** it is worth watching only once it is in sight */
  const playInSight = (stage: HTMLElement) => {
    if (reducedMotion.matches) return void untrack(finish);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const plan = verdict ? planVerdict(verdict) : planDraw();
        stops = plan.moments.map(({after, run}) => afterPaced(after, run));
      },
      {threshold: 0.5},
    );
    observer.observe(stage);
    return () => observer.disconnect();
  };

  const face = (text: string | null) => (text === null ? BLANK_FACE : {upper: null, lower: text});
  const riffle = () => running.map((name) => face(name));
  const outcomeOf = (index: number) => (now.areDecided[index] ? verdict?.rivals[index].outcome : undefined);
  const haveILost = $derived(names.every((_, index) => outcomeOf(index) === 'lost'));
  const isTold = $derived(verdict ? now.areDecided.every(Boolean) : now.isOver);
  const title = $derived(
    verdict
      ? isTold
        ? verdictTitle(names, verdict, now.isLeadShown)
        : `Week ${told.weekNumber}, you against ${names.join(' and ')}`
      : isTold
        ? drawTitle(names)
        : `The draw for week ${told.weekNumber}`,
  );
  const text = told.kind === 'verdict' ? verdictText(names, told) : drawText(names, told);
  function scoreOf(index: number): [mine: string | null, theirs: string | null] {
    const rival = told.rivals[index];
    const moment = now.seriesUp[index];
    if (moment === 'blank') return [null, null];
    const {wins, losses} = 'series' in rival ? rival.series : rival[moment];
    return [String(wins), String(losses)];
  }
  const profitOf = (isUp: boolean, profit = 0) => face(isUp ? signed(profit) : null);
  const open = (memberId: string) => navigator.push({screen: 'member', memberId});
</script>

<section class={['stage', now.isLeadShown && 'lead']} in:rise={{y: 10}} {@attach playInSight}>
  <div class="title" aria-live="polite">
    {#key title}<h2 in:rise={{y: 10}}>{title}</h2>{/key}
  </div>
  <div class="pair" style:--rivals={names.length}>
    <div
      class={['side', 'me', now.areLocked.every(Boolean) && 'locked', !verdict && 'justDrawn', haveILost && 'dropped']}
    >
      <span class="swing">
        <span class="name">
          <FlapCard size="name" face={face(now.isMyNameUp ? (me()?.username ?? 'You') : null)} />
        </span>
        {#if verdict}
          <span class="profit"><FlapCard size="row" face={profitOf(now.isMyProfitUp, verdict.mine.profit)} /></span>
        {/if}
      </span>
    </div>
    {#each told.rivals as rival, index (rival.memberId)}
      {const score = $derived(scoreOf(index))}
      {const isAhead = $derived(now.isLeadShown && 'isTurned' in rival && rival.isTurned)}
      <span class={['series', isAhead && 'ahead']}>
        <FlapCard size="row" face={{...face(score[0]), isPicked: isAhead}} />
        <FlapCard size="row" face={face(score[1])} />
      </span>
      <button
        class={[
          'side',
          now.areLocked[index] && 'locked',
          !verdict && 'justDrawn',
          now.isHeldBlank[index] && 'drawnBack',
          outcomeOf(index) === 'won' && 'dropped',
        ]}
        disabled={!now.isOver}
        aria-label={now.isOver ? `Open ${names[index]}` : undefined}
        onclick={() => open(rival.memberId)}
      >
        <span class="swing">
          <span class="name"><FlapCard size="name" face={face(now.theirNames[index])} {riffle} /></span>
          {#if 'theirs' in rival}
            <span class="profit">
              <FlapCard size="row" face={profitOf(now.areTheirProfitsUp[index], rival.theirs.profit)} />
            </span>
          {/if}
        </span>
      </button>
    {/each}
  </div>
  <p class={[!now.isOver && 'unsaid']} aria-hidden={!now.isOver}>{text}</p>
  {#if onnext && now.isOver}
    <div in:fold><button class="button" id="seeDraw" onclick={onnext}>See this week’s rival</button></div>
  {/if}
  {#if !now.isOver}<button class="skip" id="skipRival" onclick={finish}><span>Skip</span></button>{/if}
</section>

<style>
  .stage {
    position: relative;
    margin: var(--space-3) 0 var(--space-5);
    padding: var(--space-4);
    border-radius: var(--radius-medium);
    background: var(--color-surface);
    box-shadow: var(--shadow-recess);
  }
  .title {
    display: grid;
    align-items: start;
    /* two lines from the start: the name that comes may need them */
    min-height: 2.3em;
    padding-right: var(--space-8);
    font: var(--font-title);
    font-stretch: var(--width-condensed);
  }
  h2 {
    font: inherit;
    font-stretch: inherit;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }
  .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: var(--space-3) var(--space-1);
    margin: var(--space-3) 0 var(--space-8);
    perspective: 620px;
  }
  .side {
    --turned-away: -34deg;
    --apart: 6px;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    transform: translateX(var(--apart)) rotateY(var(--turned-away));
    transition: transform 520ms var(--ease-spring);
  }
  .me {
    --turned-away: 34deg;
    --apart: -6px;
    grid-row: 1 / span var(--rivals);
  }
  /* blank: it draws back before the name that stays */
  .drawnBack {
    --turned-away: -48deg;
    --apart: 10px;
    transition: transform 700ms var(--ease-out);
  }
  .locked {
    transform: none;
  }
  .locked.justDrawn .swing {
    animation: lock 420ms var(--ease-out);
  }
  @keyframes lock {
    30% {
      transform: scale(1.07);
    }
  }
  .swing {
    display: grid;
    gap: 3px;
  }
  /* a loser's flap loses one of its two pins: it falls, swings once and hangs */
  .dropped {
    --hang: 4deg;
    --aside: 6px;
    transform-origin: 0 0;
    translate: var(--aside) 12px;
    rotate: var(--hang);
    animation: drop 760ms both;
  }
  .me.dropped {
    --hang: -4deg;
    --aside: -6px;
    transform-origin: 100% 0;
  }
  @keyframes drop {
    0% {
      translate: 0 0;
      rotate: 0deg;
      animation-timing-function: var(--ease-flap);
    }
    34% {
      translate: var(--aside) 12px;
      rotate: calc(var(--hang) * 1.9);
      animation-timing-function: var(--ease-out);
    }
    62% {
      translate: var(--aside) 12px;
      rotate: calc(var(--hang) * 0.5);
      animation-timing-function: ease-in-out;
    }
  }
  .name {
    display: block;
    height: calc(76 * var(--pt));
    --most-name-size: 1.875em;
  }
  .profit {
    display: block;
    height: calc(36 * var(--pt));
  }
  .series {
    display: grid;
    grid-template-columns: repeat(2, calc(28 * var(--pt)));
    gap: 2px;
    height: calc(44 * var(--pt));
    transition: transform 560ms var(--ease-spring);
  }
  .ahead {
    z-index: 1;
    transform: scale(1.25);
  }
  .lead .side {
    transform: translateX(6px);
  }
  .lead .me {
    transform: translateX(-6px);
  }
  p {
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
    overflow-wrap: anywhere;
    transition: opacity var(--duration-base) var(--ease-out);
  }
  .unsaid {
    opacity: 0;
  }
  .button {
    width: 100%;
    margin-top: var(--space-4);
  }
  .skip {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: flex-start;
    justify-content: flex-end;
    padding: var(--space-4);
    border: 0;
    background: none;
    font: var(--font-callout);
    font-weight: 600;
    color: var(--color-text-muted);
  }
  .skip:active {
    color: var(--color-text);
  }
  @media (prefers-reduced-motion: reduce) {
    .side,
    .series {
      transition: none;
    }
    .dropped,
    .locked.justDrawn .swing {
      animation: none;
    }
  }
</style>

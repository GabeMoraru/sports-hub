<!-- A group parlay on the machine that prints it: the lines printed so far rise out of it, its price stands on a flap on its
     front, and the lines still open wait under it. What changes while someone looks is played, one thing at a time: a line
     comes out with a pick, then whose it is, then the flap turns to what they all pay now; once it is locked the paper is
     torn off, stamped, and a copy goes to everyone on it. A tap ends what is playing. Plain stock, canary once it is my bet. -->
<script lang="ts" module>
  /** tickets that have been seen to turn canary, while the app is open */
  const turnedIds: string[] = [];
</script>

<script lang="ts">
  import {tick, untrack} from 'svelte';
  import {isFresh, type GroupLegView, type GroupView} from '../../../app/groupParlays.ts';
  import {hub} from '../../../app/hub.svelte.ts';
  import {haptic} from '../../../kit/haptics.ts';
  import {reducedMotion} from '../../../kit/motion.ts';
  import {fold} from '../../../kit/transitions.ts';
  import {MAX_GROUP_LEGS, MIN_GROUP_LEGS} from '../../../model/groupParlay.ts';
  import {formatPrice, parlayPrice, toAmerican, toDecimal} from '../../../model/odds.ts';
  import Face from '../Face.svelte';
  import FlapCard from '../FlapCard.svelte';
  import type {FlapFace} from '../flapFaces.ts';
  import {timeOrDay} from '../home/times.ts';
  import {nameOf} from '../names.ts';
  import Paper from '../Paper.svelte';
  import {reprint} from '../reprint.ts';
  import GroupStub from './GroupStub.svelte';
  import {dealCopy, ended, feedUp, follow, hold, jolt, runBack, slideToMe, tearOff, turnCanary} from './groupMoves.ts';

  let {view, now}: {view: GroupView; now: number} = $props();

  /** the ticket as it lies there: what `view` says, once each change has been played */
  let shown = $state.raw(untrack(() => beforeTheNews(view)));
  let price = $state(untrack(() => shown.price));
  /** what the machine is at, in words; '' at rest */
  let working = $state('');
  let said = $state('');
  let copies = $state.raw<string[]>([]);
  /** awaited while the ticket is locked in front of someone, pressed as it lands, and just there on any other */
  let stamp = $state<'awaited' | 'pressed' | 'there'>('there');

  let stage = $state<HTMLElement>();
  let paper = $state<HTMLElement>();
  let machine = $state<HTMLElement>();
  let blanks = $state<HTMLElement>();

  const isMine = $derived(!!shown.myBet);
  const blankLines = $derived(
    Array.from(
      {length: shown.isLocked ? 0 : MAX_GROUP_LEGS - shown.legs.length},
      (_, index) => shown.legs.length + index + 1,
    ),
  );
  const keyOf = ({leg}: GroupLegView) => leg.memberId + leg.pickedAt;

  /** opened a moment after something happened (my own pick, mostly): the ticket as it lay before, so it is still seen to happen */
  function beforeTheNews(next: GroupView): GroupView {
    if (reducedMotion.matches) return next;
    if (next.isLocked && isFresh(next.lockedAt)) return {...next, isLocked: false};
    const last = next.legs.at(-1);
    return !next.isLocked && last && isFresh(last.leg.pickedAt) ? withLegs(next, next.legs.slice(0, -1)) : next;
  }
  function withLegs(from: GroupView, legs: GroupLegView[]): GroupView {
    return {...from, legs, price: legs.length ? parlayPrice(legs.map((one) => one.price)) : 0};
  }

  let isPlaying = false;
  let isCut = false;
  let isGone = false;
  /** plays the way from what is shown to what there is, one line at a time */
  async function catchUp() {
    if (isPlaying) return;
    isPlaying = true;
    isCut = false;
    while (!isGone && shown !== view) {
      const next = view;
      const arrived = next.legs.find(({leg}) => !shown.legs.some((one) => one.leg.memberId === leg.memberId));
      const isStill = reducedMotion.matches || document.hidden || isCut;
      if (isStill || !(arrived || (next.isLocked && !shown.isLocked))) shown = next;
      else if (arrived) await printLine(next, arrived);
      else await lockUp(next);
      price = shown.price;
    }
    working = '';
    isPlaying = false;
  }
  $effect(() => {
    if (view !== shown) untrack(() => void catchUp());
  });
  $effect(() => () => void (isGone = true));

  async function printLine(next: GroupView, arrived: GroupLegView) {
    working = 'A pick is coming in';
    scrollToFoot('smooth');
    await hold(machine, shown.legs.length ? 520 : 260);
    const placesBefore = placesNow();
    // one line at a time, whatever else has come meanwhile
    const isOut = (one: GroupLegView) =>
      one === arrived || shown.legs.some((old) => old.leg.memberId === one.leg.memberId);
    shown = {...withLegs(next, next.legs.filter(isOut)), isLocked: false};
    await tick();
    scrollToFoot('instant');
    const {paper: top, machine: lip, line, under} = placesNow();
    follow(machine, placesBefore.machine - lip);
    follow(blanks?.parentElement ?? undefined, placesBefore.machine - lip);
    follow(stage?.nextElementSibling ?? undefined, placesBefore.under - under);
    // from where the paper stood, or for the very first line from inside the machine
    await ended(feedUp(paper, placesBefore.paper === null ? line : placesBefore.paper - top!));
    haptic();
    working = '';
    price = shown.price;
    said = `${nameOf(arrived.leg.memberId)} added ${arrived.label}. ${formatPrice(shown.price)} together.`;
    await hold(machine, 620);
  }
  /** a ticket longer than the screen: the machine is what to look at */
  function scrollToFoot(behavior: ScrollBehavior) {
    const scroller = stage?.closest('.scroller');
    scroller?.scrollTo({top: scroller.scrollHeight, behavior});
  }
  const placesNow = () => ({
    paper: paper?.firstElementChild ? paper.getBoundingClientRect().top : null,
    machine: machine?.getBoundingClientRect().top ?? 0,
    /** what the screen has under the ticket */
    under: stage?.nextElementSibling?.getBoundingClientRect().top ?? 0,
    line: paper?.lastElementChild?.getBoundingClientRect().height ?? 0,
  });

  async function lockUp(next: GroupView) {
    working = 'Locking it';
    scrollToFoot('smooth');
    await ended(runBack(blanks));
    const before = placesNow();
    stamp = 'awaited';
    shown = next;
    await tick();
    const after = placesNow();
    follow(machine, before.machine - after.machine);
    follow(stage?.nextElementSibling ?? undefined, before.under - after.under);
    await ended(feedUp(paper, before.paper! - after.paper!));
    await ended(tearOff(paper));
    stamp = 'pressed';
    haptic();
    await ended(jolt(paper));
    said = `Locked with ${next.legs.length} picks at ${formatPrice(next.price)}.`;
    await hold(machine, 420);
    if (isCut || isGone) return;
    copies = next.contributorIds.filter((id) => id !== hub.memberId);
    await tick();
    const dealt = [...(stage?.querySelectorAll('.copy') ?? [])];
    if (next.myLeg) void hold(machine, dealt.length ? 1050 : 0).then(() => !isCut && slideToMe(paper));
    await Promise.all(dealt.map((copy, index) => ended(dealCopy(copy, index, dealt.length))));
    copies = [];
  }

  function cutShort() {
    if (!isPlaying) return;
    isCut = true;
    for (const animation of stage?.getAnimations({subtree: true}) ?? []) animation.finish();
  }
  const tapToEnd = (element: HTMLElement) => {
    element.addEventListener('click', cutShort);
    return () => element.removeEventListener('click', cutShort);
  };

  /** the first time I see it as mine */
  const turn = (fromFoot: number) => (stock: HTMLElement) => {
    const {id} = view;
    if (turnedIds.includes(id)) return;
    const turning = turnCanary(stock, fromFoot);
    if (fromFoot === shown.legs.length) void ended(turning).then(() => turnedIds.push(id));
  };

  const faceOf = (value: number): FlapFace => ({upper: null, lower: value ? formatPrice(value) : ''});
  /** the prices on the way, evenly in what they pay */
  function riffle(from: FlapFace, to: FlapFace): FlapFace[] {
    const [before, after] = [Number(from.lower), Number(to.lower)];
    if (!before || !after) return [];
    return [0.2, 0.45, 0.65, 0.85].map((share) =>
      faceOf(toAmerican(toDecimal(before) + (toDecimal(after) - toDecimal(before)) * share)),
    );
  }
</script>

<div class={['machineRoom', isMine && 'mine', shown.isLocked && 'locked']} bind:this={stage} {@attach tapToEnd}>
  <div class="mouth">
    {#each copies as memberId, index (memberId)}
      <div class="copy" style:z-index={index} aria-hidden="true">
        <Paper plain edges="top" /><span>{nameOf(memberId)}’s copy</span>
      </div>
    {/each}
    <ol class="paper" bind:this={paper} aria-label="Picks so far">
      {#each shown.legs as one, index (keyOf(one))}
        {const {leg} = $derived(one)}
        <li out:fold>
          <Paper plain edges={index ? 'none' : 'top'} />
          {#if isMine}
            <span class="canary" aria-hidden="true" {@attach turn(shown.legs.length - index)}>
              <Paper edges={index ? 'none' : 'top'} />
            </span>
          {/if}
          <p class="pick" {@attach reprint(one.label + one.price)}>
            <span>{one.label}</span> <span class="price">{formatPrice(one.price)}</span>
          </p>
          <p class="whose">
            <span class="who">
              {#if leg.memberId}<Face memberId={leg.memberId} size="small" />{/if}
              <strong>{leg.memberId ? nameOf(leg.memberId) : 'Someone who left'}</strong>
            </span>
            <span class="game">{leg.gameLabel}, {timeOrDay(leg.gameStartsAt, now)}</span>
          </p>
        </li>
      {/each}
      {#if shown.isLocked}
        <li class="stubLine">
          <Paper plain edges="none" />
          {#if isMine}
            <span class="canary" aria-hidden="true" {@attach turn(0)}><Paper edges="none" /></span>
          {/if}
          <GroupStub id={shown.id} picks={shown.legs.length} {isMine} {stamp} />
        </li>
      {/if}
    </ol>
  </div>
  <div class="machine" bind:this={machine}>
    <p>
      <strong>
        {shown.isLocked ? `${shown.legs.length} picks` : `${shown.legs.length} of ${MAX_GROUP_LEGS} picks`}
      </strong>
      <span {@attach reprint(working)}>{working || (isMine ? 'The price you took' : 'Combined price')}</span>
    </p>
    <span class="flap"><FlapCard face={faceOf(price)} {riffle} /></span>
  </div>
  <div class="tray">
    <ol class="blanks" bind:this={blanks} aria-hidden="true">
      {#each blankLines as line (line)}
        <li>
          <span>{line}</span>{#if line === MIN_GROUP_LEGS}<span>needed to lock it</span>{/if}
        </li>
      {/each}
    </ol>
  </div>
  <p class="srOnly" role="status">{said}</p>
</div>

<style>
  .machineRoom {
    --stock: var(--color-paper-plain);
    --ink-soft: var(--color-paper-plain-ink-soft);
    --notch: 6px;
    position: relative;
    color: var(--color-paper-ink);
  }
  .mine {
    --ink-soft: var(--color-paper-ink-soft);
  }
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  /* paper shows above the slot; a little lower is behind the machine, which is on its way down as a line comes out */
  .mouth {
    position: relative;
    margin-inline: var(--space-2);
    clip-path: inset(-999px -999px -60px);
  }
  .paper li {
    position: relative;
    display: grid;
    gap: 5px;
    padding: 11px 16px 10px;
    /* a round bite at both ends of every perforation */
    mask:
      radial-gradient(circle at 0 100%, transparent var(--notch), black calc(var(--notch) + 0.5px)) left / 51% 100%
        no-repeat,
      radial-gradient(circle at 100% 100%, transparent var(--notch), black calc(var(--notch) + 0.5px)) right / 51% 100%
        no-repeat;
  }
  .paper li + li {
    mask:
      radial-gradient(circle at 0 0, transparent var(--notch), black calc(var(--notch) + 0.5px)) top left / 51% 51%
        no-repeat,
      radial-gradient(circle at 100% 0, transparent var(--notch), black calc(var(--notch) + 0.5px)) top right / 51% 51%
        no-repeat,
      radial-gradient(circle at 0 100%, transparent var(--notch), black calc(var(--notch) + 0.5px)) bottom left / 51%
        51% no-repeat,
      radial-gradient(circle at 100% 100%, transparent var(--notch), black calc(var(--notch) + 0.5px)) bottom right /
        51% 51% no-repeat;
  }
  .paper li + li::before,
  .blanks li + li::before {
    content: '';
    position: absolute;
    z-index: 1;
    inset: -1px 12px auto;
    border-top: 2px dotted var(--ink-soft);
    opacity: 0.7;
  }
  .pick,
  .whose {
    position: relative;
  }
  .canary {
    position: absolute;
    inset: 0;
  }
  .pick {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
    font: var(--font-title);
    font-weight: 850;
    font-stretch: var(--width-poster);
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
  }
  .price {
    flex: none;
    font-size: 0.86em;
    font-weight: 700;
  }
  .whose {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px var(--space-2);
    font: var(--font-callout);
    color: var(--ink-soft);
  }
  .who {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
  }
  .whose strong {
    min-width: 0;
    font-weight: 700;
    color: var(--color-paper-ink);
    overflow-wrap: anywhere;
  }
  .game {
    margin-left: auto;
    font-weight: 550;
    font-stretch: var(--width-condensed);
    white-space: nowrap;
  }

  /* enamel, with the slot the paper comes out of along its top */
  .machine {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: calc(68 * var(--pt));
    padding: 13px var(--space-3) 9px var(--space-4);
    border-radius: var(--radius-small);
    background: var(--color-surface-raised);
    color: var(--color-text);
    box-shadow: var(--shadow-raised);
  }
  .machine::before {
    content: '';
    position: absolute;
    inset: 0 5px auto;
    height: 5px;
    border-radius: 0 0 var(--radius-flap) var(--radius-flap);
    background: var(--color-seam);
  }
  .machine p {
    display: grid;
    min-width: 0;
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .machine strong {
    font: var(--font-headline);
    color: var(--color-text);
  }
  .flap {
    flex: none;
    width: calc(112 * var(--pt));
  }

  /* what is still on the roll: a line for every pick there is room for */
  .tray {
    position: relative;
    z-index: 1;
    margin-inline: var(--space-2);
    overflow: clip;
  }
  .blanks li {
    position: relative;
    display: flex;
    gap: var(--space-2);
    align-items: center;
    height: calc(24 * var(--pt));
    padding-inline: 16px;
    background: color-mix(in srgb, var(--stock) 84%, var(--color-background));
    font: var(--font-serial);
    color: var(--ink-soft);
  }

  .copy {
    position: absolute;
    inset: 0;
    color: var(--color-paper-ink);
  }
  /* one sheet on another */
  .copy,
  .locked .paper {
    filter: drop-shadow(0 1px 3px rgb(0 0 0 / 0.4));
  }
  .copy span:last-child {
    position: absolute;
    inset: 9px 16px auto;
    font: var(--font-ticket-row);
    font-stretch: var(--width-condensed);
  }
  .paper {
    position: relative;
    z-index: 9;
  }
</style>

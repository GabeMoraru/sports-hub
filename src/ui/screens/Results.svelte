<!-- Settled bets I haven't seen. A few are revealed one after another: the losses first, the biggest win last, then what
     they came to. A longer run is dealt onto one pile in seconds, and only its biggest wins get a show of their own
     (model/resultsDeal.ts). A tap anywhere ends what is playing, the next tap moves on, and "Skip all" goes to the total.
     Each is marked seen as it starts, so no show plays twice unless it is asked for ("Watch again", a win only).
     `betId`: that ticket alone, still if it was seen before. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {fade} from 'svelte/transition';
  import {hub} from '../../app/hub.svelte.ts';
  import {navigator} from '../../app/navigation.ts';
  import {chipsSoFar, markSeen, unseenResults} from '../../app/unseenResults.svelte.ts';
  import {haptic} from '../../kit/haptics.ts';
  import {REDUCED_FADE_MS} from '../../kit/motion.ts';
  import {rise} from '../../kit/transitions.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import {addReloadGuard} from '../../kit/update.ts';
  import {isUnsettled} from '../../model/limits.ts';
  import {dealResults} from '../../model/resultsDeal.ts';
  import type {Bet} from '../../model/types.ts';
  import {winSizeOf} from '../../model/winSize.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import PayoutCounter from '../parts/results/PayoutCounter.svelte';
  import ResultsRun from '../parts/results/ResultsRun.svelte';
  import ResultsTally from '../parts/results/ResultsTally.svelte';
  import {createReveal, type Reveal} from '../parts/results/reveal.svelte.ts';
  import {COUNT_MS} from '../parts/results/revealMoments.ts';
  import RevealStage from '../parts/results/RevealStage.svelte';
  import {createRun, type Run} from '../parts/results/run.svelte.ts';
  import RunningBankroll from '../parts/results/RunningBankroll.svelte';
  import type {Payout} from '../scenes/payout.ts';

  let {betId}: {betId?: string} = $props();

  /** fixed when the screen opens: bets that settle meanwhile wait for the next visit */
  let queue = $state.raw<Bet[] | null>(null);
  let shows = $state.raw<Bet[]>([]);
  let run = $state.raw<Run | null>(null);
  let reveal = $state.raw<Reveal | null>(null);
  let isTallied = $state(false);
  /** the run or the show that is on */
  const playing = $derived(isTallied ? null : (reveal ?? run));
  const next = $derived(reveal ? shows[shows.indexOf(reveal.bet) + 1] : shows[0]);
  const isWin = $derived(!!reveal && !!winSizeOf(reveal.bet));

  function show(bet: Bet, isStill = !unseenResults().some((one) => one.id === bet.id)) {
    markSeen(bet.id);
    reveal?.stop();
    reveal = createReveal(bet, {isStill, hasWall: () => isCounterReady});
    reveal.play();
  }
  let openedFor: string | undefined;
  $effect(() => {
    const bets = hub.myBets;
    const asksFor = betId ?? 'everything new';
    if (!bets) return;
    untrack(() => {
      if (queue && openedFor === asksFor) return;
      openedFor = asksFor;
      isTallied = false;
      reveal?.stop();
      run?.stop();
      reveal = run = null;
      const asked = bets.find((bet) => bet.id === betId && !isUnsettled(bet));
      queue = $state.snapshot(betId ? (asked ? [asked] : []) : unseenResults()) as Bet[];
      const deal = dealResults(queue);
      shows = deal.shows;
      if (deal.run.length) {
        run = createRun(deal.run, (bet) => markSeen(bet.id));
        run.play();
      } else if (shows.length) show(shows[0]);
    });
  });
  $effect(() => () => {
    untrack(() => reveal)?.stop();
    untrack(() => run)?.stop();
  });
  $effect(() => {
    const release = addReloadGuard(() => !!playing);
    return () => void release();
  });

  function advance() {
    haptic();
    if (!playing || !queue) return navigator.pop();
    if (!playing.isDone) return playing.finish();
    if (next) return show(next);
    if (queue.length > 1) return void (isTallied = true);
    navigator.pop();
  }
  function skipAll() {
    haptic();
    reveal?.stop();
    run?.stop();
    queue?.forEach((bet) => markSeen(bet.id));
    isTallied = true;
  }
  function watchAgain() {
    haptic();
    if (reveal) show(reveal.bet, false);
  }
  /** a tap on the show itself does what the button at the foot does; there is no gesture to learn */
  const tapAnywhere = (element: HTMLElement) => {
    const onClick = (event: MouseEvent) => {
      if (!(event.target as Element).closest('button') && !isTallied) advance();
    };
    element.addEventListener('click', onClick);
    return () => element.removeEventListener('click', onClick);
  };

  const buttonLabel = $derived.by(() => {
    if (!playing || !queue) return 'Done';
    if (!playing.isDone) return 'Skip';
    if (next) return 'Next result';
    return queue.length > 1 ? 'See the total' : 'Done';
  });
  const place = $derived.by(() => {
    if (!queue || !playing || queue.length < 2) return '';
    // the shows after a run are the last of them
    const at = reveal ? queue.length - shows.length + shows.indexOf(reveal.bet) + 1 : Math.max(1, run?.dealt ?? 0);
    return `${at} of ${queue.length}`;
  });

  // ---- what is paid, and what that makes the bankroll
  let payout = $state.raw<Payout | null>(null);
  let isCounterReady = false;
  let showHeight = $state(0);
  let buttonHeight = $state(0);
  let footerTop = $state(0);
  const coveredBottom = $derived(showHeight - footerTop);
  const isUnpaid = $derived.by(() => {
    if (!reveal || isTallied) return false;
    const {isPaid, isJudged} = reveal.moment;
    return !(isPaid || (isJudged && !isWin));
  });
  const chips = $derived(queue && chipsSoFar(queue, isUnpaid && reveal ? [reveal.bet] : []));
  const climbMs = $derived.by(() => {
    const size = reveal && winSizeOf(reveal.bet);
    return size && !reveal?.wasCutShort ? COUNT_MS[size] : 300;
  });
</script>

{#if queue && !queue.length}
  <Screen id="result" title="Results" onback={() => navigator.pop()}>
    <EmptyState title="No new results" text="When one of your bets settles, its result waits here for you." />
  </Screen>
{:else}
  <Screen id="result" title="Results" immersive onback={() => navigator.pop()}>
    <div class="show" bind:clientHeight={showHeight} {@attach tapAnywhere}>
      {#if queue}
        {#if isTallied}
          <div class="page" in:rise={{y: 24}}><ResultsTally bets={queue} /></div>
        {:else if reveal}
          <RevealStage {reveal} onpay={(next) => (payout = next)} />
        {:else if run}
          <ResultsRun {run} showsLeft={shows.length} />
        {/if}
        {#if shows.some((bet) => winSizeOf(bet)) && footerTop}
          <PayoutCounter
            payout={isTallied ? null : payout}
            isHurried={!!reveal?.wasCutShort}
            {coveredBottom}
            onready={() => (isCounterReady = true)}
          />
        {/if}
        <header class={[isTallied && 'overList']}>
          {#if place}
            {#key place}<span class="place" in:rise={{y: 6, duration: 160}}>{place}</span>{/key}
          {/if}
          {#if playing && (next || (run && !run.isDone && !reveal))}
            <button class="quiet" id="skipAll" onclick={skipAll} out:fade={{duration: REDUCED_FADE_MS}}>
              Skip all
            </button>
          {:else if playing?.isDone && isWin}
            <button class="quiet" id="watchAgain" onclick={watchAgain} in:fade={{duration: REDUCED_FADE_MS}}>
              Watch again
            </button>
          {/if}
          {#if chips !== null}<span class="chips"><RunningBankroll {chips} {climbMs} /></span>{/if}
        </header>
        <footer
          class={[isTallied && 'overList']}
          bind:clientHeight={buttonHeight}
          {@attach (footer) => {
            void [showHeight, buttonHeight];
            footerTop = footer.offsetTop;
          }}
        >
          <button class={['button', buttonLabel !== 'Skip' && 'primary']} id="advanceResult" onclick={advance}>
            {#key buttonLabel}<span in:rise={{y: 6, duration: 200}}>{buttonLabel}</span>{/key}
          </button>
        </footer>
      {/if}
    </div>
  </Screen>
{/if}

<style>
  .show,
  .page {
    position: absolute;
    inset: 0;
  }
  header {
    position: absolute;
    top: var(--top-clear);
    inset-inline: var(--page-gutter);
    z-index: 11;
    container: resultsBar / inline-size;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    height: 44px;
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .quiet {
    min-height: var(--tap-min);
    padding: 0 var(--space-3);
    white-space: nowrap;
    border: 0;
    background: none;
    font: var(--font-callout);
    font-weight: 600;
    color: var(--color-text);
  }
  .quiet:active {
    opacity: 0.6;
  }
  .place {
    white-space: nowrap;
  }
  .place + .quiet {
    padding-left: 0;
  }
  .quiet:first-child {
    margin-left: calc(var(--space-3) * -1);
  }
  .chips {
    margin-left: auto;
  }
  footer {
    z-index: 6;
    position: absolute;
    inset: auto var(--page-gutter) var(--bottom-clear);
  }
  footer .button {
    width: 100%;
  }
  /* the total's list goes under both ends of the screen */
  .overList::before {
    content: '';
    position: absolute;
    inset: calc(var(--space-6) * -1) calc(var(--page-gutter) * -1) calc(var(--bottom-clear) * -1);
    background: linear-gradient(transparent, var(--color-background) var(--space-6));
  }
  header.overList::before {
    inset: calc(var(--top-clear) * -1) calc(var(--page-gutter) * -1) calc(var(--space-3) * -1);
    background: linear-gradient(var(--color-background) calc(100% - var(--space-3)), transparent);
  }
  .overList > * {
    position: relative;
  }
</style>

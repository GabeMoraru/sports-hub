<!-- Settled bets I haven't seen, revealed one after another: the losses first, the biggest win last, then what they came
     to. A tap anywhere ends the one that is playing, the next tap moves on, and "Skip all" goes to the total. Each is
     marked seen as it starts, so no show plays twice. `betId`: that ticket alone, still if it was seen before. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {fade} from 'svelte/transition';
  import {gameById, hub} from '../../app/hub.svelte.ts';
  import {navigator} from '../../app/navigation.ts';
  import {markSeen, unseenResults} from '../../app/unseenResults.svelte.ts';
  import {haptic} from '../../kit/haptics.ts';
  import {REDUCED_FADE_MS} from '../../kit/motion.ts';
  import {rise} from '../../kit/transitions.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import {addReloadGuard} from '../../kit/update.ts';
  import {isUnsettled} from '../../model/limits.ts';
  import {betReason} from '../../model/reasons.ts';
  import type {Bet} from '../../model/types.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import {createReveal, type Reveal} from '../parts/results/reveal.svelte.ts';
  import {profitOf} from '../parts/results/revealMoments.ts';
  import ResultsTally from '../parts/results/ResultsTally.svelte';
  import RevealStage from '../parts/results/RevealStage.svelte';

  let {betId}: {betId?: string} = $props();

  /** fixed when the screen opens: bets that settle meanwhile wait for the next visit */
  let queue = $state.raw<Bet[] | null>(null);
  let reveal = $state.raw<Reveal | null>(null);
  let isTallied = $state(false);
  const index = $derived(queue && reveal ? queue.indexOf(reveal.bet) : 0);
  const isLast = $derived(!!queue && index === queue.length - 1);

  function show(bet: Bet) {
    const isStill = !unseenResults().some((one) => one.id === bet.id);
    markSeen(bet.id);
    reveal?.stop();
    reveal = createReveal(bet, {isStill});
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
      const asked = bets.find((bet) => bet.id === betId && !isUnsettled(bet));
      queue = $state.snapshot(betId ? (asked ? [asked] : []) : unseenResults()) as Bet[];
      if (queue.length) show(queue[0]);
    });
  });
  $effect(() => () => untrack(() => reveal)?.stop());
  $effect(() => {
    const release = addReloadGuard(() => !!reveal && !isTallied);
    return () => void release();
  });

  function advance() {
    haptic();
    if (!reveal || !queue || isTallied) return navigator.pop();
    if (!reveal.isDone) return reveal.finish();
    if (!isLast) return show(queue[index + 1]);
    if (queue.length > 1) return void (isTallied = true);
    navigator.pop();
  }
  function skipAll() {
    haptic();
    reveal?.stop();
    queue?.forEach((bet) => markSeen(bet.id));
    isTallied = true;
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
    if (!reveal || !queue || isTallied) return 'Done';
    if (!reveal.isDone) return 'Skip';
    if (!isLast) return 'Next result';
    return queue.length > 1 ? 'See the total' : 'Done';
  });
  const RESULT_WORDS: Partial<Record<Bet['status'], string>> = {won: 'Won', lost: 'Lost', push: 'Push'};
  const announcement = $derived.by(() => {
    if (!reveal?.moment.isJudged || isTallied) return '';
    const {bet} = reveal;
    const chips =
      bet.status === 'won' || bet.status === 'lost' ? `, ${Math.abs(profitOf(bet))} chips` : ', stake returned';
    return `${bet.legs[0].label}. ${RESULT_WORDS[bet.status] ?? 'Void'}${chips}. ${betReason(bet, gameById)}`;
  });
</script>

{#if queue && !queue.length}
  <Screen id="result" title="Results" onback={() => navigator.pop()}>
    <EmptyState title="No new results" text="When one of your bets settles, its result waits here for you." />
  </Screen>
{:else}
  <Screen id="result" title="Results" immersive onback={() => navigator.pop()}>
    <div class="show" {@attach tapAnywhere}>
      {#if reveal && queue}
        {#if isTallied}
          <div class="page" in:rise={{y: 24}}><ResultsTally bets={queue} /></div>
        {:else}
          <RevealStage {reveal} />
        {/if}
        <p class="srOnly" role="status">{announcement}</p>
        {#if !isTallied && queue.length > 1}
          <header>
            {#key index}<span in:rise={{y: 6}}>Result {index + 1} of {queue.length}</span>{/key}
            {#if !isLast}
              <button class="skipAll" id="skipAll" onclick={skipAll} out:fade={{duration: REDUCED_FADE_MS}}>
                Skip all
              </button>
            {/if}
          </header>
        {/if}
        <footer class={[isTallied && 'overList']}>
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
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 44px;
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .skipAll {
    min-height: var(--tap-min);
    padding: 0 var(--space-3);
    margin-right: calc(var(--space-3) * -1);
    border: 0;
    background: none;
    font: var(--font-callout);
    font-weight: 600;
    color: var(--color-text);
  }
  .skipAll:active {
    opacity: 0.6;
  }
  footer {
    position: absolute;
    inset: auto var(--page-gutter) var(--bottom-clear);
  }
  footer .button {
    width: 100%;
  }
  .overList::before {
    content: '';
    position: absolute;
    inset: calc(var(--space-6) * -1) calc(var(--page-gutter) * -1) calc(var(--bottom-clear) * -1);
    background: linear-gradient(transparent, var(--color-background) var(--space-6));
  }
  .overList .button {
    position: relative;
  }
</style>

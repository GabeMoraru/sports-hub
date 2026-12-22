<!-- An accepted All In: my chips hit the big board, it turns to say so, and the ticket prints under it. A tap skips to
     the ticket. Without WebGL, or with reduced motion, the board stands still and the ticket is simply there. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {hub} from '../../app/hub.svelte.ts';
  import {navigator, openTab} from '../../app/navigation.ts';
  import {arrive, DURATION, EASE} from '../../kit/motion.ts';
  import {afterPaced} from '../../kit/pace.svelte.ts';
  import Stage from '../../kit/stage/Stage.svelte';
  import Screen from '../../kit/ui/Screen.svelte';
  import EmptyState from '../parts/EmptyState.svelte';
  import FlapCard from '../parts/FlapCard.svelte';
  import Ticket from '../parts/Ticket.svelte';
  import {printOfBet} from '../parts/ticketPrint.ts';

  let {betId}: {betId: string} = $props();

  /** if the board never says it is up (a phone too slow, a scene that stalled), the ticket comes anyway */
  const LONGEST_WAIT_MS = 5000;
  const bet = $derived(hub.myBets?.find((one) => one.id === betId) ?? null);
  const print = $derived(bet && printOfBet(bet));
  const stake = $derived(bet?.stake ?? 0);

  let isPosted = $state(false);
  let panelHeight = $state(0);
  function post() {
    isPosted = true;
  }
  $effect(() => afterPaced(LONGEST_WAIT_MS, post));

  const TOP_CLEAR_FALLBACK_PX = 40;
  // the scene is made once, from what is known then (untrack below): a new one would start the moment over
  function boardScene(chips: number, coveredBottom: number) {
    return () =>
      import('../scenes/bigBoard.ts').then((module) => {
        const clearTop = clearance?.offsetHeight ?? TOP_CLEAR_FALLBACK_PX;
        return {default: module.bigBoardScene({chips, clearTop, coveredBottom, onPosted: post})};
      });
  }
  let clearance = $state<HTMLElement>();

  const riseUp = (panel: HTMLElement) => {
    if (isPosted)
      arrive(panel, [{transform: 'translateY(105%)'}, {transform: 'none'}], {
        duration: DURATION.slow,
        easing: EASE.sheet,
      });
  };
</script>

<Screen id="allIn" title="All in" immersive onback={() => navigator.pop()}>
  <div class="clearance" aria-hidden="true" bind:this={clearance}></div>
  {#if bet && print}
    {#if panelHeight}
      <div class="board">
        <Stage
          scene={untrack(() => boardScene(stake, panelHeight))}
          label="All in: {stake.toLocaleString('en-US')} chips on {print.pick}"
        >
          {#snippet fallback()}
            <div class="stageFallback" style:bottom="{panelHeight}px" {@attach post}>
              <div class="flaps"><FlapCard size="final" face={{upper: null, lower: 'ALL IN'}} /></div>
              <div class="flaps">
                <FlapCard size="final" face={{upper: null, lower: stake.toLocaleString('en-US')}} />
              </div>
            </div>
          {/snippet}
        </Stage>
      </div>
    {/if}
    {#if !isPosted}<button class="skip" id="skipAllIn" aria-label="Skip to the ticket" onclick={post}></button>{/if}
    <div class="area">
      <div class={['panel', !isPosted && 'waiting']} inert={!isPosted} bind:offsetHeight={panelHeight} {@attach riseUp}>
        <Ticket {print} />
        <button class="button primary" id="seeMyBets" onclick={() => openTab('bets')}>See my bets</button>
      </div>
    </div>
  {:else}
    <div class="gone">
      <EmptyState title="That bet isn’t here" text="It may still be on its way. Look in My bets.">
        {#snippet action()}
          <button class="button primary" id="seeMyBets" onclick={() => openTab('bets')}>See my bets</button>
        {/snippet}
      </EmptyState>
    </div>
  {/if}
</Screen>

<style>
  .clearance {
    position: absolute;
    top: 0;
    height: var(--top-clear);
  }
  .board,
  .skip {
    position: absolute;
    inset: 0;
  }
  .skip {
    width: 100%;
    height: calc(100% - var(--top-clear) - var(--bottom-clear));
    margin-top: var(--top-clear);
    padding: 0;
    border: 0;
    background: none;
  }
  /* on a short screen the ticket is printed shorter, and the board keeps its room */
  .area {
    container: tight / size;
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .panel {
    pointer-events: auto;
    position: absolute;
    inset: auto 0 0;
    display: grid;
    gap: var(--space-3);
    padding: 0 var(--page-gutter) var(--bottom-clear);
  }
  .panel .button {
    min-height: 54px;
  }
  .waiting {
    visibility: hidden;
  }
  .gone {
    padding: calc(var(--top-clear) + var(--space-6)) var(--page-gutter);
  }
  .stageFallback {
    position: absolute;
    inset: 0;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: var(--space-2);
  }
  .flaps {
    width: 60%;
  }
</style>

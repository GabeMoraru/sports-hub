<!-- My rival on Home: last week's verdict, then this week's draw, each told once; the two of us side by side the rest of
     the time. What was told stays up until Home is left or the week moves on. `isHeldBack`: something else is being told. -->
<script lang="ts">
  import {hub} from '../../../app/hub.svelte.ts';
  import {
    rivalBoard,
    rivalShowWaiting,
    settleVerdict,
    watchForVerdict,
    type RivalShow,
  } from '../../../app/rival.svelte.ts';
  import {viewTransition} from '../../../kit/motion.ts';
  import {focusNext} from '../../../kit/screenFocus.ts';
  import RivalBoard from './RivalBoard.svelte';

  let {isHeldBack}: {isHeldBack: boolean} = $props();

  $effect(watchForVerdict);
  $effect(settleVerdict);
  const waiting = $derived(rivalShowWaiting());
  const during = $derived(`${hub.week?.id} ${hub.week?.status}`);
  let told = $state.raw<{show: RivalShow; during: string} | null>(null);
  /** until it is over it gives way: to results that come in, or once another device has shown it */
  let isOver = $state(false);
  const show = $derived(told?.during === during && (isOver || waiting?.kind === told.show.kind) ? told.show : null);
  const tellNext = () => {
    told = waiting ? {show: waiting, during} : null;
    isOver = false;
  };
  $effect(() => {
    if (!show && waiting && !isHeldBack) tellNext();
  });
  /** from the verdict to the draw: a shorter board, so what is under it moves too */
  const goOn = () => {
    const change = viewTransition('fade', tellNext);
    void Promise.resolve(change?.finished).then(() => focusNext('#screen-home .stage h2'));
  };
  const board = $derived(waiting === null ? rivalBoard() : null);
</script>

{#if show}
  {#await import('./RivalStage.svelte')}
    <!-- its place, about as tall: what is under it does not move when it comes -->
    <div></div>
  {:then { default: RivalStage }}
    {#key show}
      <RivalStage
        {show}
        onover={() => (isOver = true)}
        onnext={show.kind === 'verdict' && waiting?.kind === 'draw' ? goOn : undefined}
      />
    {/key}
  {:catch}
    <!-- no connection: the next visit tells it -->
  {/await}
{:else if board}
  <RivalBoard {board} />
{/if}

<style>
  div {
    height: calc(220 * var(--pt));
    margin-top: var(--space-4);
  }
</style>

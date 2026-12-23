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
  import {glide} from '../../../kit/motion.ts';
  import RivalBoard from './RivalBoard.svelte';
  import RivalStage from './RivalStage.svelte';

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
  /** from the verdict to the draw: what is under the shorter board slides up to it */
  const goOn = (event: MouseEvent) => {
    const stage = (event.currentTarget as HTMLElement).closest('section')!;
    const home = stage.parentElement!;
    void glide(() => [...home.children].filter((one) => one !== stage), tellNext);
  };
  const board = $derived(waiting === null ? rivalBoard() : null);
</script>

{#if show}
  {#key show}
    <RivalStage
      {show}
      onover={() => (isOver = true)}
      onnext={show.kind === 'verdict' && waiting?.kind === 'draw' ? goOn : undefined}
    />
  {/key}
{:else if board}
  <RivalBoard {board} />
{/if}

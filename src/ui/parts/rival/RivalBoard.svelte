<!-- Me and my rival, face to face: our names on two flaps, the series between them, and what may be known of the week:
     their newest pick while betting is open, both profits once everyone's have turned over. A tap opens the rival. -->
<script lang="ts" module>
  /** the week whose profits have turned over on Home: they do it once */
  let turnedWeekId = '';
</script>

<script lang="ts">
  import {untrack} from 'svelte';
  import {hub} from '../../../app/hub.svelte.ts';
  import {navigator} from '../../../app/navigation.ts';
  import type {RivalBoard, RivalSide} from '../../../app/rival.svelte.ts';
  import {seriesWords, signed} from '../figures.ts';
  import FlapCard from '../FlapCard.svelte';
  import {BLANK_FACE} from '../flapFaces.ts';

  let {board}: {board: RivalBoard} = $props();

  const isOpen = $derived(hub.week?.status === 'open');
  const isTurning = $derived(!isOpen && untrack(() => turnedWeekId) !== hub.week?.id);
  $effect(() => {
    if (board.rivals.some(({profit}) => profit !== null) && hub.week) turnedWeekId = hub.week.id;
  });

  const face = (text: string | null) => (text === null ? BLANK_FACE : {upper: null, lower: text});
  const profitFace = ({profit}: RivalSide) => face(profit === null ? null : signed(profit));
  type Rival = RivalBoard['rivals'][number];
  const seriesOf = ({series}: Rival) => seriesWords(series) || 'First meeting';
  const pickOf = ({username, pick}: Rival) =>
    pick ? `${board.rivals.length > 1 ? `${username}’s` : 'Their'} newest pick: ${pick}` : '';
  const picks = $derived(board.rivals.map(pickOf).filter(Boolean));
  const weekOf = ({profit}: RivalSide) =>
    isOpen ? '' : profit === null ? 'Profit not shown yet.' : `${signed(profit)} chips this week.`;
</script>

<section aria-labelledby="rivalHeading">
  <div class="head">
    <h3 id="rivalHeading">{board.rivals.length > 1 ? 'Rivals of the week' : 'Rival of the week'}</h3>
    {#if board.rivals.length === 1}<span>{seriesOf(board.rivals[0])}</span>{/if}
  </div>
  <div class={['pair', board.rivals.length > 1 && 'several']} style:--rivals={board.rivals.length}>
    <div class="side me">
      <span class="name"><FlapCard size="name" face={face(board.me.username)} /></span>
      {#if !isOpen}
        <span class="srOnly">You: {weekOf(board.me)}</span>
        <span class="profit" aria-hidden="true">
          <FlapCard size="row" face={profitFace(board.me)} postDelay={isTurning ? 300 : undefined} />
        </span>
      {/if}
    </div>
    {#each board.rivals as rival, index (rival.memberId)}
      <span class="series" aria-hidden="true">
        <FlapCard size="row" face={face(String(rival.series.wins))} />
        <FlapCard size="row" face={face(String(rival.series.losses))} />
      </span>
      <button
        class="side"
        aria-label="{rival.username}, your rival. {seriesOf(rival)}. {weekOf(rival)}"
        onclick={() => navigator.push({screen: 'member', memberId: rival.memberId})}
      >
        <span class="name"><FlapCard size="name" face={face(rival.username)} /></span>
        {#if !isOpen}
          <span class="profit">
            <FlapCard size="row" face={profitFace(rival)} postDelay={isTurning ? 900 + index * 500 : undefined} />
          </span>
        {/if}
      </button>
    {/each}
  </div>
  {#if isOpen}
    {#each picks as pick (pick)}<p>{pick}</p>{:else}<p>The higher profit takes the week.</p>{/each}
  {/if}
</section>

<style>
  section {
    margin-top: var(--space-4);
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0 var(--space-3);
    margin-bottom: var(--space-2);
  }
  h3 {
    font: var(--font-headline);
  }
  .head span,
  p {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    gap: var(--space-2);
  }
  .side {
    display: grid;
    align-content: start;
    gap: var(--space-1);
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    text-align: center;
    transition: transform var(--duration-fast) var(--ease-out);
  }
  button.side:active {
    transform: scale(0.98);
  }
  .me {
    grid-row: 1 / span var(--rivals);
  }
  .several .me {
    align-content: center;
  }
  .name {
    display: block;
    height: calc(40 * var(--pt));
  }
  .profit {
    display: block;
    height: calc(34 * var(--pt));
  }
  .series {
    display: grid;
    grid-template-columns: repeat(2, calc(26 * var(--pt)));
    gap: 2px;
    height: calc(40 * var(--pt));
  }
  p {
    overflow: hidden;
    margin-top: var(--space-1);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>

<!-- Me and my rival, face to face: our names on two flaps, the series between them, and what may be known of the week:
     settled bets and their newest pick while betting is open, both profits once it has closed. A tap opens the rival. -->
<script lang="ts" module>
  /** the week whose profits have turned over on Home: they do it once */
  let turnedWeekId = '';
</script>

<script lang="ts">
  import {untrack} from 'svelte';
  import {hub} from '../../../app/hub.svelte.ts';
  import {navigator} from '../../../app/navigation.ts';
  import type {RivalBoard, RivalSide} from '../../../app/rival.svelte.ts';
  import {count, recordWords, signed} from '../figures.ts';
  import FlapCard from '../FlapCard.svelte';
  import {BLANK_FACE} from '../flapFaces.ts';
  import {seriesWith} from './rivalWords.ts';

  let {board}: {board: RivalBoard} = $props();

  const isOpen = $derived(hub.week?.status === 'open');
  const isTurning = $derived(!isOpen && untrack(() => turnedWeekId) !== hub.week?.id);
  $effect(() => {
    if (board.rivals.some(({profit}) => profit !== null) && hub.week) turnedWeekId = hub.week.id;
  });

  const face = (text: string | null) => (text === null ? BLANK_FACE : {upper: null, lower: text});
  const profitFace = ({profit}: RivalSide) => face(profit === null ? null : signed(profit));
  const betsOf = ({won, lost, pushed}: RivalSide) =>
    won + lost + pushed ? `${recordWords({wins: won, losses: lost, ties: pushed})} on bets` : 'No results yet';
  type Rival = RivalBoard['rivals'][number];
  function sentence({username, series, pick, morePicks}: Rival) {
    const lead = seriesWith(username, series) || `Your first week against ${username}`;
    if (!isOpen || !pick) return lead + '.';
    return `${lead}. On ${pick}${morePicks ? ` and ${morePicks} more` : ''}.`;
  }
  const weekOf = (side: RivalSide) =>
    isOpen
      ? betsOf(side)
      : side.profit === null
        ? 'profit not shown yet'
        : `${count(side.profit, 'chip')}${board.isLive ? ' if the games ended now' : ''}`;
</script>

<section aria-labelledby="rivalHeading">
  <div class="head">
    <h3 id="rivalHeading">{board.rivals.length > 1 ? 'Rivals of the week' : 'Rival of the week'}</h3>
    {#if board.isLive}<span class="live">Live, if the games ended now</span>{/if}
  </div>
  <div class={['pair', board.rivals.length > 1 && 'group']} style:--rivals={board.rivals.length}>
    <div class="side me">
      <span class="name"><FlapCard size="name" face={face(board.me.username)} /></span>
      {#if isOpen}<span class="bets">{betsOf(board.me)}</span>
      {:else}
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
        aria-label="{rival.username}, your rival. {weekOf(rival)}. {sentence(rival)}"
        onclick={() => navigator.push({screen: 'member', memberId: rival.memberId})}
      >
        <span class="name"><FlapCard size="name" face={face(rival.username)} /></span>
        {#if isOpen}<span class="bets">{betsOf(rival)}</span>
        {:else}
          <span class="profit">
            <FlapCard size="row" face={profitFace(rival)} postDelay={isTurning ? 900 + index * 500 : undefined} />
          </span>
        {/if}
      </button>
    {/each}
  </div>
  {#each board.rivals as rival (rival.memberId)}<p>{sentence(rival)}</p>{/each}
</section>

<style>
  section {
    margin: var(--space-3) 0 var(--space-5);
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
  .live,
  .bets,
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
  .group .me {
    align-content: center;
  }
  .name {
    display: block;
    height: calc(44 * var(--pt));
  }
  .profit {
    display: block;
    height: calc(34 * var(--pt));
  }
  .series {
    display: grid;
    grid-template-columns: repeat(2, calc(26 * var(--pt)));
    gap: 2px;
    height: calc(44 * var(--pt));
  }
  p {
    margin-top: var(--space-2);
    text-wrap: pretty;
    overflow-wrap: anywhere;
  }
  p + p {
    margin-top: 2px;
  }
</style>

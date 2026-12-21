<!-- The champion, up on the big board: it runs once per season for each member, then stands; "Run the board again" replays
     it, and a drag looks along it. Without WebGL the same letters go up on plain flaps. -->
<script lang="ts">
  import {hub, memberById} from '../../../app/hub.svelte.ts';
  import {isCrownWaiting, markCrownWatched} from '../../../app/table.svelte.ts';
  import {haptic} from '../../../kit/haptics.ts';
  import Stage from '../../../kit/stage/Stage.svelte';
  import {roundsOf, seedsOf} from '../../../model/bracket.ts';
  import type {Member, PlayoffMatch} from '../../../model/types.ts';
  import FlapCard from '../FlapCard.svelte';
  import {signed} from './tableFaces.ts';
  import {WALL_LETTERS, wallLines} from './wallLines.ts';

  let {champion, bracket}: {champion: Member; bracket: PlayoffMatch[]} = $props();

  const isMine = $derived(champion.id === hub.memberId);
  const lines = $derived(wallLines(champion.username));
  const rows = $derived([{text: 'CHAMPION', isName: false}, ...lines.map((text) => ({text, isName: true}))]);
  const seed = $derived(seedsOf(bracket).indexOf(champion.id) + 1);
  const final = $derived(bracket.find((match) => match.round === roundsOf(bracket))!);
  const isHigher = $derived(final.higherSeedId === champion.id);
  const beaten = $derived(memberById((isHigher ? final.lowerSeedId : final.higherSeedId) ?? '')?.username ?? 'Member');
  const score = $derived(
    isHigher ? [final.higherSeedProfit, final.lowerSeedProfit] : [final.lowerSeedProfit, final.higherSeedProfit],
  );

  // decided once, as the screen opens: marking it watched must not stop it halfway
  const shouldPlay = isCrownWaiting();
  let hasLanded = $state(!shouldPlay);
  const controls: {replay?: () => void} = {};
  function land() {
    if (hasLanded) return;
    hasLanded = true;
    markCrownWatched();
    haptic();
  }
  const loadWall = async () => {
    const {createWall} = await import('../../scenes/bracketWall.ts');
    return {default: createWall({rows, letters: WALL_LETTERS, isMine, shouldPlay, onlanded: land, controls})};
  };
</script>

{#snippet plainBoard()}
  <div class="plain" {@attach land}>
    {#each rows as { text, isName }, row (row)}
      {#each {length: WALL_LETTERS}, column (column)}
        <FlapCard
          face={{upper: null, lower: text[column] ?? '', isPicked: isName && isMine}}
          size="final"
          postDelay={shouldPlay ? (row * WALL_LETTERS + column) * 40 : undefined}
        />
      {/each}
    {/each}
  </div>
{/snippet}

<section class="champion">
  <div class={['board', lines.length > 1 && 'tall']}>
    {#key champion.username}
      <Stage scene={loadWall} label="The big board reads: Champion, {champion.username}" fallback={plainBoard} />
    {/key}
  </div>
  <div class={['words', !hasLanded && 'waiting']}>
    <h1>{isMine ? 'You won the season' : `${champion.username} won the season`}</h1>
    <p>
      The {seed} seed beat {beaten} in the final{score[0] !== null && score[1] !== null
        ? `, ${signed(score[0])} to ${signed(score[1])}`
        : ''}.
    </p>
    <button class="button" onclick={() => controls.replay?.()}>Run the board again</button>
  </div>
</section>

<style>
  .champion {
    margin-bottom: var(--space-6);
  }
  .board {
    height: 296px;
    margin: var(--space-1) calc(-1 * var(--page-gutter)) 0;
    background: var(--color-seam);
    overflow: hidden;
  }
  .tall {
    height: 340px;
  }
  .plain {
    display: grid;
    grid-template-columns: repeat(9, 1fr);
    align-content: center;
    gap: var(--space-1);
    height: 100%;
    padding: 0 var(--space-3);
  }
  .words {
    padding: var(--space-5) var(--space-1) 0;
    transition: opacity var(--duration-fast) var(--ease-out);
  }
  .waiting {
    opacity: 0;
  }
  h1 {
    font: var(--font-large-title);
    font-stretch: var(--width-condensed);
    overflow-wrap: anywhere;
    text-wrap: balance;
  }
  p {
    margin: var(--space-1) 0 var(--space-4);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
</style>

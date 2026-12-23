<!-- Two of my open bets: one that asks something of me first, then the ones with a game on, each with its live score and how
     the pick stands, then the next to start. The rest are a tap away, in My bets. A single's ticket opens its game, a
     parlay's opens My bets. -->
<script lang="ts">
  import {gameById, showLive} from '../../../app/hub.svelte.ts';
  import {navigator, openTab} from '../../../app/navigation.ts';
  import {fold, reorder} from '../../../kit/transitions.ts';
  import type {Bet, BetLeg} from '../../../model/types.ts';
  import {rowPrintOf} from '../followWords.ts';
  import Icon from '../Icon.svelte';
  import SectionHeading from '../SectionHeading.svelte';
  import TicketRow from '../TicketRow.svelte';
  import LiveLeg from './LiveLeg.svelte';

  let {bets}: {bets: Bet[]} = $props();

  const MOST_SHOWN = 2;
  const isLiveLeg = (leg: BetLeg) => leg.result === 'open' && gameById(leg.gameId)?.state === 'live';
  /** a held bet's game is on, but the bet is not */
  const isLive = (bet: Bet) => bet.status === 'open' && bet.legs.some(isLiveLeg);
  const needsAnswer = (bet: Bet) => bet.status === 'oddsChanged';
  const sorted = $derived(
    [...bets].sort(
      (a, b) =>
        Number(needsAnswer(b)) - Number(needsAnswer(a)) ||
        Number(isLive(b)) - Number(isLive(a)) ||
        a.legs[0].gameStartsAt - b.legs[0].gameStartsAt,
    ),
  );
  const shown = $derived(sorted.slice(0, MOST_SHOWN));
  const liveCount = $derived(bets.filter(isLive).length);
  const open = (bet: Bet) =>
    bet.legs.length === 1 && !needsAnswer(bet)
      ? navigator.push({screen: 'game', gameId: bet.legs[0].gameId})
      : openTab('bets');

  const liveGameIds = $derived(
    [...new Set(shown.flatMap((bet) => bet.legs.filter(isLiveLeg).map((leg) => leg.gameId)))].sort().join(' '),
  );
  $effect(() => {
    const releases = liveGameIds ? liveGameIds.split(' ').map(showLive) : [];
    return () => releases.forEach((release) => release());
  });
</script>

<SectionHeading title={bets.length === 1 ? 'Your open bet' : 'Your open bets'} />
<div class="tickets">
  {#each shown as bet (bet.id)}
    <div class="ticket" animate:reorder out:fold>
      <TicketRow print={isLive(bet) ? {...rowPrintOf(bet), detail: ''} : rowPrintOf(bet)} onclick={() => open(bet)} />
      {#if needsAnswer(bet)}
        <p class="problem">The odds changed. Accept or decline in My bets.</p>
      {/if}
      {#each bet.legs.filter(isLiveLeg) as leg (leg.marketId)}
        <LiveLeg {leg} isNamed={bet.legs.length > 1} isPlaced={bet.status === 'open'} />
      {/each}
    </div>
  {/each}
</div>
{#if bets.length > shown.length}
  <button class="all" id="allOpenBets" onclick={() => openTab('bets')}>
    All {bets.length} open bets{liveCount ? `, ${liveCount} live` : ''}<Icon name="chevron" />
  </button>
{/if}

<style>
  .tickets {
    display: grid;
    gap: var(--space-2);
  }
  .ticket {
    min-width: 0;
  }
  .problem {
    padding: var(--space-2) 0;
  }
  .all {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: var(--tap-min);
    padding: 0;
    border: 0;
    background: none;
    font: var(--font-callout);
    font-weight: 600;
    color: var(--color-text-muted);
    transition: color var(--duration-fast) var(--ease-out);
  }
  .all:active {
    color: var(--color-text);
  }
  .all :global(svg) {
    width: 18px;
    height: 18px;
  }
</style>

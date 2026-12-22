<!-- Over the bracket: my part in it, in one line, and what the week still holds. -->
<script lang="ts">
  import {hub, memberById} from '../../../app/hub.svelte.ts';
  import {isBettingClosed} from '../../../app/table.svelte.ts';
  import {isInMatch, pathOf, roundsOf} from '../../../model/bracket.ts';
  import {isUnsettled} from '../../../model/limits.ts';
  import {seasonTable} from '../../../model/table.ts';
  import type {PlayoffMatch} from '../../../model/types.ts';
  import {ROUND_NAMES} from './bracketWords.ts';
  import {dayAndTime} from './tableFaces.ts';
  import {count} from '../figures.ts';

  let {
    bracket,
    isProjected,
    leaderOf,
    round,
  }: {
    bracket: PlayoffMatch[];
    isProjected: boolean;
    leaderOf: (match: PlayoffMatch) => string | null;
    round: number | null;
  } = $props();

  const nameOf = (memberId: string | null) => memberById(memberId ?? '')?.username ?? 'Member';
  const match = $derived(bracket.find((one) => one.round === round && isInMatch(one, hub.memberId)));
  const opponent = $derived(
    match && nameOf(match.higherSeedId === hub.memberId ? match.lowerSeedId : match.higherSeedId),
  );
  const lastLoss = $derived(pathOf(bracket, hub.memberId).find((one) => one.winnerId && one.winnerId !== hub.memberId));
  const roundName = $derived(ROUND_NAMES[roundsOf(bracket) - (round ?? 1)]);
  const myRow = $derived(seasonTable(hub.standings ?? []).rows.find((row) => row.memberId === hub.memberId));

  const riding = $derived(
    (hub.myBets ?? [])
      .filter((bet) => bet.weekId === hub.week?.id && !bet.isPractice && isUnsettled(bet))
      .reduce((sum, bet) => sum + bet.stake, 0),
  );

  const title = $derived.by(() => {
    if (isProjected) return opponent ? `You’d play ${opponent}` : 'You’re outside the playoffs';
    if (match) {
      const leader = leaderOf(match);
      if (!leader) return `You play ${opponent}`;
      return leader === hub.memberId ? `You lead ${opponent}` : `You trail ${opponent}`;
    }
    if (lastLoss) return `${nameOf(lastLoss.winnerId)} knocked you out`;
    return roundName === 'Final' ? 'The final is on' : `The ${roundName.toLowerCase()} are on`;
  });
</script>

<div class="words">
  <h2>{title}</h2>
  <p>
    {#if isProjected}
      If the season ended today.
      {#if !opponent && myRow?.gamesFromLine}You’re {count(Math.abs(myRow.gamesFromLine), 'game')} short.{/if}
      {#if hub.week}Seeds are set after week seven; this is week {hub.week.number}.{/if}
    {:else if hub.week}
      {#if isBettingClosed()}
        The bigger profit goes on. Final {dayAndTime(hub.week.finalizesAt)}.
      {:else}
        {#if match && riding}You have {count(riding, 'chip')} riding.{/if}
        Everyone’s profit is revealed {dayAndTime(hub.week.bettingClosesAt)}, when betting closes.
      {/if}
    {/if}
  </p>
</div>

<style>
  .words {
    padding: var(--space-2) var(--space-1) var(--space-5);
  }
  h2 {
    font: var(--font-title);
    font-stretch: var(--width-figure);
    overflow-wrap: anywhere;
    text-wrap: balance;
  }
  p {
    margin-top: var(--space-1);
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
</style>

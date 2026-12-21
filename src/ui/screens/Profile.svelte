<!-- Profile: my season, worth being proud of. The trophy case with my season ticket, profit by week, the best win, and my record
     against everyone. Settings opens from the bar. -->
<script lang="ts">
  import {hub, me} from '../../app/hub.svelte.ts';
  import {mySeason, standingOf} from '../../app/mySeason.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import Icon from '../parts/Icon.svelte';
  import {ordinal, recordWords, signed} from '../parts/mine/progressWords.ts';
  import Rivals from '../parts/mine/Rivals.svelte';
  import {casePieces, TIER_NAMES, trophyPlaces} from '../parts/mine/trophies.ts';
  import TrophyCase from '../parts/mine/TrophyCase.svelte';
  import WeekBars from '../parts/mine/WeekBars.svelte';
  import SectionHeading from '../parts/SectionHeading.svelte';
  import TabScreen from '../parts/TabScreen.svelte';
  import {printOfBet} from '../parts/ticketPrint.ts';
  import TicketRow from '../parts/TicketRow.svelte';
  import {openSettings, openTicket, openUsername} from '../sheets/index.ts';

  const member = $derived(me());
  const season = $derived(mySeason());
  const standing = $derived(standingOf(hub.memberId));
  const total = $derived(hub.standings?.length ?? 0);
  const playedWeeks = $derived(!!season?.weeks.some((week) => week.settledBets > 0));
  const ticketLabel = $derived(
    member
      ? `${TIER_NAMES[member.tier]} season ticket for ${member.username}` +
          (standing ? `, ${ordinal(standing.rank)} of ${total}, record ${recordWords(standing)}` : '')
      : '',
  );
</script>

<TabScreen tab="profile" title="Profile">
  {#snippet actions()}
    <button class="barButton" id="openSettings" aria-label="Settings" onclick={openSettings}>
      <Icon name="settings" />
    </button>
  {/snippet}

  {#if member && season && hub.standings}
    <TrophyCase
      pieces={casePieces(season.honours, member, standing, total)}
      places={trophyPlaces(season.honours)}
      {ticketLabel}
    >
      <button class="button" id="changeUsername" onclick={openUsername}><Icon name="pencil" />Change username</button>
    </TrophyCase>

    <SectionHeading title="Profit by week">
      {#snippet aside()}{standing && playedWeeks ? `${signed(standing.totalProfit)} on finished weeks` : ''}{/snippet}
    </SectionHeading>
    {#if playedWeeks}
      <WeekBars weeks={season.weeks} />
      {#if !season.isWhole}
        <p class="note">Weeks further back than your last 100 bets aren’t shown.</p>
      {/if}
    {:else}
      <p class="note">Your first settled bet starts this chart.</p>
    {/if}

    <SectionHeading title="Best win">
      {#snippet aside()}
        {season.bets.wins} won, {season.bets.losses} lost{season.bets.pushes ? `, ${season.bets.pushes} pushed` : ''}
      {/snippet}
    </SectionHeading>
    {#if season.bestWin}
      {const best = $derived(season.bestWin)}
      <TicketRow print={printOfBet(best)} onclick={() => openTicket(best.id)} />
    {:else}
      <p class="note">Your biggest winner of the season is kept here.</p>
    {/if}

    <SectionHeading title="Head to head" />
    <Rivals />
  {:else if hub.week === null}
    <EmptyState
      title="The season hasn’t started"
      text="Your season ticket and trophies are printed in the first week."
    />
  {:else}
    <div class="blank" aria-busy="true" aria-label="Loading your season"></div>
  {/if}
</TabScreen>

<style>
  .note {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .blank {
    height: 480px;
    border-radius: var(--radius-flap);
    background: linear-gradient(var(--color-flap-top), var(--color-flap));
    box-shadow: var(--shadow-recess);
  }
</style>

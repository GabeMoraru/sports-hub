<!-- Standings: this week's table (live, by what may be seen) and the season's, with the playoff cutoff. When betting closes,
     everyone's profit turns over at once and the places follow: the week's one shared reveal, watched once. -->
<script lang="ts">
  import {hub} from '../../app/hub.svelte.ts';
  import {
    areBankrollsWaiting,
    isBettingClosed,
    markBankrollsWatched,
    profitIn,
    standingsView,
    weekRows,
  } from '../../app/table.svelte.ts';
  import {navigator} from '../../app/navigation.ts';
  import {hasTurnoverToWatch, turnoverBets} from '../../app/turnover.svelte.ts';
  import {isMySeasonHeld} from '../../app/unseenResults.svelte.ts';
  import {haptic} from '../../kit/haptics.ts';
  import {afterPaced} from '../../kit/pace.svelte.ts';
  import {seasonTable} from '../../model/table.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import Icon from '../parts/Icon.svelte';
  import PlateLink from '../parts/plate/PlateLink.svelte';
  import ResultsFirst from '../parts/ResultsFirst.svelte';
  import StretchLink from '../parts/stretch/StretchLink.svelte';
  import BracketLink from '../parts/table/BracketLink.svelte';
  import SeasonBoard from '../parts/table/SeasonBoard.svelte';
  import SeasonPlace from '../parts/table/SeasonPlace.svelte';
  import TableSkeleton from '../parts/table/TableSkeleton.svelte';
  import WeekPlace from '../parts/table/WeekPlace.svelte';
  import WeekTable from '../parts/table/WeekTable.svelte';
  import TabScreen from '../parts/TabScreen.svelte';
  import TabStrip, {sectionsBeside, tabPanel, turnIn} from '../parts/TabStrip.svelte';
  import {openScoring} from '../sheets/index.ts';

  /** a breath with the blank flaps, the flaps turning, and a beat to read them before the places follow */
  const TURN_AT_MS = 900;
  const PLACES_AT_MS = 2700;

  // the reveal is on the week's table: it opens there whatever was open last
  if (areBankrollsWaiting()) standingsView.tab = 'week';

  const isRevealing = $derived(areBankrollsWaiting());
  const isRevealOnScreen = $derived(isRevealing && standingsView.tab === 'week');
  const isClosed = $derived(isBettingClosed() && !isRevealing);
  let areTurned = $state(false);
  $effect(() => {
    if (!isRevealOnScreen) return;
    const stops = [
      afterPaced(TURN_AT_MS, () => {
        areTurned = true;
        haptic();
      }),
      afterPaced(PLACES_AT_MS, () => {
        markBankrollsWatched();
        haptic();
      }),
    ];
    return () => {
      stops.forEach((stop) => stop());
      areTurned = false;
    };
  });

  const rows = $derived(weekRows(isClosed));
  const table = $derived(seasonTable(hub.standings ?? []));
  const isLoading = $derived(hub.week === undefined || !hub.members || !hub.standings);
  // the middle of the reveal: the flaps have turned, the places not yet
  const turnedRows = $derived(isClosed ? rows : weekRows());
  const profitOf = (memberId: string) =>
    memberId === hub.memberId || isClosed || areTurned ? profitIn(turnedRows, memberId) : null;
  const TABLES = ['week', 'season'] as const;
</script>

<TabScreen
  tab="standings"
  title="Standings"
  sections={sectionsBeside('table', TABLES, standingsView.tab, (tab) => (standingsView.tab = tab))}
>
  {#snippet actions()}
    <button class="barButton" aria-label="How the season works" onclick={openScoring}><Icon name="help" /></button>
  {/snippet}
  {#if hub.week === null}
    <EmptyState title="The season hasn’t started" text="The table opens with the first week." />
  {:else}
    <div class="pinnedHead">
      <TabStrip
        label="Standings"
        panel="table"
        options={[
          ['week', 'This week'],
          ['season', 'Season'],
        ]}
        value={standingsView.tab}
        onchange={(tab) => (standingsView.tab = tab)}
      />
    </div>
    {#if isLoading}
      <div {...tabPanel('table', standingsView.tab)}><TableSkeleton /></div>
    {:else}
      {#key standingsView.tab}
        <div {...tabPanel('table', standingsView.tab)} {@attach turnIn(TABLES.indexOf(standingsView.tab))}>
          {#if standingsView.tab === 'week'}
            <WeekPlace {rows} {isClosed} {isRevealing} />
            <StretchLink />
            {#if isClosed && turnoverBets()?.length}
              <button class="again" id="openTurnover" onclick={() => navigator.push({screen: 'turnover'})}>
                <Icon name="replay" />{hasTurnoverToWatch()
                  ? 'Turn over everyone’s bets'
                  : 'Watch everyone’s bets turn over again'}
              </button>
            {/if}
            {#if hub.week?.stage === 'playoffs' && !isMySeasonHeld()}<BracketLink /><PlateLink />{/if}
            <WeekTable {rows} {profitOf} {isClosed} />
          {:else if isMySeasonHeld()}
            <ResultsFirst what="The season’s table" />
          {:else}
            <SeasonPlace {table} />
            <BracketLink />
            <PlateLink />
            <SeasonBoard {table} />
          {/if}
        </div>
      {/key}
    {/if}
  {/if}
</TabScreen>

<style>
  .again {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--tap-min);
    margin: calc(var(--space-3) * -1) 0 var(--space-3);
    padding: 0;
    border: 0;
    background: none;
    font: var(--font-callout);
    font-weight: 600;
    color: var(--color-text-muted);
    text-align: left;
  }
  .again:active {
    color: var(--color-text);
  }
</style>

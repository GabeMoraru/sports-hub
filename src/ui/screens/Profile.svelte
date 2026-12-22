<!-- Profile: my season, worth being proud of, and the ones before it. The trophy case with my season ticket, profit by week,
     and my record against everyone. What waits in the results says nothing here. Settings opens from the bar. -->
<script lang="ts">
  import {seasonNumber, winningRun, usernameOf} from '../../app/crowning.ts';
  import {hub, me, memberById, showHistory, showSeason} from '../../app/hub.svelte.ts';
  import {mySeason, standingOf} from '../../app/mySeason.ts';
  import {navigator} from '../../app/navigation.ts';
  import {weeksWithRecap} from '../../app/recap.svelte.ts';
  import {isMySeasonHeld} from '../../app/unseenResults.svelte.ts';
  import {afterPaced} from '../../kit/pace.svelte.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import Icon from '../parts/Icon.svelte';
  import Rivals from '../parts/mine/Rivals.svelte';
  import {engravedRun} from '../parts/crowning/crownWords.ts';
  import {casePieces, pastPlaces, TIER_NAMES, trophyPlaces} from '../parts/mine/trophies.ts';
  import TrophyCase from '../parts/mine/TrophyCase.svelte';
  import WeekBars from '../parts/mine/WeekBars.svelte';
  import SectionHeading from '../parts/SectionHeading.svelte';
  import TabScreen from '../parts/TabScreen.svelte';
  import {openSettings, openUsername} from '../sheets/index.ts';
  import {ordinal, recordWords, signed} from '../parts/figures.ts';

  $effect(() => (hub.memberId ? showHistory(hub.memberId) : undefined));
  // the case is built once: with the past seasons in it, unless the server can't be asked
  const member = $derived(me());
  const season = $derived(mySeason());
  /** the seasons I won, for the run on the back of each cup */
  const wonKey = $derived(
    season?.past
      .filter(({end}) => end.championId === hub.memberId)
      .map(({seasonId}) => seasonId)
      .join(' ') ?? '',
  );
  $effect(() => {
    const stops = wonKey ? wonKey.split(' ').map((seasonId) => showSeason(seasonId)) : [];
    return () => stops.forEach((stop) => stop());
  });
  /** a won season that does not come must not keep the case shut: its cup then has a plain back */
  let hasWaited = $state(false);
  $effect(() => afterPaced(3000, () => (hasWaited = true)));
  const isHistoryIn = $derived(
    hub.isOffline ||
      hub.isStale ||
      (hub.history[hub.memberId ?? ''] !== undefined &&
        (hasWaited || !wonKey || wonKey.split(' ').every((seasonId) => hub.finishedSeasons[seasonId]))),
  );
  function cupOf(seasonId = hub.week?.seasonId) {
    if (!seasonId || !member) return undefined;
    const won = winningRun(seasonId, member.id);
    return {
      username: member.username,
      season: `Season ${seasonNumber(seasonId)}`,
      run: won ? engravedRun(won.seed, won.run, usernameOf) : [],
    };
  }
  // my place and record would give away a week I have not watched
  const isHeld = $derived(isMySeasonHeld());
  const standing = $derived(isHeld ? null : standingOf(hub.memberId));
  const total = $derived(hub.standings?.length ?? 0);
  const playedWeeks = $derived(!!season?.weeks.some((week) => week.settledBets > 0 || week.isHeld));
  const isTotalHeld = $derived(!!season?.weeks.some((week) => week.isHeld && week.when === 'past'));
  const recaps = $derived(weeksWithRecap(season?.weeks ?? []));
  const openRecap = (number: number) =>
    hub.week && navigator.push({screen: 'recap', seasonId: hub.week.seasonId, number});
  const isOnPhone = (betId: string) => !!hub.myBets?.some((bet) => bet.id === betId);
  const nameOf = (memberId: string) => memberById(memberId)?.username ?? null;
  const betsSettled = $derived.by(() => {
    const {wins = 0, losses = 0, pushes = 0} = season?.bets ?? {};
    return `Bets this season: ${wins} won, ${losses} lost${pushes ? `, ${pushes} pushed` : ''}.`;
  });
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

  {#if member && season && hub.standings && isHistoryIn}
    <TrophyCase
      pieces={casePieces(season.honours, member, standing, total, season.past, isHeld, cupOf)}
      places={[...trophyPlaces(season.honours, isOnPhone), ...pastPlaces(season.past, member.id, nameOf)]}
      {ticketLabel}
    >
      <button class="button" id="changeUsername" onclick={openUsername}><Icon name="pencil" />Change username</button>
    </TrophyCase>

    <SectionHeading title="Profit by week">
      {#snippet aside()}{standing && playedWeeks && !isTotalHeld
          ? `${signed(standing.totalProfit)} on finished weeks`
          : ''}{/snippet}
    </SectionHeading>
    {#if playedWeeks}
      <WeekBars weeks={season.weeks} openable={recaps} onopen={openRecap} />
      <p class="note">{betsSettled}{recaps.length ? ' Tap a week’s number for its recap.' : ''}</p>
      {#if !season.isWhole}
        <p class="note">Weeks from before Sports Hub kept them aren’t shown.</p>
      {/if}
    {:else}
      <p class="note">Your first settled bet starts this chart.</p>
    {/if}

    <SectionHeading title="Head to head" />
    {#if isHeld}<p class="note">Shows after your results.</p>{:else}<Rivals />{/if}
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

<!-- Home: the week at a glance, one thing first. Results waiting come before anything and nothing else asks for a tap
     meanwhile. Then a season's crowning, and the Plate after it; or what the playoffs have just done to me and, under it, the recap of the week that
     did it (never before the crowning, which it would give away). Then the week: everyone's bets, face down, once betting has closed; my rival; my open bets while one of them is live,
     else where I stand (my match in the playoffs, or my place for the Plate) with my bets under it, what the week still needs to count, the boosted
     game, an invite while few are in, and what everyone else is up to. -->
<script lang="ts" module>
  /** the board as it was last posted: it turns over again only when it says something new */
  let postedBoard = '';
</script>

<script lang="ts">
  import {untrack} from 'svelte';
  import appConfig from '../../../app.config.ts';
  import {beatWaiting, crownWaiting, isClinchWaiting, markBeatWatched} from '../../app/crowning.ts';
  import {serverNow} from '../../app/clock.svelte.ts';
  import {isBettingOpen, myPlayoffs, plateBoard, standingRows} from '../../app/homeWeek.ts';
  import {gameById, hub, me} from '../../app/hub.svelte.ts';
  import {boostedGame, isOutOfChips, myWeek} from '../../app/mySeason.ts';
  import {navigator, openTab} from '../../app/navigation.ts';
  import {isNewsWaiting} from '../../app/news.ts';
  import {feedUntold, plateWaiting} from '../../app/plate.ts';
  import {recapWaiting, watchForRecap} from '../../app/recap.svelte.ts';
  import {areBankrollsWaiting} from '../../app/table.svelte.ts';
  import {isTurnoverWaiting} from '../../app/turnover.svelte.ts';
  import {unseenResults} from '../../app/unseenResults.svelte.ts';
  import {afterPaced} from '../../kit/pace.svelte.ts';
  import type {PlayoffBeat} from '../../model/crowning.ts';
  import {BOOSTS_PER_WEEK, isUnsettled} from '../../model/limits.ts';
  import {isBetLive} from '../../model/progress.ts';
  import {later} from '../laterScreens.svelte.ts';
  import CrownWaiting from '../parts/crowning/CrownWaiting.svelte';
  import RoundBeat from '../parts/crowning/RoundBeat.svelte';
  import {showClinchFirst} from '../parts/crowning/showClinchFirst.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import CountedWeek from '../parts/home/CountedWeek.svelte';
  import Feed from '../parts/home/Feed.svelte';
  import {joiningWords} from '../parts/home/joiningWords.ts';
  import MatchBoard from '../parts/home/MatchBoard.svelte';
  import MyTickets from '../parts/home/MyTickets.svelte';
  import PostClock from '../parts/home/PostClock.svelte';
  import RecapWaiting from '../parts/home/RecapWaiting.svelte';
  import StandingBoard from '../parts/home/StandingBoard.svelte';
  import {dayAndTime} from '../parts/home/times.ts';
  import WaitingSlips from '../parts/home/WaitingSlips.svelte';
  import {isFewMembers} from '../parts/invite/inviteWords.ts';
  import PlateBoard from '../parts/plate/PlateBoard.svelte';
  import PlateWaiting from '../parts/plate/PlateWaiting.svelte';
  import RivalOfTheWeek from '../parts/rival/RivalOfTheWeek.svelte';
  import StretchLink from '../parts/stretch/StretchLink.svelte';
  import SectionHeading from '../parts/SectionHeading.svelte';
  import TabScreen from '../parts/TabScreen.svelte';

  /** Decided as Home opens, or is come back to, and kept while the week goes on: nothing changes places under a finger.
      Once betting is closed the places lead: the week is being decided. */
  let order = $state.raw<{during: string; doBetsLead: boolean} | null>(null);

  const MINUTE = 60_000;
  let now = $state(serverNow());
  $effect(() => {
    // on the minute, and at once after the phone was asleep
    const onReturn = () => {
      if (document.hidden) return;
      now = serverNow();
      order = null;
    };
    document.addEventListener('visibilitychange', onReturn);
    const cancel = afterPaced(MINUTE - (now % MINUTE), () => (now = serverNow()));
    return () => {
      cancel();
      document.removeEventListener('visibilitychange', onReturn);
    };
  });

  const week = $derived(hub.week);
  const isOpen = $derived(isBettingOpen());
  const waiting = $derived(unseenResults().length);
  $effect(watchForRecap);
  const recap = $derived(recapWaiting());
  const mine = $derived(myWeek());
  const rows = $derived(standingRows());
  const playoffs = $derived(myPlayoffs());
  const openBets = $derived((hub.myBets ?? []).filter(isUnsettled));
  const weekBets = $derived((hub.myBets ?? []).filter((bet) => bet.weekId === week?.id));
  // someone with nothing to bet is offered nothing, seen or not
  const canBet = $derived(isOpen && !isOutOfChips());
  const joined = $derived(week ? joiningWords(week, me()?.joinedAt) : null);
  const isAlone = $derived(hub.members?.length === 1);
  const boosted = $derived(canBet ? boostedGame() : null);

  const during = $derived(`${week?.id} ${isOpen}`);
  const doBetsLead = $derived(order?.during === during && order.doBetsLead);
  $effect.pre(() => {
    const areGamesKnown = openBets.every((bet) => bet.legs.every((leg) => gameById(leg.gameId)));
    if (order?.during === during || !hub.myBets || !week || !areGamesKnown) return;
    order = {during, doBetsLead: isOpen && openBets.some((bet) => isBetLive(bet, gameById))};
  });

  const crownId = $derived(crownWaiting());
  const plateId = $derived(plateWaiting());
  $effect(showClinchFirst);
  /** told once: it stays up until Home is left, or its week is over (a Home Screen app can stay on Home for days) */
  let told = $state.raw<{beat: PlayoffBeat; weekId: string} | null>(null);
  const beat = $derived(week?.stage === 'playoffs' && told?.weekId === week.id ? told.beat : null);
  $effect(() => {
    const next = beatWaiting();
    if (!next || !week || isClinchWaiting()) return;
    told = {beat: next, weekId: week.id};
    untrack(() => markBeatWatched(next));
  });

  /** out of the bracket: Home does not ask for a bet from here on */
  /** and in it for the Plate: what my week does still counts for something */
  const plate = $derived(plateBoard());
  const isKnockedOut = $derived(!!playoffs && !playoffs.match);
  /** no news, and still in it: only then does Home put a bet forward */
  const isQuiet = $derived(isNewsWaiting() === false && !beat && !isKnockedOut);

  const boardSays = $derived(rows && mine ? JSON.stringify([week?.id, rows, playoffs, plate]) : '');
  const isPosting = $derived(!!boardSays && untrack(() => postedBoard) !== boardSays);
  $effect(() => {
    if (boardSays) postedBoard = boardSays;
  });
</script>

<!-- the code of this and of what else asks for `later` comes with the other screens', a moment later: a launch does not wait for it -->
{#snippet inviteFriends()}{#if later.screens}<later.screens.InviteFriends />{/if}{/snippet}

<TabScreen tab="home" title={appConfig.name}>
  {#if waiting}
    <WaitingSlips
      id="seeResults"
      count={waiting}
      title={waiting === 1 ? 'A result is in' : `${waiting} results are in`}
      text={waiting === 1 ? 'See how it went' : 'See how they went'}
      onopen={() => navigator.push({screen: 'result'})}
    />
  {/if}
  {#if beat}<RoundBeat {beat} />{/if}
  {#if crownId}<CrownWaiting seasonId={crownId} />{:else if plateId}<PlateWaiting
      seasonId={plateId}
    />{:else if recap}<RecapWaiting kept={recap} />{/if}

  {#if week === null}
    <EmptyState
      title="The season hasn’t started"
      text="When week 1 opens, everyone gets the same 1,000 chips and the board goes live."
    />
    {#if hub.members?.length}
      <SectionHeading title={hub.members.length === 1 ? 'You’re the first one in' : `${hub.members.length} are in`} />
      <ul class="members">
        {#each hub.members as member (member.id)}
          <li>
            <button onclick={() => navigator.push({screen: 'member', memberId: member.id})}>{member.username}</button>
          </li>
        {/each}
      </ul>
      {#if isFewMembers(hub.members)}{@render inviteFriends()}{/if}
    {/if}
  {:else}
    {#if week}<PostClock {week} {now} />{:else}<div class="clockSpace"></div>{/if}
    {#if isTurnoverWaiting()}
      <WaitingSlips
        id="seeTurnover"
        count={3}
        isPlain
        title="Betting is closed"
        text="Turn over everyone’s bets"
        onopen={() => navigator.push({screen: 'turnover'})}
      />
    {/if}
    <RivalOfTheWeek isHeldBack={!!beat || isClinchWaiting()} />
    {#if !isTurnoverWaiting()}<StretchLink />{/if}
    {#if doBetsLead && openBets.length}<MyTickets bets={openBets} />{/if}

    {#if isClinchWaiting()}
      <!-- the bracket says first whom I play -->
    {:else if playoffs?.match}
      <MatchBoard match={playoffs.match} {isPosting} />
    {:else if playoffs && (crownId || beat?.kind === 'wentOut')}
      <!-- told above -->
    {:else if playoffs && plate}
      <PlateBoard rows={plate} out={playoffs.lostIn} isBettingOpen={isOpen} {isPosting} />
    {:else if playoffs}
      <EmptyState title={playoffs.headline} text={playoffs.text}>
        {#snippet action()}
          <!-- until my results are seen, the bracket says no more than this does -->
          {#if !waiting}
            <button class="button" id="seeBracket" onclick={() => navigator.push({screen: 'bracket'})}>
              See the bracket
            </button>
          {/if}
        {/snippet}
      </EmptyState>
    {:else}
      <StandingBoard {rows} isBettingOpen={isOpen || !week || areBankrollsWaiting()} {isPosting} />
      {#if joined}<p class="note">{joined}</p>{/if}
      {#if isAlone}{@render inviteFriends()}{/if}
    {/if}

    {#if week && mine?.isOut}
      <div class="note">
        <p class="strong">You’re out of chips for this week</p>
        <p>
          Everyone starts level again with 1,000 on {dayAndTime(week.finalizesAt)}. Until then your bets are practice:
          tracked, never counted.
        </p>
      </div>
    {/if}
    {#if openBets.length}
      {#if !doBetsLead}<MyTickets bets={openBets} />{/if}
    {:else if hub.myBets && canBet && !waiting && !isKnockedOut}
      <EmptyState
        title={weekBets.length
          ? 'Nothing riding right now'
          : week?.number === 1
            ? 'Your first bet'
            : 'No bets yet this week'}
        text={weekBets.length
          ? 'Your open bets show here with their live scores.'
          : 'Tap a price on the odds board and it goes on your bet slip. Your open bets show here with their live scores.'}
      >
        {#snippet action()}
          <button
            class={['button', !weekBets.length && isQuiet && 'primary']}
            id="goToOdds"
            onclick={() => openTab('odds')}
          >
            See the odds
          </button>
        {/snippet}
      </EmptyState>
    {/if}

    {#if !waiting && later.screens}<later.screens.CardLink />{/if}

    {#if mine && (!isKnockedOut || (plate && beat?.kind !== 'wentOut'))}
      <CountedWeek week={mine} isPlayoffs={week?.stage === 'playoffs'} isForPlate={!!plate} />
    {/if}

    {#if boosted}
      {#snippet boostNote()}{mine?.isGameBoostLeft
          ? `On top of your ${BOOSTS_PER_WEEK} this week`
          : 'Extra boost used'}{/snippet}
      <SectionHeading title="Boosted game" aside={boostNote} />
      <div class="boosted">
        <div class="columns" aria-hidden="true">
          <span></span><span>Spread</span><span>Total</span><span>Moneyline</span>
        </div>
        {#if later.screens}<later.screens.BoardGame game={boosted} />{/if}
      </div>
    {/if}

    {#if !playoffs && !isAlone && isFewMembers(hub.members)}{@render inviteFriends()}{/if}
    <Feed items={feedUntold()} {now} />
  {/if}
</TabScreen>

<style>
  .clockSpace {
    height: 46px;
  }
  .note {
    margin-top: var(--space-4);
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .strong {
    margin-bottom: 2px;
    font: var(--font-headline);
    color: var(--color-text);
  }
  .members {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .members button {
    min-width: var(--tap-min);
    min-height: var(--tap-min);
    padding: 0;
    border: 0;
    background: none;
    font: var(--font-team);
    font-stretch: var(--width-condensed);
    color: var(--color-text-muted);
    text-align: left;
  }
  .members button:active {
    color: var(--color-text);
  }
  .boosted {
    --flap-column: clamp(66px, 18.5vw, 76px);
    /* as wide as the odds board: three columns need it */
    margin-inline: calc(var(--space-1) * -1);
  }
  .columns {
    display: grid;
    grid-template-columns: 1fr repeat(3, var(--flap-column));
    gap: var(--space-1);
    font: var(--font-caption);
    font-size: min(0.8125em, 3.9vw);
    text-align: center;
    color: var(--color-text-muted);
  }
</style>

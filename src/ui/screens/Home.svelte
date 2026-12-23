<!-- Home: the week at a glance. Which parts show, and in which order, is model/homeOrder.ts's to say; this gathers what it
     goes by and draws each part. What waits to be watched is told one thing at a time. -->
<script lang="ts" module>
  /** the board as it was last posted: it turns over again only when it says something new */
  let postedBoard = '';
</script>

<script lang="ts">
  import {untrack} from 'svelte';
  import appConfig from '../../../app.config.ts';
  import {beatWaiting, crownWaiting, isClinchWaiting, markBeatWatched} from '../../app/crowning.ts';
  import {serverNow} from '../../app/clock.svelte.ts';
  import {isBettingOpen, myPlace, myPlatePlace, myPlayoffs} from '../../app/homeWeek.ts';
  import {todaysCard, unreadCard} from '../../app/dailyCard.svelte.ts';
  import {gameById, hub, me} from '../../app/hub.svelte.ts';
  import {boostedGame, isOutOfChips, myWeek} from '../../app/mySeason.ts';
  import {navigator, openTab} from '../../app/navigation.ts';
  import {isNewsWaiting} from '../../app/news.ts';
  import {feedUntold, plateWaiting} from '../../app/plate.ts';
  import {recapWaiting, watchForRecap} from '../../app/recap.svelte.ts';
  import {rivalShowWaiting} from '../../app/rival.svelte.ts';
  import {currentPhase, isStretchOn} from '../../app/stretch.svelte.ts';
  import {areEveryonesProfitsOut} from '../../app/table.svelte.ts';
  import {isTurnoverWaiting} from '../../app/turnover.svelte.ts';
  import {unseenResults} from '../../app/unseenResults.svelte.ts';
  import {afterPaced} from '../../kit/pace.svelte.ts';
  import type {PlayoffBeat} from '../../model/crowning.ts';
  import {BOOSTS_PER_WEEK, isUnsettled} from '../../model/limits.ts';
  import {homeOrder} from '../../model/homeOrder.ts';
  import {isBetLive} from '../../model/progress.ts';
  import type {Game} from '../../model/types.ts';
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
  import PlaceLine from '../parts/home/PlaceLine.svelte';
  import {dayAndTime} from '../parts/home/times.ts';
  import WaitingSlips from '../parts/home/WaitingSlips.svelte';
  import {isFewMembers} from '../parts/invite/inviteWords.ts';
  import PlateBoard from '../parts/plate/PlateBoard.svelte';
  import PlateWaiting from '../parts/plate/PlateWaiting.svelte';
  import RivalOfTheWeek from '../parts/rival/RivalOfTheWeek.svelte';
  import StretchLink from '../parts/stretch/StretchLink.svelte';
  import SectionHeading from '../parts/SectionHeading.svelte';
  import TabScreen from '../parts/TabScreen.svelte';

  /** Whether a bet of mine is live, as Home opens or is come back to, and kept while the week goes on: nothing changes
      places under a finger. */
  let liveNight = $state.raw<{during: string; isOn: boolean} | null>(null);

  const MINUTE = 60_000;
  let now = $state(serverNow());
  $effect(() => {
    // on the minute, and at once after the phone was asleep
    const onReturn = () => {
      if (document.hidden) return;
      now = serverNow();
      liveNight = null;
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
  const place = $derived(myPlace());
  const playoffs = $derived(myPlayoffs());
  const openBets = $derived((hub.myBets ?? []).filter(isUnsettled));
  const weekBets = $derived((hub.myBets ?? []).filter((bet) => bet.weekId === week?.id));
  // someone with nothing to bet is offered nothing, seen or not
  const canBet = $derived(isOpen && !isOutOfChips());
  const joined = $derived(week ? joiningWords(week, me()?.joinedAt) : null);
  const isAlone = $derived(hub.members?.length === 1);
  const boosted = $derived(canBet ? boostedGame() : null);

  const during = $derived(`${week?.id} ${isOpen}`);
  $effect.pre(() => {
    const areGamesKnown = openBets.every((bet) => bet.legs.every((leg) => gameById(leg.gameId)));
    if (liveNight?.during === during || !hub.myBets || !week || !areGamesKnown) return;
    liveNight = {during, isOn: openBets.some((bet) => isBetLive(bet, gameById))};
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

  const rivalShow = $derived(rivalShowWaiting());
  const isRivalHeldBack = $derived(!!beat || isClinchWaiting());
  /** the week a show of my rival went up in: told or not, it stays where it is until Home is left */
  let rivalShowDuring = $state.raw('');
  $effect.pre(() => {
    if (rivalShow && !isRivalHeldBack) rivalShowDuring = during;
  });

  const plate = $derived(myPlatePlace());
  const playoffStand = $derived.by(() => {
    if (!playoffs) return 'none';
    if (isClinchWaiting()) return 'untold';
    if (playoffs.match) return 'playing';
    if (crownId || beat?.kind === 'wentOut') return 'untold';
    return plate ? 'forPlate' : 'out';
  });
  const parts = $derived(
    homeOrder({
      areResultsWaiting: waiting > 0,
      isPlayoffBeatTold: !!beat,
      isCrowningWaiting: !!crownId,
      isPlateWinnerWaiting: !!plateId,
      isRecapWaiting: !!recap,
      isRivalShowWaiting: rivalShow !== null,
      isRivalShowUp: rivalShowDuring === during,
      isBettingOpen: isOpen,
      isTurnoverWaiting: isTurnoverWaiting(),
      isStretchOn: isStretchOn() && areEveryonesProfitsOut() && currentPhase() !== null,
      isOutOfChips: !!mine?.isOut,
      playoffs: playoffStand,
      openBets: !openBets.length ? 'none' : liveNight?.during === during && liveNight.isOn ? 'live' : 'upcoming',
      hasBetThisWeek: weekBets.length > 0,
      // blank while it loads, and nothing at all for someone who has none yet
      hasPlace: !place || place.place !== null || !!place.profit,
      hasBoostedGame: !!boosted,
      isAlone,
      areFewIn: isFewMembers(hub.members),
    }),
  );
  /** no news, and still in it: only then does Home put a bet forward */
  const isQuiet = $derived(isNewsWaiting() === false && !beat);

  const boardSays = $derived(place && mine ? JSON.stringify([week?.id, place, playoffs, plate]) : '');
  const isPosting = $derived(!!boardSays && untrack(() => postedBoard) !== boardSays);
  $effect(() => {
    if (boardSays) postedBoard = boardSays;
  });
</script>

<!-- The code of what asks for `later` comes with the other screens', a moment later: a launch does not wait for it. -->
{#snippet inviteFriends()}{#if later.screens}<later.screens.InviteFriends />{/if}{/snippet}

{#snippet nextBet()}
  {#if weekBets.length}
    <div class="nextBet">
      <p>Nothing riding right now</p>
      <button class="button" id="goToOdds" onclick={() => openTab('odds')}>See the odds</button>
    </div>
  {:else}
    <EmptyState
      title={week?.number === 1 ? 'Your first bet' : 'No bets yet this week'}
      text="Tap a price on the odds board and it goes on your bet slip."
    >
      {#snippet action()}
        <button class={['button', isQuiet && 'primary']} id="goToOdds" onclick={() => openTab('odds')}>
          See the odds
        </button>
      {/snippet}
    </EmptyState>
  {/if}
{/snippet}

{#snippet boostedGameRow(game: Game)}
  {#snippet boostNote()}{mine?.isGameBoostLeft
      ? `On top of your ${BOOSTS_PER_WEEK} this week`
      : 'Extra boost used'}{/snippet}
  <SectionHeading title="Boosted game" aside={boostNote} />
  <div class="boosted">
    <div class="columns" aria-hidden="true">
      <span></span><span>Spread</span><span>Total</span><span>Moneyline</span>
    </div>
    {#if later.screens}<later.screens.BoardGame {game} />{/if}
  </div>
{/snippet}

<TabScreen tab="home" title={appConfig.name}>
  {#each parts as part (part)}
    {#if part === 'results'}
      <WaitingSlips
        id="seeResults"
        count={waiting}
        title={waiting === 1 ? 'A result is in' : `${waiting} results are in`}
        text={waiting === 1 ? 'See how it went' : 'See how they went'}
        onopen={() => navigator.push({screen: 'result'})}
      />
    {:else if part === 'playoffBeat' && beat}
      <RoundBeat {beat} />
    {:else if part === 'crowning' && crownId}
      <CrownWaiting seasonId={crownId} />
    {:else if part === 'plateWinner' && plateId}
      <PlateWaiting seasonId={plateId} />
    {:else if part === 'recap' && recap}
      <RecapWaiting kept={recap} />
    {:else if week === null}
      <!-- nothing below the news without a week -->
    {:else if part === 'clock'}
      {#if week}<PostClock {week} {now} />{:else}<div class="clockSpace"></div>{/if}
    {:else if part === 'turnover'}
      <WaitingSlips
        id="seeTurnover"
        count={3}
        isPlain
        title="Betting is closed"
        text="Turn over everyone’s bets"
        onopen={() => navigator.push({screen: 'turnover'})}
      />
    {:else if part === 'stretch'}
      <StretchLink />
    {:else if part === 'outOfChips' && week}
      <div class="note">
        <p class="strong">You’re out of chips for this week</p>
        <p>
          Everyone starts level again with 1,000 on {dayAndTime(week.finalizesAt)}. Until then your bets are practice.
        </p>
      </div>
    {:else if part === 'match' && playoffs?.match}
      <MatchBoard match={playoffs.match} {isPosting} />
    {:else if part === 'rival'}
      <RivalOfTheWeek isHeldBack={isRivalHeldBack} />
    {:else if part === 'openBets'}
      <MyTickets bets={openBets} />
    {:else if part === 'nextBet' && hub.myBets && week}
      {@render nextBet()}
    {:else if part === 'today'}
      <!-- What is on today, one compact row each. The code of both comes a moment later: a launch does not wait for it, and
           their places are kept, so nothing moves under a finger. -->
      {#if later.screens}<later.screens.CardLink />{:else if unreadCard() ?? todaysCard()}<div
          class="cardSpace"
        ></div>{/if}
      {#if canBet && hub.groupParlays?.length}
        {#await import('../parts/group/GroupCards.svelte')}<div
            class="groupSpace"
          ></div>{:then { default: GroupCards }}<GroupCards most={1} />{/await}
      {/if}
    {:else if part === 'place'}
      <PlaceLine id="seePlace" mine={place} {isPosting} onopen={() => openTab('standings')} />
    {:else if part === 'plate' && plate && playoffs && !playoffs.match}
      <PlateBoard mine={plate} out={playoffs.lostIn} {isPosting} />
    {:else if part === 'bracketNote' && playoffs && !playoffs.match}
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
    {:else if part === 'countedWeek' && mine}
      <CountedWeek week={mine} isForPlate={playoffStand === 'forPlate'} />
    {:else if part === 'boostedGame' && boosted}
      {@render boostedGameRow(boosted)}
    {:else if part === 'inviteFriends'}
      {@render inviteFriends()}
    {:else if part === 'feed'}
      {#if joined}<p class="note">{joined}</p>{/if}
      <Feed items={feedUntold()} {now} />
    {/if}
  {/each}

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
  {/if}
</TabScreen>

<style>
  .clockSpace {
    height: 46px;
  }
  .cardSpace {
    height: calc(56 * var(--pt));
    margin-top: var(--space-4);
  }
  .groupSpace {
    height: calc(66 * var(--pt));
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
  .nextBet {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin-top: var(--space-4);
    color: var(--color-text-muted);
  }
  .nextBet button {
    min-height: var(--tap-min);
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

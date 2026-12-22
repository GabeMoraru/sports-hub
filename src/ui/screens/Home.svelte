<!-- Home: the week at a glance. Results waiting come first, then a season's crowning, or the recap of a week just final
     (never before the crowning, which it would give away), what the playoffs have just done to me, where I stand (my
     match, in the playoffs), what the week
     still needs to count, my open bets with their live scores, the boosted game, and what everyone else is up to. -->
<script lang="ts" module>
  /** the board as it was last posted: it turns over again only when it says something new */
  let postedBoard = '';
</script>

<script lang="ts">
  import {untrack} from 'svelte';
  import appConfig from '../../../app.config.ts';
  import {beatWaiting, crownWaiting, feedBeforeCrowning, markBeatWatched} from '../../app/crowning.ts';
  import {serverNow} from '../../app/clock.svelte.ts';
  import {isBettingOpen, myPlayoffs, standingRows} from '../../app/homeWeek.ts';
  import {hub, me} from '../../app/hub.svelte.ts';
  import {boostedGame, isOutOfChips, myWeek} from '../../app/mySeason.ts';
  import {navigator, openTab} from '../../app/navigation.ts';
  import {recapWaiting, watchForRecap} from '../../app/recap.svelte.ts';
  import {unseenResults} from '../../app/unseenResults.svelte.ts';
  import {afterPaced} from '../../kit/pace.svelte.ts';
  import type {PlayoffBeat} from '../../model/crowning.ts';
  import {BOOSTS_PER_WEEK, isUnsettled} from '../../model/limits.ts';
  import BoardGame from '../parts/BoardGame.svelte';
  import CrownWaiting from '../parts/crowning/CrownWaiting.svelte';
  import RoundBeat from '../parts/crowning/RoundBeat.svelte';
  import EmptyState from '../parts/EmptyState.svelte';
  import CountedWeek from '../parts/home/CountedWeek.svelte';
  import Feed from '../parts/home/Feed.svelte';
  import {joiningWords} from '../parts/home/joiningWords.ts';
  import MatchBoard from '../parts/home/MatchBoard.svelte';
  import MyTickets from '../parts/home/MyTickets.svelte';
  import PostClock from '../parts/home/PostClock.svelte';
  import RecapWaiting from '../parts/home/RecapWaiting.svelte';
  import ResultsWaiting from '../parts/home/ResultsWaiting.svelte';
  import StandingBoard from '../parts/home/StandingBoard.svelte';
  import {dayAndTime} from '../parts/home/times.ts';
  import InviteFriends from '../parts/invite/InviteFriends.svelte';
  import {isFewMembers} from '../parts/invite/inviteWords.ts';
  import StretchLink from '../parts/stretch/StretchLink.svelte';
  import SectionHeading from '../parts/SectionHeading.svelte';
  import TabScreen from '../parts/TabScreen.svelte';

  const MINUTE = 60_000;
  let now = $state(serverNow());
  $effect(() => {
    // on the minute, and at once after the phone was asleep
    const onReturn = () => void (document.hidden || (now = serverNow()));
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
  const boosted = $derived(canBet ? boostedGame() : null);

  const crownId = $derived(crownWaiting());
  /** told once: it stays up until Home is left */
  let beat = $state.raw<PlayoffBeat | null>(null);
  $effect(() => {
    const next = beatWaiting();
    if (!next) return;
    beat = next;
    untrack(() => markBeatWatched(next));
  });

  const boardSays = $derived(rows && mine ? JSON.stringify([week?.id, rows, playoffs]) : '');
  const isPosting = $derived(!!boardSays && untrack(() => postedBoard) !== boardSays);
  $effect(() => {
    if (boardSays) postedBoard = boardSays;
  });
</script>

<TabScreen tab="home" title={appConfig.name}>
  {#if waiting}<ResultsWaiting count={waiting} />{/if}
  {#if crownId}<CrownWaiting seasonId={crownId} />{:else if recap}<RecapWaiting kept={recap} />{/if}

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
      {#if isFewMembers(hub.members)}<InviteFriends />{/if}
    {/if}
  {:else}
    {#if week}<PostClock {week} {now} />{:else}<div class="clockSpace"></div>{/if}
    <StretchLink />

    {#if beat && week?.stage === 'playoffs'}<RoundBeat {beat} />{/if}

    {#if playoffs?.match}
      <MatchBoard match={playoffs.match} {isPosting} />
    {:else if playoffs && (crownId || beat?.kind === 'wentOut')}
      <!-- told above -->
    {:else if playoffs}
      <EmptyState title={playoffs.headline} text={playoffs.text}>
        {#snippet action()}
          <button class="button" id="seeBracket" onclick={() => navigator.push({screen: 'bracket'})}>
            See the bracket
          </button>
        {/snippet}
      </EmptyState>
    {:else}
      <StandingBoard {rows} isBettingOpen={isOpen || !week} {isPosting} />
      {#if joined}<p class="note">{joined}</p>{/if}
      {#if isFewMembers(hub.members)}<InviteFriends />{/if}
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
    {#if mine && !(playoffs && !playoffs.match)}<CountedWeek week={mine} isPlayoffs={week?.stage === 'playoffs'} />{/if}

    {#if openBets.length}
      <MyTickets bets={openBets} />
    {:else if hub.myBets && canBet}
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
            class={['button', !weekBets.length && !waiting && 'primary']}
            id="goToOdds"
            onclick={() => openTab('odds')}
          >
            See the odds
          </button>
        {/snippet}
      </EmptyState>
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
        <BoardGame game={boosted} />
      </div>
    {/if}

    <Feed items={feedBeforeCrowning()} {now} />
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

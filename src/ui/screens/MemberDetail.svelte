<!-- Another member through my eyes, in the order of what I want to know: who they are, what they have won, how we stand,
     what they are on now (to tail, if I like it), then their numbers, week by week and season by season.
     Stakes and their bankroll stay hidden until betting closes. -->
<script lang="ts">
  import {hub, memberById, recordAgainst, showHistory} from '../../app/hub.svelte.ts';
  import {seasonNumber} from '../../app/crowning.ts';
  import {seasonOf, standingOf} from '../../app/mySeason.ts';
  import {navigator, openTab} from '../../app/navigation.ts';
  import {meetingsWith, rivalIds} from '../../app/rival.svelte.ts';
  import {isMySeasonHeld, shownChips} from '../../app/unseenResults.svelte.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import EmptyState from '../parts/EmptyState.svelte';
  import FlapCard from '../parts/FlapCard.svelte';
  import FollowTally from '../parts/mine/FollowTally.svelte';
  import MemberHead from '../parts/mine/MemberHead.svelte';
  import SeenBet from '../parts/mine/SeenBet.svelte';
  import {finishWords, honourList, trophyPlaces} from '../parts/mine/trophies.ts';
  import WeekBars from '../parts/mine/WeekBars.svelte';
  import OfflineLine from '../parts/OfflineLine.svelte';
  import SectionHeading from '../parts/SectionHeading.svelte';
  import {signed} from '../parts/figures.ts';

  let {memberId}: {memberId: string} = $props();
  const member = $derived(memberById(memberId));
  const isMe = $derived(memberId === hub.memberId);
  const record = $derived(recordAgainst(memberId));
  const weeksMet = $derived(record.wins + record.losses + record.ties);
  const isRival = $derived(rivalIds().includes(memberId));
  const meetings = $derived(meetingsWith(memberId));
  const isHeld = $derived(isMySeasonHeld());
  const standing = $derived(isMe && isHeld ? null : standingOf(memberId));
  const hasPlayed = $derived(!!standing && standing.wins + standing.losses + standing.ties > 0);
  const chips = $derived(isMe ? (shownChips() ?? undefined) : hub.bankrolls[memberId]);
  $effect(() => showHistory(memberId));
  // others' weeks are known once they are final; mine are all on my profile
  const season = $derived(isMe ? null : seasonOf(memberId));
  const hasWeeks = $derived(!!season?.weeks.some((week) => week.settledBets > 0));
  const earned = $derived(season ? trophyPlaces(season.honours, () => false).filter((place) => place.isEarned) : []);
  const nameOf = (id: string) => (id === hub.memberId ? 'You' : (memberById(id)?.username ?? null));
  const isOpenWeek = $derived(hub.week?.status === 'open');
  const bets = $derived(hub.otherBets?.filter((bet) => bet.memberId === memberId) ?? null);
  const openBets = $derived(bets?.filter((bet) => bet.status === 'open') ?? null);
  const settledBets = $derived(bets?.filter((bet) => bet.status !== 'open') ?? []);
  const closes = $derived(
    hub.week
      ? new Date(hub.week.bettingClosesAt).toLocaleString([], {weekday: 'long', hour: 'numeric', minute: '2-digit'})
      : '',
  );
  const verdict = $derived(
    isHeld
      ? 'Shows after your results.'
      : !weeksMet
        ? 'You haven’t both counted the same week yet.'
        : record.wins > record.losses
          ? `You lead after ${weeksMet} ${weeksMet === 1 ? 'week' : 'weeks'}.`
          : record.wins < record.losses
            ? `You trail after ${weeksMet} ${weeksMet === 1 ? 'week' : 'weeks'}.`
            : `Even after ${weeksMet} ${weeksMet === 1 ? 'week' : 'weeks'}.`,
  );
  const figure = (lower: string) => ({upper: null, lower});
</script>

<Screen id="member" title={member?.username ?? 'Member'} largeTitle onback={() => navigator.pop()}>
  <OfflineLine />
  {#if hub.members && !member}
    <EmptyState title="Member not found" text="They may have left Sports Hub." />
  {:else if member}
    <MemberHead {member} standing={hasPlayed ? standing : null} />

    {#if hasWeeks && earned.length}
      <ul class="trophies" aria-label="Won this season">
        {#each earned as { id, title, note } (id)}<li><strong>{title}</strong>{note}</li>{/each}
      </ul>
    {/if}

    {#if isMe}
      <button class="button" onclick={() => openTab('profile')}>This is you. Open your profile</button>
    {:else}
      <section
        class="duel"
        aria-label={isHeld ? 'Head to head' : `Head to head: you ${record.wins}, ${member.username} ${record.losses}`}
      >
        <div class="side">
          <span class="flap"><FlapCard face={figure(isHeld ? '' : String(record.wins))} size="final" /></span>
          <span class="who">You</span>
        </div>
        <p>
          <strong>Head to head</strong>
          {verdict}{record.ties && !isHeld ? ` ${record.ties} tied.` : ''}
        </p>
        <div class="side">
          <span class="flap"><FlapCard face={figure(isHeld ? '' : String(record.losses))} size="final" /></span>
          <span class="who">Them</span>
        </div>
      </section>
      <FollowTally {member} />

      <SectionHeading title="Open bets" />
      {#if openBets === null}
        <div class="blank" aria-busy="true" aria-label="Loading bets"></div>
      {:else}
        <ul>
          {#each openBets as bet (bet.id)}
            <li><SeenBet {bet} /></li>
          {:else}
            <li class="none">
              {isOpenWeek
                ? 'Nothing to see right now. A bet shows here once it is shared, or once its games have started.'
                : 'None left this week.'}
            </li>
          {/each}
        </ul>
      {/if}
    {/if}

    {#if isRival || meetings.length}
      <SectionHeading title="Rival of the week" />
      <ul class="meetings">
        {#if isRival}<li>
            <strong>This week</strong>
            <p>The higher profit takes it.</p>
          </li>{/if}
        {#each meetings as { seasonId, number, mine, theirs, outcome } (`${seasonId} ${number}`)}
          <li>
            <strong>{seasonId === hub.week?.seasonId ? '' : `Season ${seasonNumber(seasonId)}, `}Week {number}</strong>
            <p>
              {{won: 'You won', lost: `${member.username} won`, tied: 'Level'}[outcome]}: you {signed(mine.profit)},
              them {signed(theirs.profit)}
            </p>
          </li>
        {/each}
      </ul>
    {/if}

    <dl>
      <div>
        <dt>Season profit</dt>
        <dd>{hasPlayed && standing ? signed(standing.totalProfit) : 'None yet'}</dd>
      </div>
      <div>
        <dt>
          Bankroll{#if chips === undefined && isOpenWeek}<small>Hidden until {closes}</small>{/if}
        </dt>
        <dd class="bankroll"><FlapCard face={figure(chips === undefined ? '' : chips.toLocaleString('en-US'))} /></dd>
      </div>
    </dl>

    {#if season && hasWeeks}
      <SectionHeading title="Profit by week" />
      <WeekBars weeks={season.weeks} />
    {/if}
    {#if season?.past.length}
      <SectionHeading title="Past seasons" />
      <ul class="past">
        {#each season.past as past (past.seasonId)}
          <li>
            <strong>Season {past.number}</strong>
            <p>{finishWords(past, memberId, nameOf)}</p>
            {#if honourList(past)}<p>Took {honourList(past)}.</p>{/if}
          </li>
        {/each}
      </ul>
    {/if}

    {#if settledBets.length}
      <SectionHeading title="Settled this week" />
      <ul>
        {#each settledBets as bet (bet.id)}<li><SeenBet {bet} /></li>{/each}
      </ul>
    {/if}
  {:else}
    <div class="blank" aria-busy="true" aria-label="Loading"></div>
  {/if}
</Screen>

<style>
  .trophies {
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3) var(--space-4);
    margin-top: var(--space-5);
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .trophies strong {
    display: block;
    font: var(--font-team);
    color: var(--color-text);
  }
  .duel {
    display: grid;
    grid-template-columns: 74px 1fr 74px;
    align-items: start;
    gap: var(--space-3);
    margin-top: var(--space-5);
    text-align: center;
  }
  .duel p {
    align-self: center;
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: balance;
  }
  .duel strong {
    display: block;
    font: var(--font-headline);
    color: var(--color-text);
  }
  .flap {
    display: block;
  }
  .who {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .button {
    width: 100%;
    margin-top: var(--space-4);
  }
  dl {
    margin: var(--space-5) 0 0;
  }
  dl div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: 48px;
    padding-top: 1px;
    box-shadow: var(--shadow-groove);
  }
  dt {
    color: var(--color-text-muted);
  }
  small {
    display: block;
    font: var(--font-caption);
  }
  dd {
    margin: 0;
    font: var(--font-ticket-row);
    font-stretch: var(--width-figure);
  }
  .meetings li,
  .past li {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .meetings strong,
  .past strong {
    font: var(--font-headline);
    color: var(--color-text);
  }
  .bankroll {
    width: calc(78 * var(--pt));
    padding-block: var(--space-2);
  }
  ul {
    display: grid;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .none {
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .blank {
    height: 160px;
    border-radius: var(--radius-flap);
    background: linear-gradient(var(--color-flap-top), var(--color-flap));
  }
</style>

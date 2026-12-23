<!-- One game: the arena, its lines, then props, my bets and everyone else's on it, a tab each. What the book is still
     holding stands between the lines and the tabs, whatever tab is open. Scrolled past, the score moves into the bar. -->
<script lang="ts">
  import {gameById, hub, showGame} from '../../app/hub.svelte.ts';
  import {hasOwnBoost} from '../../app/mySeason.ts';
  import {navigator} from '../../app/navigation.ts';
  import {shownOtherBets} from '../../app/table.svelte.ts';
  import {isUnseen} from '../../app/unseenResults.svelte.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import {fold, reveal} from '../../kit/transitions.ts';
  import {gameLabel} from '../../model/labels.ts';
  import {BOOST_PERCENT} from '../../model/odds.ts';
  import type {Game} from '../../model/types.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import Arena from '../parts/game/Arena.svelte';
  import FinalLines from '../parts/game/FinalLines.svelte';
  import GameLines from '../parts/game/GameLines.svelte';
  import GameTicket from '../parts/game/GameTicket.svelte';
  import HeldBet from '../parts/HeldBet.svelte';
  import OtherBets from '../parts/game/OtherBets.svelte';
  import Rail from '../parts/rail/Rail.svelte';
  import PropsBrowser from '../parts/game/PropsBrowser.svelte';
  import {situationWords} from '../parts/game/arenaView.ts';
  import {gameNews} from '../parts/game/gameNews.ts';
  import {heldStateOf, type HeldState} from '../parts/heldBets.ts';
  import {offeredProps} from '../parts/game/propsView.ts';
  import {createTicker} from '../parts/ticker.svelte.ts';
  import OfflineLine from '../parts/OfflineLine.svelte';
  import ResultsLink from '../parts/ResultsLink.svelte';
  import TabStrip, {sectionsBeside, tabPanel, turnIn} from '../parts/TabStrip.svelte';

  let {gameId}: {gameId: string} = $props();

  type Tab = 'props' | 'mine' | 'others';
  const ticker = createTicker(1000);
  const openedAt = ticker.now;
  const game = $derived(gameById(gameId));
  $effect(() => showGame(gameId));

  const onThisGame = <One extends {legs: {gameId: string}[]}>(bets: One[] | null) =>
    (bets ?? []).filter((bet) => bet.legs.some((leg) => leg.gameId === gameId));
  const mine = $derived(onThisGame(hub.myBets));
  const others = $derived(onThisGame(shownOtherBets()));
  const standing = $derived(
    mine.filter((bet) => bet.status !== 'pending' && bet.status !== 'oddsChanged' && bet.status !== 'rejected'),
  );
  /** settled, and not watched yet: how many, and nothing more */
  const unseen = $derived(standing.filter((bet) => isUnseen(bet.id)));
  /** the bets seen waiting on this screen: their answer is shown here too */
  const seenHeld: Record<string, true> = $state({});
  $effect(() => {
    for (const bet of mine) if (bet.status === 'pending') seenHeld[bet.id] = true;
  });
  const held = $derived(
    mine.flatMap((bet) => {
      const state: HeldState | null = heldStateOf(bet, !!seenHeld[bet.id], ticker.now);
      return state ? [{bet, state}] : [];
    }),
  );

  const loaded = $derived(hub.props[gameId]);
  const offered = $derived(loaded && game && hub.week ? offeredProps(loaded, game, hub.week, ticker.now) : null);
  const hasProps = $derived(game?.state === 'scheduled' || !!offered?.length);

  let chosenTab = $state<Tab | null>(null);
  const tabs = $derived<[Tab, string][]>([
    ...(hasProps ? [['props', 'Props'] as [Tab, string]] : []),
    ['mine', standing.length ? `My bets ${standing.length}` : 'My bets'],
    ['others', others.length ? `Everyone else ${others.length}` : 'Everyone else'],
  ]);
  const usualTab = $derived<Tab>(hasProps ? 'props' : standing.length || !others.length ? 'mine' : 'others');
  const tab = $derived(tabs.some(([one]) => one === chosenTab) ? chosenTab! : usualTab);

  const tabNames = $derived(tabs.map(([one]) => one));
  const sections = $derived(sectionsBeside('gameBets', tabNames, tab, (next) => (chosenTab = next)));

  let isArenaGone = $state(false);
  function barTitle(one: Game) {
    const {away, home, awayScore, homeScore, state, clockLabel} = one;
    if (!isArenaGone || awayScore === null || homeScore === null) return gameLabel(one);
    const score = `${away.abbreviation} ${awayScore}, ${home.abbreviation} ${homeScore}`;
    return state === 'live' && score.length < 15 ? `${score}, ${clockLabel.slice(0, 9)}` : score;
  }
  const news = $derived(game && gameNews(game, hub, ticker.now, openedAt));
  /** who has the ball, or who is at bat; the arena's own label says it to a screen reader */
  const situation = $derived(game?.state === 'live' ? situationWords(game) : null);
</script>

<!-- another game is another screen: from its top -->
{#key gameId}
  <Screen id="game" title={game ? barTitle(game) : 'Game'} onback={() => navigator.pop()} {sections}>
    {#if game}
      <Arena {game} onleave={(isGone) => (isArenaGone = isGone)} />
      {#if game.state === 'live' && !hub.isOffline}<div transition:fold><Rail {gameId} /></div>{/if}
      {#if news}<p class="news" role="status" transition:fold>{news}</p>{/if}
      {#if hasOwnBoost(gameId)}
        <p class="news" transition:fold>Boosted game: an extra {BOOST_PERCENT}% boost, only here.</p>
      {/if}
      {#if situation}<p class="news" aria-hidden="true" transition:fold>{situation}</p>{/if}
      <div class="offline"><OfflineLine /></div>
      {#if game.state === 'final'}
        <FinalLines {game} />
      {:else if game.state === 'scheduled' || game.state === 'live'}
        <GameLines {game} />
      {/if}

      {#each held as { bet, state } (bet.id)}
        <div class="held" transition:fold><HeldBet {bet} {state} now={ticker.now} /></div>
      {/each}

      <div class="tabs pinnedHead">
        <TabStrip
          label="Bets on this game"
          panel="gameBets"
          options={tabs}
          value={tab}
          onchange={(next) => (chosenTab = next)}
        />
      </div>
      {#key tab}
        <div class="panel" {...tabPanel('gameBets', tab)} {@attach turnIn(tabNames.indexOf(tab), reveal)}>
          {#if tab === 'props'}
            <PropsBrowser {game} props={offered} />
          {:else if tab === 'mine'}
            {#if unseen.length}
              <ResultsLink count={unseen.length} betId={unseen.length === 1 ? unseen[0].id : undefined} />
            {/if}
            {#each standing.filter((bet) => !unseen.includes(bet)) as bet (bet.id)}
              <GameTicket {bet} />
            {/each}
            {#if !standing.length}
              <EmptyState
                title="No bets on this one"
                text={game.state === 'scheduled' || game.state === 'live'
                  ? 'Pick a line and it shows here, with how it’s doing while they play.'
                  : 'You had nothing on this game.'}
              />
            {/if}
          {:else if others.length}
            <OtherBets bets={others} {gameId} />
          {:else}
            <EmptyState
              title={game.state === 'scheduled' ? 'Nothing to see yet' : 'Nobody else is on this one'}
              text={game.state === 'scheduled'
                ? 'Bets stay private until the game starts, unless someone shares theirs.'
                : 'No other member has a bet on this game.'}
            />
          {/if}
        </div>
      {/key}
    {:else if hub.status === 'loading'}
      <div class="waiting"></div>
    {:else}
      <EmptyState
        title="This game is off the board"
        text="It may have been moved to another day. The odds board has what’s on."
      />
    {/if}
  </Screen>
{/key}

<style>
  .held {
    padding-top: var(--space-3);
  }
  .news {
    padding-top: var(--space-3);
    font: var(--font-callout);
    font-weight: 600;
    color: var(--color-text);
    text-wrap: pretty;
  }
  .offline {
    padding-top: var(--space-2);
  }
  .tabs {
    margin: var(--space-3) calc(var(--page-gutter) * -1) 0;
    padding: 0 var(--page-gutter);
  }
  .panel {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    align-content: start;
    /* a short tab leaves the page as tall as it was, so the tabs don't jump under the finger */
    min-height: calc(var(--screen) * 0.6);
    padding-top: var(--space-3);
  }
  .waiting {
    min-height: calc(var(--screen) * 0.5);
  }
</style>

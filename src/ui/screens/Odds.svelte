<!-- The odds board: a league at a time, live games first, then by day. Flaps carry the prices; a tap puts one on the bet
     slip. A league turned to for the first time is posted: its flaps turn over from blank, top to bottom. -->
<script lang="ts" module>
  import type {League} from '../../model/types.ts';

  /** the league whose board was last posted, so coming back to it doesn't post it again */
  let postedLeague: League | null = null;
</script>

<script lang="ts">
  import {hub} from '../../app/hub.svelte.ts';
  import {boardLeague, boardSections, chooseLeague, LEAGUE_NAMES} from '../../app/oddsBoard.svelte.ts';
  import {reorder, reveal} from '../../kit/transitions.ts';
  import {LEAGUES} from '../../model/types.ts';
  import BoardGame from '../parts/BoardGame.svelte';
  import EmptyState from '../parts/EmptyState.svelte';
  import ErrorState from '../parts/ErrorState.svelte';
  import Icon from '../parts/Icon.svelte';
  import TabScreen from '../parts/TabScreen.svelte';
  import TabStrip, {tabPanel} from '../parts/TabStrip.svelte';
  import {openTerms} from '../sheets/index.ts';

  const ROW_DELAY_MS = 70;
  const LOADING_ROWS = 4;

  const league = $derived(boardLeague());
  const sections = $derived(boardSections(league));
  const isPosting = $derived(!!sections && postedLeague !== league);
  $effect(() => {
    if (sections) postedLeague = league;
  });
  const isClosed = $derived(!!hub.week && hub.week.status !== 'open');
  /** rows above this section, so the board posts from top to bottom across days */
  const rowsBefore = (index: number) =>
    (sections ?? []).slice(0, index).reduce((count, section) => count + section.games.length, 0);
</script>

<TabScreen tab="odds" title="Odds">
  {#snippet actions()}
    <button class="barButton" id="openTerms" aria-label="Betting terms" onclick={openTerms}>
      <Icon name="help" />
    </button>
  {/snippet}
  <div class="stickyHead">
    <TabStrip
      label="League"
      panel="board"
      options={LEAGUES.map((one) => [one, LEAGUE_NAMES[one]] as const)}
      value={league}
      onchange={chooseLeague}
    />
    <div class="columns" aria-hidden="true">
      <span></span><span>Spread</span><span>Total</span><span>Moneyline</span>
    </div>
  </div>

  {#if isClosed}
    <p class="closed" role="status">Betting is closed for week {hub.week?.number}. It reopens with the next one.</p>
  {/if}

  {#key league}
    <div class="board" {...tabPanel('board', league)} {@attach reveal}>
      {#if sections === null && hub.isOffline}
        <ErrorState title="No prices saved" text="Connect once and this board stays readable offline." />
      {:else if sections === null}
        {#each {length: LOADING_ROWS}, row (row)}<BoardGame game={null} />{/each}
      {:else}
        {#each sections as section, index (section.id)}
          <section aria-labelledby="day-{index}">
            <h2 id="day-{index}">{section.title}</h2>
            {#each section.games as game, row (game.id)}
              <div animate:reorder>
                <BoardGame {game} postDelay={isPosting ? (rowsBefore(index) + row) * ROW_DELAY_MS : undefined} />
              </div>
            {/each}
          </section>
        {:else}
          <EmptyState
            title="No {LEAGUE_NAMES[league]} games on the board"
            text="They go up here as soon as there are lines to bet."
          />
        {/each}
      {/if}
    </div>
  {/key}
</TabScreen>

<style>
  .stickyHead,
  .board {
    /* the board runs a little wider than the page's gutter: three columns need it */
    margin-inline: calc(var(--space-1) * -1);
  }
  .stickyHead {
    position: sticky;
    top: 0;
    z-index: 5;
    background: var(--color-background);
  }
  .columns {
    display: grid;
    grid-template-columns: 1fr repeat(3, var(--flap-column));
    gap: var(--space-1);
    padding: var(--space-2) 0;
    font: var(--font-caption);
    font-size: min(0.8125em, 3.9vw);
    text-align: center;
    color: var(--color-text-muted);
  }
  .stickyHead,
  .board {
    --flap-column: clamp(66px, 18.5vw, 76px);
  }
  h2 {
    padding: var(--space-2) 2px;
    font: var(--font-headline);
  }
  .closed {
    padding: var(--space-2) 0 var(--space-3);
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
</style>

<!-- The odds board: Featured (the boosted game and the closest ones), then a league at a time, live games first, then by
     day. Flaps carry the prices; a tap puts one on the bet slip. A tab turned to for the first time is posted: its flaps
     turn over from blank, top to bottom. -->
<script lang="ts" module>
  import type {BoardTab} from '../../app/oddsBoard.svelte.ts';

  /** the tab whose board was last posted, so coming back to it doesn't post it again */
  let postedTab: BoardTab | null = null;
</script>

<script lang="ts">
  import {hub} from '../../app/hub.svelte.ts';
  import {
    BOARD_TAB_NAMES,
    BOARD_TABS,
    boardSections,
    boardTab,
    chooseBoardTab,
    extrasLeft,
  } from '../../app/oddsBoard.svelte.ts';
  import {reorder, reveal} from '../../kit/transitions.ts';
  import {later} from '../laterScreens.svelte.ts';
  import BoardGame from '../parts/BoardGame.svelte';
  import EmptyState from '../parts/EmptyState.svelte';
  import ErrorState from '../parts/ErrorState.svelte';
  import Icon from '../parts/Icon.svelte';
  import TabScreen from '../parts/TabScreen.svelte';
  import TabStrip, {sectionsBeside, tabPanel, turnIn} from '../parts/TabStrip.svelte';
  import {openTerms} from '../sheets/index.ts';

  const ROW_DELAY_MS = 70;
  const LOADING_ROWS = 4;

  const tab = $derived(boardTab());
  const isFeatured = $derived(tab === 'featured');
  const sections = $derived(boardSections(tab));
  const isPosting = $derived(!!sections && postedTab !== tab);
  $effect(() => {
    if (sections) postedTab = tab;
  });
  const isClosed = $derived(!!hub.week && hub.week.status !== 'open');
  /** rows above this section, so the board posts from top to bottom across days */
  const rowsBefore = (index: number) =>
    (sections ?? []).slice(0, index).reduce((count, section) => count + section.games.length, 0);
</script>

<TabScreen tab="odds" title="Odds" sections={sectionsBeside('board', BOARD_TABS, tab, chooseBoardTab)}>
  {#snippet actions()}
    <button class="barButton" id="openTerms" aria-label="Betting terms" onclick={openTerms}>
      <Icon name="help" />
    </button>
  {/snippet}
  <div class="stickyHead pinnedHead">
    <TabStrip
      label="Board"
      panel="board"
      options={BOARD_TABS.map((one) => [one, BOARD_TAB_NAMES[one]] as const)}
      value={tab}
      onchange={chooseBoardTab}
    />
    <div class="columns" aria-hidden="true">
      <span></span><span>Spread</span><span>Total</span><span>Moneyline</span>
    </div>
  </div>

  {#if isClosed}
    <p class="closed" role="status">Betting is closed for week {hub.week?.number}. It reopens with the next one.</p>
  {/if}

  {#key tab}
    <div class="board" {...tabPanel('board', tab)} {@attach turnIn(BOARD_TABS.indexOf(tab), reveal)}>
      {#if sections === null && hub.isOffline}
        <ErrorState title="No prices saved" text="Connect once and this board stays readable offline." />
      {:else if sections === null}
        {#each {length: LOADING_ROWS}, row (row)}<BoardGame game={null} />{/each}
      {:else}
        {#if isFeatured && !isClosed && extrasLeft()}<p class="extras">{extrasLeft()}</p>{/if}
        {#if isFeatured && hub.groupParlays?.length}
          {#await import('../parts/group/GroupCards.svelte') then { default: GroupCards }}<GroupCards
              most={1}
            />{/await}
        {/if}
        {#each sections as section, index (section.id)}
          <section aria-labelledby="day-{index}">
            <div class="heading">
              <h2 id="day-{index}">{section.title}</h2>
              {#if section.note}<p>{section.note}</p>{/if}
            </div>
            {#each section.games as game, row (game.id)}
              <div animate:reorder>
                <BoardGame
                  {game}
                  showsLeagueAndDay={isFeatured}
                  postDelay={isPosting ? (rowsBefore(index) + row) * ROW_DELAY_MS : undefined}
                />
              </div>
            {/each}
          </section>
        {:else}
          {#if isFeatured}
            <EmptyState title="No close games right now" text="Every game on offer is under its league." />
          {:else}
            <EmptyState
              title="No {BOARD_TAB_NAMES[tab]} games on the board"
              text="They go up here as soon as there are lines to bet."
            />
          {/if}
        {/each}
        {#if isFeatured && later.screens}<later.screens.CardLink />{/if}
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
  .heading {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    column-gap: var(--space-3);
    padding: var(--space-2) 2px;
  }
  section + section .heading {
    padding-top: var(--space-4);
  }
  h2 {
    font: var(--font-headline);
  }
  .heading p {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .closed,
  .extras {
    padding: var(--space-2) 0 var(--space-3);
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .extras {
    padding: var(--space-2) 2px;
  }
</style>

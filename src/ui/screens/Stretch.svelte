<!-- The home stretch: betting is closed and the last games decide the week. Everyone runs on one 3D track, placed by what
     they would have if the games ended now (scenes/stretch.ts); the games still on stand above it, and one runner's bets
     and what the next play would do below. It opens with the week run from level, once, and ends with the winner. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {hub} from '../../app/hub.svelte.ts';
  import {navigator, openTab} from '../../app/navigation.ts';
  import {isStretchReady, stretchGames, stretchMatches, type StretchGame} from '../../app/stretch.svelte.ts';
  import {isMyWeekHeld} from '../../app/unseenResults.svelte.ts';
  import Stage from '../../kit/stage/Stage.svelte';
  import Screen from '../../kit/ui/Screen.svelte';
  import {arrive, DURATION} from '../../kit/motion.ts';
  import type {Play, Runner} from '../../model/stretch.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import {signed} from '../parts/figures.ts';
  import Icon from '../parts/Icon.svelte';
  import ResultsFirst from '../parts/ResultsFirst.svelte';
  import Field from '../parts/stretch/Field.svelte';
  import Finish from '../parts/stretch/Finish.svelte';
  import GameTile from '../parts/stretch/GameTile.svelte';
  import Plays from '../parts/stretch/Plays.svelte';
  import RunnerPanel from '../parts/stretch/RunnerPanel.svelte';
  import {createShow} from '../parts/stretch/show.svelte.ts';
  import {headline, nameOf} from '../parts/stretch/stretchWords.ts';
  import {reprint} from '../parts/reprint.ts';
  import {textScale} from '../parts/textScale.ts';
  import type {StretchRunner, StretchValues} from '../scenes/stretch.ts';
  import {createSceneLink, type SceneLink} from '../scenes/sceneLink.ts';

  /** the chips the track has room for: rounded out so it seldom has to stretch, and one huge win can't squeeze the rest */
  const RANGE_STEP = 250;
  const MOST_CHIPS = 3000;

  // results that waited before I came are seen first; the ones that come in while I watch are part of the night
  const cameHeld = untrack(isMyWeekHeld);
  const isHeld = $derived(cameHeld && isMyWeekHeld());

  let matchIndex = $state(0);
  const matches = $derived(stretchMatches());
  const match = $derived(matches?.[matchIndex % matches.length] ?? null);
  const show = createShow(() => match);

  const runners = $derived(show.runners);
  const games = $derived(stretchGames(match ? runners.map(({memberId}) => memberId) : undefined));
  let pickedGameId = $state<string | null>(null);
  const tile = $derived<StretchGame | undefined>(games.find(({game}) => game.id === pickedGameId) ?? games[0]);
  let pickedId = $state<string | null>(null);
  const picked = $derived<Runner | undefined>(
    runners.find(({memberId}) => memberId === pickedId) ??
      runners.find(({memberId}) => memberId === hub.memberId) ??
      runners[0],
  );
  const pickedLive = $derived(show.live.find(({memberId}) => memberId === picked?.memberId));
  const range = $derived.by((): readonly [number, number] => {
    const profits = show.live.flatMap(({now, settled}) => [now, settled]);
    const low = Math.min(-RANGE_STEP, ...profits);
    const high = Math.min(MOST_CHIPS, Math.max(RANGE_STEP, ...profits));
    return [Math.floor(low / RANGE_STEP) * RANGE_STEP, Math.ceil(high / RANGE_STEP) * RANGE_STEP];
  });
  const head = $derived(headline(show, games));

  // ---- the lanes: as tall as there is room for, never too thin to tap
  let area = $state<HTMLElement>();
  let areaHeight = $state(0);
  let areaTop = $state(0);
  let screenHeight = $state(0);
  let scroll = $state(0);
  let isFlat = $state(false);
  const rowHeight = $derived.by(() => {
    const [least, most] = [44 * Math.max(1, textScale()), 128];
    return Math.max(least, Math.min(most, areaHeight / Math.max(1, runners.length)));
  });
  const lanes = $derived(Math.min(areaHeight, rowHeight * runners.length));
  const inset = $derived((areaHeight - lanes) / 2);
  $effect(() => {
    void [areaHeight, screenHeight];
    if (area) areaTop = area.offsetTop;
  });

  const noteOf = ({bets, now, settled}: Runner): StretchRunner['note'] => {
    if (!bets.length) return 'settled';
    if (now !== settled) return 'swing';
    return bets.every((one) => one.now.state === 'riding') ? 'riding' : 'level';
  };
  const lineup = $derived(
    runners.map((runner): StretchRunner => ({
      id: runner.memberId,
      name: nameOf(runner.memberId),
      isMe: runner.memberId === hub.memberId,
      place: runner.place === null ? '' : (runner.isTied ? 'T' : '') + runner.place,
      settled: runner.settled,
      now: runner.now,
      note: noteOf(runner),
    })),
  );
  const values = $derived<StretchValues>({
    runners: lineup,
    top: areaTop + inset,
    bottom: areaTop + inset + lanes,
    rowHeight,
    scroll,
    range,
    flood: show.flood,
    beat: show.beat,
    isReplay: show.isReplaying,
    winner: show.winner && {id: show.winner.memberId, isStill: show.isFinishStill},
    winnerY: areaTop + areaHeight * 0.3,
  });
  let link: SceneLink<StretchValues> | null = null;
  $effect(() => {
    // read before the link is there, or this would never run again
    const next = values;
    link?.update(next);
  });
  const isMeasured = $derived(areaHeight > 0 && areaTop > 0 && runners.length > 0);
  /** a scene is made for these runners: others (the next match) get their own */
  const cast = $derived(
    runners
      .map(({memberId}) => memberId)
      .sort()
      .join(),
  );
  const trackScene = () =>
    import('../scenes/stretch.ts').then((module) => {
      link = createSceneLink(untrack(() => values));
      return {default: module.stretchScene(link)};
    });
  const spokenTrack = $derived(
    `The race for the week: ${runners[0] ? nameOf(runners[0].memberId) + ' leads with ' + signed(runners[0].now) : ''}`,
  );

  const ask = (play: Play) => tile && show.ask(tile.game, play);
  const fadeIn = (element: HTMLElement) => void arrive(element, [{opacity: 0}, {}], DURATION.slow);
  const turn = (value: string) => (element: HTMLElement) => {
    void value;
    arrive(element, [{opacity: 0, transform: 'translateY(9px)'}, {}], DURATION.base);
  };
</script>

<Screen id="stretch" title="Home stretch" immersive onback={() => navigator.pop()}>
  <div class="screen" bind:clientHeight={screenHeight}>
    {#if isMeasured && !isHeld}
      {#key cast}
        <div class="track" {@attach fadeIn}>
          <Stage scene={trackScene} label={spokenTrack}>
            {#snippet fallback()}<span {@attach () => void (isFlat = true)}></span>{/snippet}
          </Stage>
        </div>
      {/key}
    {/if}

    <header>
      <button class="barButton" id="leaveStretch" aria-label="Close" onclick={() => navigator.pop()}>
        <Icon name="close" />
      </button>
      <div class="headline" aria-live="polite">
        {#key head.title + head.line}
          <div {@attach turn(head.title)}>
            <p class={['title', head.isNews && 'news']}>{head.title}</p>
            <p class="line">{head.line}</p>
          </div>
        {/key}
      </div>
      {#if matches && matches.length > 1}
        <button class="other" id="nextMatch" onclick={() => (matchIndex += 1)} {@attach reprint(matchIndex)}>
          Match {(matchIndex % matches.length) + 1} of {matches.length}
        </button>
      {:else if !matches && !show.winner && !isHeld && isStretchReady()}
        <button
          class="barButton"
          id="runAgain"
          aria-label="Run the week again"
          disabled={show.isReplaying}
          onclick={show.runAgain}
        >
          <Icon name="replay" />
        </button>
      {/if}
    </header>

    {#if isHeld}
      <div class="alone"><ResultsFirst what="The home stretch" /></div>
    {:else if !isStretchReady()}
      <div class="alone">
        <EmptyState title="Nothing to watch yet" text="The home stretch starts when betting closes for the week.">
          {#snippet action()}
            <button class="button" onclick={() => openTab('standings')}>See the standings</button>
          {/snippet}
        </EmptyState>
      </div>
    {:else}
      {#if games.length && !show.winner}
        <div class="games">
          {#each games as on (on.game.id)}
            <GameTile {on} isSelected={games.length > 1 && on === tile} onselect={() => (pickedGameId = on.game.id)} />
          {/each}
        </div>
      {/if}

      <div class="area" bind:this={area} bind:clientHeight={areaHeight}>
        {#if !show.winner}
          <div class="window" {@attach reprint(cast + show.isReplaying)} style:top="{inset}px" style:height="{lanes}px">
            <Field
              {runners}
              {rowHeight}
              {range}
              selectedId={pickedId === null ? null : (picked?.memberId ?? null)}
              {isFlat}
              isFinal={show.phase === 'over'}
              onselect={(id) => (pickedId = pickedId === id ? null : id)}
              bind:scroll
            />
          </div>
        {/if}
      </div>

      <div class="panel" {@attach reprint(`${show.isReplaying} ${show.winner?.memberId}`)}>
        {#if show.isReplaying}
          <button class="button" id="skipReplay" onclick={show.endReplay}>Skip to now</button>
        {:else if show.winner}
          <Finish field={show.live} />
        {:else if picked && pickedLive}
          <div class="scrolls">
            <RunnerPanel runner={show.asked ? picked : pickedLive} field={runners} changed={show.changed} />
          </div>
          {#if tile?.game.state === 'live'}
            <div class="next">
              <h3>If the next play is</h3>
              <Plays
                game={tile.game}
                who={{
                  id: picked.memberId,
                  name: picked.memberId === hub.memberId ? 'you' : nameOf(picked.memberId),
                  place: pickedLive.place,
                }}
                {match}
                asked={show.asked}
                onask={ask}
              />
            </div>
          {/if}
        {/if}
      </div>
      {#if show.isReplaying}
        <button class="skip" aria-hidden="true" tabindex="-1" onclick={show.endReplay} {@attach fadeIn}></button>
      {/if}
    {/if}
  </div>
</Screen>

<style>
  .screen {
    position: relative;
    display: grid;
    grid-template: auto auto minmax(0, 1fr) auto / minmax(0, 1fr);
    height: 100%;
    padding-top: var(--top-clear);
  }
  .track {
    position: absolute;
    inset: 0;
  }
  header {
    grid-row: 1;
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    height: calc(56 * var(--pt));
    padding: 0 var(--page-gutter);
  }
  .headline {
    flex: 1;
    min-width: 0;
  }
  .headline p {
    margin: 0;
  }
  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: var(--font-headline);
  }
  .news {
    font: var(--font-title);
    font-stretch: var(--width-condensed);
  }
  .line {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .news + .line {
    color: var(--color-text);
  }
  .other {
    flex: none;
    min-height: var(--tap-min);
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-medium);
    background: var(--color-surface-raised);
    font: var(--font-caption);
  }
  .other:active {
    background: var(--color-surface-pressed);
  }
  .games {
    grid-row: 2;
    position: relative;
    display: flex;
    gap: var(--space-2);
    padding: var(--space-2) var(--page-gutter);
    overflow-x: auto;
    scrollbar-width: none;
  }
  .area {
    grid-row: 3;
    position: relative;
    min-height: 0;
  }
  .window {
    position: absolute;
    inset-inline: 0;
  }
  .panel {
    grid-row: 4;
    position: relative;
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3) var(--page-gutter) var(--bottom-clear);
    background: var(--color-background);
    box-shadow: 0 -1px 0 var(--color-line);
  }
  /* two bets show whole; more of them scroll, and the track keeps its room */
  .scrolls {
    height: calc(118 * var(--pt));
    overflow-y: auto;
    touch-action: var(--screen-touch-action);
    overscroll-behavior: contain;
  }
  @media (max-height: 640px) {
    .scrolls {
      height: calc(92 * var(--pt));
    }
  }
  h3 {
    margin: 0 0 var(--space-1);
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .skip {
    position: absolute;
    inset: calc(var(--top-clear) + 60px) 0 calc(var(--bottom-clear) + 70px);
    padding: 0;
    border: 0;
    background: none;
  }
  .alone {
    grid-row: 2;
    position: relative;
    padding: var(--space-6) var(--page-gutter);
  }
</style>

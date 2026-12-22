<!-- A final week told in at most six beats, each a tap away: a wall of flaps turns, from the finger, to the picture of it,
     and the words come once it has. A tap before then brings them at once; one at the left edge goes back a beat; the
     cross leaves. The last beat offers a picture to share. Opened from Home the first time, from Profile after that. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {hub, me, showHistory} from '../../app/hub.svelte.ts';
  import {navigator} from '../../app/navigation.ts';
  import {markRecapSeen, nameInRecap, recapOf, recapWaiting} from '../../app/recap.svelte.ts';
  import {haptic} from '../../kit/haptics.ts';
  import {afterPaced} from '../../kit/pace.svelte.ts';
  import Stage from '../../kit/stage/Stage.svelte';
  import {rise} from '../../kit/transitions.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import {addReloadGuard} from '../../kit/update.ts';
  import {WEEKLY_BANKROLL} from '../../model/limits.ts';
  import type {KeptRecap} from '../../model/recap.ts';
  import {recapBeats, type RecapBeat} from '../../model/recapWords.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import Icon from '../parts/Icon.svelte';
  import {framesFor, type WallSpace} from '../parts/recap/beatPictures.ts';
  import StillWall from '../parts/recap/StillWall.svelte';
  import SharePictureButton from '../parts/share/SharePictureButton.svelte';
  import {createSceneLink, type SceneLink} from '../scenes/sceneLink.ts';
  import type {RecapWallValues} from '../scenes/recapWall.ts';

  let {seasonId, number}: {seasonId: string; number: number} = $props();

  /** the words come anyway if the wall never says it is done (a phone too slow, a scene that stalled) */
  const LONGEST_WAIT_MS = 5000;
  /** the share of the screen at its left that goes back a beat */
  const BACK_EDGE = 0.22;

  $effect(() => (hub.memberId ? showHistory(hub.memberId) : undefined));
  const found = $derived(recapOf(seasonId, number));
  /** fixed once it is known: a name that changes meanwhile starts nothing over */
  let shown = $state.raw<{kept: KeptRecap; beats: RecapBeat[]; isNewest: boolean} | null>(null);
  $effect(() => {
    if (!found) return;
    untrack(() => {
      if (shown) return;
      const isNewest = found.number === recapWaiting()?.number;
      shown = {kept: found, beats: recapBeats(found.recap, nameInRecap), isNewest};
      if (isNewest) markRecapSeen();
    });
  });

  let index = $state(0);
  let isTold = $state(false);
  const beats = $derived(shown?.beats ?? []);
  const beat = $derived(beats[index]);
  const isLast = $derived(index === beats.length - 1);
  const next = $derived(
    shown?.isNewest && hub.week
      ? `Week ${hub.week.number} is open. Everyone starts level again, at ${WEEKLY_BANKROLL.toLocaleString('en-US')}.`
      : '',
  );

  let [headerHeight, panelHeight] = $state([0, 0]);
  /** the wall ends where the words begin */
  const covered = $derived({top: headerHeight, bottom: 0});
  const tellOf =
    (told: RecapBeat, {recap}: KeptRecap) =>
    (space: WallSpace) =>
      framesFor(told, recap, space);
  const tell = $derived(shown && beat ? tellOf(beat, shown.kept) : null);
  const tellNow = () => void (isTold = true);

  let link: SceneLink<RecapWallValues> | null = null;
  const wall = () => {
    link = createSceneLink<RecapWallValues>({tell: tell!, tappedAt: null, covered, ontold: tellNow});
    const made = link;
    return () => import('../scenes/recapWall.ts').then((module) => ({default: module.recapWallScene(made)}));
  };
  $effect(() => (beat && !isTold ? afterPaced(LONGEST_WAIT_MS, tellNow) : undefined));
  $effect(() => {
    const release = addReloadGuard(() => !!shown && !isLast);
    return () => void release();
  });

  function show(at: number, tappedAt: RecapWallValues['tappedAt']) {
    index = at;
    isTold = false;
    link?.update({tell: tell!, tappedAt, covered, ontold: tellNow});
  }
  function advance(tappedAt: RecapWallValues['tappedAt'] = null) {
    haptic();
    if (!isTold) return tellNow();
    if (isLast) return navigator.pop();
    show(index + 1, tappedAt);
  }
  /** a tap on the wall does what the button at the foot does, and the wall turns from there */
  const tapAnywhere = (element: HTMLElement) => {
    const onClick = (event: MouseEvent) => {
      if ((event.target as Element).closest('button, a')) return;
      const box = element.getBoundingClientRect();
      const tappedAt = {x: event.clientX - box.left, y: event.clientY - box.top};
      if (tappedAt.x < box.width * BACK_EDGE && index > 0) {
        haptic();
        show(index - 1, tappedAt);
      } else if (!(isLast && isTold)) advance(tappedAt);
    };
    element.addEventListener('click', onClick);
    return () => element.removeEventListener('click', onClick);
  };
  const fromButton = (event: MouseEvent) => {
    const button = (event.currentTarget as Element).getBoundingClientRect();
    const box = (event.currentTarget as Element).closest('.recap')!.getBoundingClientRect();
    advance({x: button.left + button.width / 2 - box.left, y: button.top - box.top});
  };
  const username = $derived(me()?.username ?? '');
</script>

{#snippet words(said: RecapBeat, isEnd: boolean)}
  <h2>{said.headline}</h2>
  <p>{said.detail}</p>
  {#if isEnd && next}<p class="next">{next}</p>{/if}
{/snippet}

{#if found === null && !shown}
  <Screen id="recap" title="Week {number} recap" onback={() => navigator.pop()}>
    <EmptyState title="No recap for this week" text="It may be from before Sports Hub kept them, or you’re offline." />
  </Screen>
{:else}
  <Screen id="recap" title="Week {number} recap" immersive onback={() => navigator.pop()}>
    <div class="recap" {@attach tapAnywhere}>
      <div class="wall" aria-hidden="true" style:bottom="{panelHeight}px">
        {#if tell && panelHeight && headerHeight}
          <Stage scene={untrack(wall)} label="A wall of flaps">
            {#snippet fallback()}<StillWall {tell} {covered} onshown={tellNow} />{/snippet}
          </Stage>
        {/if}
      </div>
      {#if shown && beat}
        <header bind:offsetHeight={headerHeight}>
          <span class="week">Week {number}</span>
          <span class="beats" role="img" aria-label="{index + 1} of {beats.length}">
            {#each beats as { kind }, at (kind)}<i class={[at < index && 'past', at === index && 'now']}></i>{/each}
          </span>
          <button class="close" id="closeRecap" aria-label="Close the recap" onclick={() => navigator.pop()}>
            <Icon name="close" />
          </button>
        </header>
        <div class="panel" bind:offsetHeight={panelHeight}>
          <div class="said">
            <!-- as tall as the longest of them, so the wall never moves -->
            {#each beats as said, at (said.kind)}
              <div class="words sizer" aria-hidden="true" inert>
                <span class="lead">{said.lead}</span>{@render words(said, at === beats.length - 1)}
              </div>
            {/each}
            {#key index}
              <div class="words" role="status">
                <span class="lead" in:rise={{y: 8}}>{beat.lead}</span>
                {#if isTold}<div class="told" in:rise={{y: 14}}>{@render words(beat, isLast)}</div>{/if}
              </div>
            {/key}
          </div>
          <footer>
            {#if isLast && isTold}
              <div class="share" in:rise={{y: 10}}>
                <SharePictureButton label="Share" subject={{kind: 'week', number, recap: shown.kept.recap, username}} />
              </div>
            {/if}
            <button class="button primary" id="advanceRecap" onclick={fromButton}>
              {#key isLast && isTold}<span in:rise={{y: 6, duration: 200}}>
                  {isLast && isTold ? 'Done' : 'Next'}
                </span>{/key}
            </button>
          </footer>
        </div>
      {/if}
    </div>
  </Screen>
{/if}

<style>
  .recap,
  .wall {
    position: absolute;
    inset: 0;
  }
  .wall {
    /* Home's strip of it grows into the whole */
    view-transition-name: recap-wall;
    background: var(--color-seam);
  }
  header {
    position: absolute;
    inset: 0 0 auto;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    padding: var(--top-clear) var(--page-gutter) var(--space-1);
    /* the wall goes on up behind it, dimmed enough to read on */
    background: linear-gradient(var(--color-seam) 45%, transparent);
  }
  .week {
    font: var(--font-team);
  }
  .beats {
    display: flex;
    gap: var(--space-1);
  }
  .beats i {
    width: 18px;
    height: 10px;
    border-radius: 2px;
    background: linear-gradient(var(--color-flap-top) 50%, var(--color-flap) 50%);
    transition: background-color var(--duration-base) var(--ease-out);
  }
  .beats .past {
    background: var(--color-text-faint);
  }
  .beats .now {
    background: var(--color-text);
  }
  .close {
    justify-self: end;
    display: grid;
    place-items: center;
    width: var(--tap-min);
    height: var(--tap-min);
    margin-right: calc(var(--space-3) * -1);
    padding: 0;
    border: 0;
    background: none;
    color: var(--color-text);
  }
  .close:active {
    opacity: 0.6;
  }
  .panel {
    position: absolute;
    inset: auto 0 0;
    display: grid;
    gap: var(--space-4);
    max-height: 72%;
    padding: var(--space-4) var(--page-gutter) var(--bottom-clear);
    background: var(--color-background);
    box-shadow: var(--shadow-groove);
  }
  .said {
    display: grid;
    min-height: 0;
    overflow-y: auto;
  }
  .words {
    grid-area: 1 / 1;
  }
  .sizer {
    visibility: hidden;
  }
  .lead {
    display: block;
    margin-bottom: var(--space-1);
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  h2 {
    font: var(--font-large-title);
    font-stretch: var(--width-poster);
    text-wrap: balance;
  }
  p {
    margin-top: var(--space-2);
    font: var(--font-callout);
    text-wrap: pretty;
  }
  .next {
    color: var(--color-text-muted);
  }
  footer {
    display: flex;
    gap: var(--space-2);
  }
  footer .button,
  .share {
    flex: 1;
  }
</style>

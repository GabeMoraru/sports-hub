<!-- The trophy case: my season ticket, two shelves of this season's trophies in foil, and under them the seasons gone by,
     each as the best thing it won. A finger over it, the phone's tilt, and the
     page scrolling by all move the light. A tap picks a trophy up; another puts it back. Places not earned yet are cut
     outlines with what they take. The foil is one canvas (scenes/trophyCase.ts); everything readable is on the page. -->
<script lang="ts">
  import {tick, untrack, type Snippet} from 'svelte';
  import {fade, fly} from 'svelte/transition';
  import {me} from '../../../app/hub.svelte.ts';
  import {draggable} from '../../../kit/gesture.ts';
  import {haptic} from '../../../kit/haptics.ts';
  import {reducedMotion} from '../../../kit/motion.ts';
  import {popIn, popOut, rise} from '../../../kit/transitions.ts';
  import {afterPaced} from '../../../kit/pace.svelte.ts';
  import Stage from '../../../kit/stage/Stage.svelte';
  import type {CaseControls, CasePiece} from '../../scenes/trophyCase.ts';
  import SharePictureButton from '../share/SharePictureButton.svelte';
  import {textScale} from '../textScale.ts';
  import {HELD_FOOT, layoutCase, type CaseCounts} from '../../scenes/caseLayout.ts';
  import {OUTLINES} from '../../scenes/trophyShapes.ts';
  import {openTicket} from '../../sheets/index.ts';
  import CupArriving from './CupArriving.svelte';
  import {takeHandedOver} from './handedOver.ts';
  import {askForTilt, followTilt, mustAskForTilt} from './tilt.ts';
  import type {TrophyPlace} from './trophies.ts';
  import TrophyStill from './TrophyStill.svelte';

  let {
    pieces,
    places,
    ticketLabel,
    children,
  }: {
    pieces: CasePiece[];
    places: TrophyPlace[];
    ticketLabel: string;
    /** buttons that stand under the case */
    children?: Snippet;
  } = $props();

  let width = $state(0);
  const pastCount = $derived(places.filter((place) => place.isPast).length);
  const scale = textScale();
  const counts = $derived({season: places.length - pastCount, past: pastCount, textScale: scale});
  const layout = $derived(layoutCase(width || 1, counts));
  let heldId = $state<string | null>(null);
  /** a new season empties the shelves, also from under a hand */
  const held = $derived(places.find((place) => place.id === heldId && place.isEarned) ?? null);
  const label = $derived(`Trophy case: ${ticketLabel}`);
  /** new words mean new art: the case is built again */
  const artKey = $derived(JSON.stringify(pieces));

  /** apart, as plain text: the list itself is made anew with every score, and the scene must not be */
  const countsKey = $derived(JSON.stringify(counts));

  let controls: CaseControls | null = null;
  /** no WebGL: a still print, with no light to move */
  let isStill = $state(false);
  const scene = $derived.by(() => {
    const shown = JSON.parse(artKey) as CasePiece[];
    const shownCounts = JSON.parse(countsKey) as CaseCounts;
    return () =>
      import('../../scenes/trophyCase.ts').then(({trophyCase}) =>
        trophyCase(shown, shownCounts, (made) => {
          controls = made;
          made.hold(heldId);
          if (arrivingId && !hasComeDown) made.expect(arrivingId);
          isCaseReady = true;
          followScroll();
        }),
      );
  });

  /** the cup straight from the crowning: its picture comes down to where a trophy is held, then the case has the cup itself
      and sets it on its shelf */
  const arriving = reducedMotion.matches ? null : takeHandedOver();
  const arrivingId = untrack(() =>
    arriving ? (pieces.find(({id, cup}) => cup && [arriving.seasonId, 'champion'].includes(id))?.id ?? null) : null,
  );
  let isCaseReady = $state(false);
  let hasComeDown = $state(false);
  const isArriving = $derived(!!arrivingId && !(hasComeDown && isCaseReady));
  $effect(() => {
    if (!arrivingId || isArriving) return undefined;
    untrack(() => controls?.arrive(arrivingId, arriving!.turn));
    const index = places.findIndex(({id}) => id === arrivingId);
    // it falls out of sight first, and the page follows it down
    return afterPaced(300, () => {
      box.querySelectorAll('.place')[index]?.scrollIntoView({block: 'center', behavior: 'smooth'});
      haptic();
    });
  });

  /** the finger or key that picked it up is on a button that is now behind it: the story takes the focus, then gives it back */
  let pickedFrom: HTMLElement | null = null;
  async function hold(id: string | null) {
    haptic();
    if (id) pickedFrom = document.activeElement as HTMLElement | null;
    heldId = id;
    controls?.hold(id);
    // a case taller than the screen may have its top, where a trophy is held up, scrolled away
    if (id && box.getBoundingClientRect().top < 0)
      box.scrollIntoView({block: 'start', behavior: reducedMotion.matches ? 'instant' : 'smooth'});
    await tick();
    if (id) box.querySelector<HTMLElement>('.story h3')?.focus({preventScroll: true});
    else pickedFrom?.focus({preventScroll: true});
  }

  $effect(() => {
    if (heldId && !held) heldId = null;
  });

  let box: HTMLElement;
  function followScroll() {
    if (!box) return;
    const {top, height} = box.getBoundingClientRect();
    controls?.scrollTo(Math.min(1, Math.max(-1, ((top + height / 2) / innerHeight) * 2 - 1)));
  }
  function followFinger(event: PointerEvent) {
    const {left, top, height} = box.getBoundingClientRect();
    controls?.lean(((event.clientX - left) / width) * 2 - 1, 1 - ((event.clientY - top) / height) * 2);
  }
  const heldPiece = $derived(pieces.find(({id}) => id === heldId));
  const heldCup = $derived(isStill ? undefined : heldPiece?.cup);
  const isCupHeld = $derived(!!heldCup);
  let lastX = 0;
  /** a turn is not a tap: it must not put the cup back */
  let hasTurned = false;
  const turnCup = draggable({
    axis: 'x',
    startsAt: () => ((hasTurned = false), isCupHeld),
    onStart: () => ((lastX = 0), (hasTurned = true)),
    onMove({deltaX}) {
      controls?.turnBy(deltaX - lastX);
      lastX = deltaX;
    },
    onEnd: ({velocityX}) => controls?.release(velocityX),
    onCancel: () => controls?.release(0),
  });
  const letGo = () => controls?.lean(0, 0);

  const leave = (node: Element) =>
    reducedMotion.matches ? fade(node, {duration: 140}) : fly(node, {y: 10, duration: 140});

  let tilt = $state<'off' | 'on' | 'refused'>(mustAskForTilt() ? 'off' : 'on');
  $effect(() => {
    return tilt === 'on' ? followTilt((x, y) => controls?.lean(x, y)) : undefined;
  });
  async function turnOnTilt() {
    tilt = (await askForTilt()) ? 'on' : 'refused';
  }
  const outlineStyle = (index: number) => {
    const {x, y, width: across, height} = layout.places[index];
    return `left:${x - across / 2}px;top:${y - height / 2}px;width:${across}px;height:${height}px`;
  };
</script>

<!-- a scroll anywhere above it: scroll events do not bubble, but they can be caught on the way down -->
<svelte:document onscrollcapture={followScroll} />

<!-- moving the light is a pleasure, not a control: everything it shows can be read and reached without it -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="case"
  bind:this={box}
  bind:clientWidth={width}
  style:height="{layout.height}px"
  onpointermove={followFinger}
  onpointerdown={followFinger}
  onpointerleave={letGo}
  onpointercancel={letGo}
>
  <div class={['fittings', held && 'hushed']}>
    {#each layout.shelves as shelf (shelf)}<i class="shelf" style:top="{shelf}px"></i>{/each}
    {#each places as place, index (place.id)}
      {#if !place.isEarned}
        {const outline = $derived(OUTLINES[place.shape])}
        <svg
          class="empty"
          style={outlineStyle(index)}
          viewBox="0 0 {outline.width} {outline.height}"
          aria-hidden="true"
        >
          {#each outline.layers as layer (layer)}<path d={layer} />{/each}
        </svg>
      {/if}
    {/each}
  </div>

  {#if width}
    <div class="foil">
      {#key artKey + countsKey}
        <Stage {scene} {label}>
          {#snippet fallback()}
            <TrophyStill {pieces} {counts} {width} {heldId} onshown={() => (isStill = true)} />
          {/snippet}
        </Stage>
      {/key}
    </div>
  {/if}

  <div class={['words', held && 'hushed']} inert={!!held}>
    {#each places as place, index (place.id)}
      {#if index === counts.season}<h3 class="pastHeading" style:top="{layout.pastHeading}px">Past seasons</h3>{/if}
      {const at = $derived(layout.places[index])}
      {const column = $derived((width - 24) / 3)}
      <svelte:element
        this={place.isEarned ? 'button' : 'div'}
        class={['place', place.isEarned && 'earned']}
        style:left="{at.x - column / 2}px"
        style:top="{at.y - at.height / 2}px"
        style:width="{column}px"
        style:padding-top="{at.height + 13}px"
        role={place.isEarned ? 'button' : undefined}
        onclick={place.isEarned ? () => hold(place.id) : undefined}
      >
        <strong>{place.title}</strong>
        <span>{place.isEarned || place.isPast ? '' : 'Not yet. '}{place.note}</span>
      </svelte:element>
    {/each}
  </div>

  {#if isArriving && arriving && width}
    <CupArriving cup={arriving} {width} oncomedown={() => (hasComeDown = true)} />
  {/if}

  {#if held}
    <button
      class="putBack"
      aria-label="Put the trophy back"
      {@attach turnCup}
      onclick={() => !hasTurned && hold(null)}
      transition:fade={{duration: 140}}
    ></button>
    <div class="story" style:top="{HELD_FOOT}px" in:rise out:leave aria-live="polite">
      <h3 tabindex="-1">{held.title}</h3>
      <p>{held.story}{heldCup?.run.length ? ' Turn it with a finger: your run is on the back.' : ''}</p>
      <div class="actions">
        {#if held.betId}
          <button class="button" onclick={() => held?.betId && openTicket(held.betId)}>Open the ticket</button>
        {:else if heldPiece}
          <!-- one with a ticket is shared from the ticket -->
          <div class="share">
            <SharePictureButton
              label="Share"
              subject={{
                kind: 'trophy',
                piece: heldPiece,
                title: held.title,
                note: held.note,
                username: me()?.username ?? '',
              }}
            />
          </div>
        {/if}
        <button class="button" onclick={() => hold(null)}>Put it back</button>
      </div>
    </div>
  {/if}
</div>

<div class="under">
  {@render children?.()}
  {#if mustAskForTilt() && !isStill && !reducedMotion.matches}
    <!-- the answer is said in the button's own place, so nothing below moves -->
    <div class="tilt">
      {#if tilt === 'off'}
        <button class="button" onclick={turnOnTilt} out:popOut>Follow phone tilt</button>
      {:else}
        <p class="note" role="status" in:popIn>
          {tilt === 'on' ? 'Tilt your phone to move the light.' : 'Motion is off. Move a finger over the case instead.'}
        </p>
      {/if}
    </div>
  {/if}
</div>

<style>
  .case {
    position: relative;
    margin-inline: calc(var(--page-gutter) * -0.5);
    border-radius: var(--radius-flap);
    background: linear-gradient(var(--color-flap-top), var(--color-flap));
    box-shadow: var(--shadow-recess);
    touch-action: pan-y;
    scroll-margin-top: calc(var(--top-clear) + 56px);
  }
  .fittings,
  .foil,
  .words {
    position: absolute;
    inset: 0;
  }
  .foil {
    pointer-events: none;
  }
  .shelf {
    position: absolute;
    inset-inline: 0;
    height: 3px;
    background: var(--color-line);
    box-shadow: 0 5px 8px var(--color-seam);
  }
  .empty {
    position: absolute;
    overflow: visible;
  }
  .empty path {
    fill: var(--color-seam);
    fill-rule: evenodd;
    stroke: color-mix(in srgb, var(--color-text-faint) 60%, transparent);
    stroke-width: 3;
  }
  .fittings,
  .words {
    transition: opacity var(--duration-base) var(--ease-out);
  }
  .hushed {
    opacity: 0;
  }
  .place {
    position: absolute;
    display: grid;
    gap: 1px;
    padding: 0 5px;
    border: 0;
    background: none;
    text-align: center;
    font: var(--font-caption);
    line-height: 1.2;
    color: var(--color-text-muted);
    text-wrap: balance;
  }
  .place strong {
    font: var(--font-team);
    font-size: min(1.15em, 5.4vw);
    color: var(--color-text);
  }
  .putBack {
    position: absolute;
    inset: 0;
    width: 100%;
    border: 0;
    background: none;
  }
  .story {
    position: absolute;
    inset: 0;
    display: grid;
    align-content: start;
    gap: var(--space-1);
    padding: 0 var(--space-4) var(--space-4);
    text-align: center;
  }
  .pastHeading {
    position: absolute;
    inset-inline: 0;
    padding-top: var(--space-3);
    text-align: center;
    font: var(--font-headline);
  }
  .story h3 {
    outline: none;
    font: var(--font-title);
  }
  .story p {
    font: var(--font-callout);
    color: var(--color-text);
    text-wrap: balance;
  }
  .actions {
    display: flex;
    gap: var(--space-2);
    margin-top: var(--space-3);
  }
  .actions > * {
    flex: 1;
  }
  .actions :global(.button) {
    padding-inline: var(--space-2);
  }
  .under {
    display: flex;
    gap: var(--space-2);
    margin-top: var(--space-3);
  }
  .under :global(.button) {
    flex: 1;
    min-height: var(--tap-min);
    padding-inline: var(--space-2);
    font: var(--font-team);
  }
  .tilt {
    flex: 1;
    display: grid;
  }
  .tilt > * {
    grid-area: 1 / 1;
  }
  .note {
    align-self: center;
    text-align: center;
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  @media (prefers-reduced-motion: reduce) {
    .fittings,
    .words {
      transition-duration: 140ms;
    }
  }
</style>

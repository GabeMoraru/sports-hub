<!-- One full screen: it scrolls its own content under a TopBar (kit/ui/TopBar.svelte) and keeps clear of the status
     bar and the home indicator. With `largeTitle`, the title sits big at the top of the content and moves into the bar
     as it scrolls away, iOS style. `onback` shows the back button and lets a swipe to the right (or Escape, on a
     keyboard, with no sheet open) go back. `onswipeleft`, `onswiperight`: where a swipe leads on a screen without it
     (the tabs on either side). A swipe starts in empty space, or at the left edge over anything to go back.
     `leading`: what stands at the bar's left when there is no back button (a tab's title), in place of the centered one:
     that screen writes its own h1. Every other one has `title` as its h1, seen with `largeTitle` and only spoken without.
     `immersive`: no bar and no padding (a full-bleed 3D or game screen); a scrim keeps the status bar readable.
     Both edges: nothing readable or tappable under the status bar's blur (--top-clear) or the home indicator
     (--bottom-clear), nor under a bar the app docks at the foot (--app-foot: its height, set by the app around the
     screen; 0 without one); content scrolls under a frosted top bar and fades out at the foot. test/mobile.js checks. -->
<script lang="ts">
  import type {Snippet} from 'svelte';
  import {draggable} from '../gesture.ts';
  import {animate, DURATION, EASE, reducedMotion} from '../motion.ts';
  import {anySheetOpen} from '../sheets.svelte.ts';
  import TopBar from './TopBar.svelte';

  let {
    id,
    title,
    largeTitle = false,
    onback,
    onswipeleft,
    onswiperight = onback,
    immersive = false,
    titleTransitionName,
    leading,
    actions,
    children,
  }: {
    /** the screen's id: tests and View Transitions name it */
    id: string;
    title: string;
    largeTitle?: boolean;
    onback?: () => void;
    onswipeleft?: () => void;
    onswiperight?: () => void;
    immersive?: boolean;
    /** a view-transition-name for the large title: the element that opened this screen, given the same name, morphs
        into it on push and back on pop (e.g. a list row's title) */
    titleTransitionName?: string;
    leading?: Snippet;
    actions?: Snippet;
    children: Snippet;
  } = $props();

  // the bar's frost and title follow the scroll; written as a style property, no state change per frame
  let titleShown = $state(false);
  const LARGE_TITLE_SCROLL_PX = 44;
  function followScroll(scroller: HTMLElement) {
    let frame = 0;
    const update = () => {
      frame = 0;
      const top = scroller.scrollTop;
      scroller.parentElement!.style.setProperty('--scrolled', String(Math.min(1, Math.max(0, top / 24))));
      titleShown = !largeTitle || top > LARGE_TITLE_SCROLL_PX;
    };
    const onScroll = () => (frame ||= requestAnimationFrame(update));
    scroller.addEventListener('scroll', onScroll, {passive: true});
    update();
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }

  // the finger drags the screen a little way; letting go far or fast enough changes it (Home Screen apps have no
  // browser back gesture), and anything else springs back
  const EDGE_PX = 24,
    SWIPE_PX = 70,
    FLING_PX_PER_MS = 0.5,
    FOLLOW = 0.4,
    /** with nothing on that side */
    FOLLOW_NOWHERE = 0.12;
  const CONTROLS = 'button, a, input, textarea, select, label, summary, [contenteditable], .selectable';
  const isZoomedIn = () => (visualViewport?.scale ?? 1) > 1.01;

  /** nothing under the finger has a use of its own for a press or a sideways drag */
  function isEmptySpace(target: Element, screen: Element) {
    if (target.closest(CONTROLS)) return false;
    const screensOwn = getComputedStyle(screen).touchAction;
    for (let element: Element | null = target; element && element !== screen; element = element.parentElement) {
      const {touchAction, overflowX} = getComputedStyle(element);
      if (touchAction !== screensOwn && /none|pan-y/.test(touchAction)) return false;
      if ((overflowX === 'auto' || overflowX === 'scroll') && element.scrollWidth > element.clientWidth) return false;
    }
    return true;
  }

  function swipeable(screen: HTMLElement) {
    let offset = 0;
    const settle = () => {
      if (!offset) return;
      screen.style.transform = '';
      const from = {transform: `translateX(${offset}px)`};
      animate(screen, [from, {transform: 'none'}], {duration: DURATION.base, easing: EASE.out});
      offset = 0;
    };
    const stopDragging = draggable({
      axis: 'x',
      startsAt: (event) =>
        !isZoomedIn() && ((!!onback && event.clientX <= EDGE_PX) || isEmptySpace(event.target as Element, screen)),
      onMove({deltaX}) {
        if (reducedMotion.matches) return;
        offset = deltaX * ((deltaX > 0 ? onswiperight : onswipeleft) ? FOLLOW : FOLLOW_NOWHERE);
        screen.style.transform = `translateX(${offset}px)`;
      },
      onEnd({deltaX, velocityX}) {
        const distance = Math.abs(deltaX),
          speed = velocityX * Math.sign(deltaX);
        // the change of screen starts from where the finger left this one
        settle();
        if (distance > SWIPE_PX || (distance > 20 && speed > FLING_PX_PER_MS))
          (deltaX > 0 ? onswiperight : onswipeleft)?.();
      },
      onCancel: settle,
    })(screen);
    // sideways drags are the screen's own, except zoomed in, where they move the zoomed page
    const claimSidewaysDrags = () =>
      screen.style.setProperty('--screen-touch-action', isZoomedIn() ? 'auto' : 'pan-y pinch-zoom');
    claimSidewaysDrags();
    visualViewport?.addEventListener('resize', claimSidewaysDrags);
    return () => {
      stopDragging();
      visualViewport?.removeEventListener('resize', claimSidewaysDrags);
    };
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key === 'Escape' && onback && !anySheetOpen() && !event.defaultPrevented) onback();
  }}
/>

<section
  class={['screen', immersive && 'immersive']}
  id="screen-{id}"
  data-screen={id}
  aria-label={title}
  {@attach swipeable}
>
  {#if !largeTitle && !leading}<h1 class="srOnly">{title}</h1>{/if}
  {#if immersive}
    <div class="statusScrim" aria-hidden="true"></div>
    <div class="immersiveContent">{@render children()}</div>
  {:else}
    <TopBar {title} {titleShown} {onback} {leading} {actions} />
    <div class="scroller" {@attach followScroll}>
      {#if largeTitle}<h1 class="largeTitle" style:view-transition-name={titleTransitionName}>{title}</h1>{/if}
      {@render children()}
    </div>
    <div class="homeIndicatorFade" aria-hidden="true"></div>
  {/if}
</section>

<style>
  .screen {
    position: relative;
    height: var(--screen);
    overflow: clip;
    isolation: isolate;
    touch-action: var(--screen-touch-action);
  }
  .scroller {
    height: 100%;
    overflow-y: auto;
    /* a box that scrolls does not take it from the screen: every one that fills a screen says it again */
    touch-action: var(--screen-touch-action);
    overscroll-behavior-y: contain;
    padding: calc(var(--top-clear) + 52px) calc(var(--page-gutter) + var(--safe-right))
      calc(var(--app-foot, 0px) + var(--bottom-clear) + var(--space-6)) calc(var(--page-gutter) + var(--safe-left));
    -webkit-overflow-scrolling: touch;
  }
  .largeTitle {
    margin: 0 0 var(--space-4);
    font: var(--font-large-title);
    letter-spacing: -0.01em;
    text-wrap: balance;
  }
  /* the foot's scroll edge: content scrolling past the home indicator fades out instead of running under it */
  .homeIndicatorFade {
    position: absolute;
    inset: auto 0 0;
    height: calc(var(--bottom-clear) + var(--space-4));
    z-index: 10;
    pointer-events: none;
    background: linear-gradient(transparent, var(--color-background) 85%);
  }
  .immersiveContent {
    position: absolute;
    inset: 0;
  }
  /* under the status bar of an immersive screen: the background fades in so the clock and battery stay readable */
  .statusScrim {
    position: absolute;
    inset: 0 0 auto;
    height: calc(var(--top-clear) + 12px);
    z-index: 10;
    pointer-events: none;
    background: linear-gradient(color-mix(in srgb, var(--color-background) 75%, transparent), transparent);
  }
</style>

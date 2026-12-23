<!-- The app shell: the screen on top of the navigator's stack, the foot (docked bet slip and tab bar), and the open
     sheets. Welcome lies over all of it until there is a member and their first minute is done (app/firstRun.svelte.ts);
     when it fades away the screen beneath is already there. -->
<script lang="ts">
  import {followLastSeason, settlePlate} from './app/plate.ts';
  import {welcomeStep} from './app/firstRun.svelte.ts';
  import {hub} from './app/hub.svelte.ts';
  import {isFullScreen, isTab, navigator} from './app/navigation.ts';
  import {slip} from './app/slipState.svelte.ts';
  import SheetHost from './kit/ui/SheetHost.svelte';
  import {later, loadEverythingLater} from './ui/laterScreens.svelte.ts';
  import ComingScreen from './ui/parts/ComingScreen.svelte';
  import TabBar from './ui/parts/TabBar.svelte';
  import Home from './ui/screens/Home.svelte';
  import Turnover from './ui/screens/Turnover.svelte';
  import Welcome from './ui/screens/Welcome.svelte';

  // whether the last season's champion still has to be told
  $effect(followLastSeason);
  $effect(settlePlate);

  const route = $derived(navigator.current);
  const isWelcoming = $derived(welcomeStep() !== null);
  const hasFoot = $derived(!isWelcoming && !isFullScreen(route));
  const hasDock = $derived(hasFoot && slip.picks.length > 0);

  // the other screens' code, once the first screen has been painted
  $effect(() => {
    if (welcomeStep() === 'waiting') return;
    const afterPaint = () => requestAnimationFrame(() => void loadEverythingLater().catch(() => {}));
    const frame = requestAnimationFrame(afterPaint);
    return () => cancelAnimationFrame(frame);
  });
</script>

{#snippet coming()}
  <ComingScreen onback={isTab(route.screen) ? undefined : () => navigator.pop()} />
{/snippet}

<div class={['shell', hasFoot && 'withFoot', hasDock && 'withDock']}>
  {#if isWelcoming}
    <div class="beneath"></div>
  {:else if route.screen === 'home'}
    <Home />
  {:else if route.screen === 'turnover'}
    <!-- a new week is another table -->
    {#key hub.week?.id}<Turnover />{/key}
  {:else if !later.screens}
    {@render coming()}
  {:else if route.screen === 'odds'}
    <later.screens.Odds />
  {:else if route.screen === 'bets'}
    <later.screens.MyBets />
  {:else if route.screen === 'standings'}
    <later.screens.Standings />
  {:else if route.screen === 'profile'}
    <later.screens.Profile />
  {:else if route.screen === 'game'}
    <later.screens.GameDetail gameId={route.gameId} />
  {:else if route.screen === 'slip'}
    <later.screens.BetSlip />
  {:else if route.screen === 'result'}
    <later.screens.Results betId={route.betId} />
  {:else if route.screen === 'member'}
    <later.screens.MemberDetail memberId={route.memberId} />
  {:else if route.screen === 'clinch'}
    <!-- a few seconds, twice or three times a season: not in the later screens' code -->
    {#await import('./ui/screens/Clinch.svelte') then { default: Clinch }}<Clinch />{/await}
  {:else if !later.moments}
    {@render coming()}
  {:else if route.screen === 'allIn'}
    <later.moments.AllIn betId={route.betId} />
  {:else if route.screen === 'recap'}
    <later.moments.Recap seasonId={route.seasonId} number={route.number} />
  {:else if route.screen === 'groupParlay'}
    {#key route.groupParlayId}<later.moments.GroupParlay groupParlayId={route.groupParlayId} />{/key}
  {:else if route.screen === 'bracket'}
    <later.moments.Bracket />
  {:else if route.screen === 'card'}
    <later.moments.DailyCard />
  {:else if route.screen === 'plate'}
    <later.moments.Plate />
  {:else if route.screen === 'stretch'}
    <!-- a new week is another race -->
    {#key hub.week?.id}<later.moments.Stretch />{/key}
  {:else if route.screen === 'crowning'}
    {#key route.seasonId}<later.moments.Crowning seasonId={route.seasonId} />{/key}
  {:else if route.screen === 'plateWon'}
    {#key route.seasonId}<later.moments.PlateWon seasonId={route.seasonId} />{/key}
  {/if}
  {#if hasFoot}
    <div class="foot">
      {#if hasDock && later.screens}<later.screens.SlipDock />{/if}
      <TabBar />
    </div>
  {/if}
  {#if isWelcoming}<Welcome />{/if}
</div>

<SheetHost />

<style>
  .shell {
    --tab-bar-height: calc(54 * var(--pt));
    --dock-height: calc(60 * var(--pt));
    position: relative;
  }
  .withFoot {
    --app-foot: var(--tab-bar-height);
  }
  .withDock {
    --app-foot: calc(var(--tab-bar-height) + var(--dock-height));
  }
  /* nothing yet, but as tall as a screen: Welcome lies over it */
  .beneath {
    height: var(--screen);
  }
  /* it stays put while the screens above it change (its own part of every View Transition) */
  .foot {
    position: absolute;
    inset: auto 0 0;
    z-index: 20;
    view-transition-name: app-foot;
  }
</style>

<!-- The app shell: the screen on top of the navigator's stack, the foot (docked bet slip and tab bar), and the open
     sheets. Welcome lies over all of it until there is a member and their first minute is done (app/firstRun.svelte.ts);
     when it fades away the screen beneath is already there. -->
<script lang="ts">
  import {followLastSeason, settlePlate} from './app/plate.ts';
  import {welcomeStep} from './app/firstRun.svelte.ts';
  import {hub} from './app/hub.svelte.ts';
  import {isFullScreen, navigator} from './app/navigation.ts';
  import {slip} from './app/betSlip.svelte.ts';
  import SheetHost from './kit/ui/SheetHost.svelte';
  import SlipDock from './ui/parts/SlipDock.svelte';
  import TabBar from './ui/parts/TabBar.svelte';
  import AllIn from './ui/screens/AllIn.svelte';
  import BetSlip from './ui/screens/BetSlip.svelte';
  import Bracket from './ui/screens/Bracket.svelte';
  import Crowning from './ui/screens/Crowning.svelte';
  import GameDetail from './ui/screens/GameDetail.svelte';
  import Home from './ui/screens/Home.svelte';
  import MemberDetail from './ui/screens/MemberDetail.svelte';
  import MyBets from './ui/screens/MyBets.svelte';
  import Odds from './ui/screens/Odds.svelte';
  import Profile from './ui/screens/Profile.svelte';
  import Recap from './ui/screens/Recap.svelte';
  import Results from './ui/screens/Results.svelte';
  import Standings from './ui/screens/Standings.svelte';
  import Plate from './ui/screens/Plate.svelte';
  import PlateWon from './ui/screens/PlateWon.svelte';
  import Stretch from './ui/screens/Stretch.svelte';
  import Welcome from './ui/screens/Welcome.svelte';

  // whether the last season's champion still has to be told
  $effect(followLastSeason);
  $effect(settlePlate);

  const route = $derived(navigator.current);
  const isWelcoming = $derived(welcomeStep() !== null);
  const hasFoot = $derived(!isWelcoming && !isFullScreen(route));
  const hasDock = $derived(hasFoot && slip.picks.length > 0);
</script>

<div class={['shell', hasFoot && 'withFoot', hasDock && 'withDock']}>
  {#if isWelcoming}
    <div class="beneath"></div>
  {:else if route.screen === 'home'}
    <Home />
  {:else if route.screen === 'odds'}
    <Odds />
  {:else if route.screen === 'bets'}
    <MyBets />
  {:else if route.screen === 'standings'}
    <Standings />
  {:else if route.screen === 'profile'}
    <Profile />
  {:else if route.screen === 'game'}
    <GameDetail gameId={route.gameId} />
  {:else if route.screen === 'slip'}
    <BetSlip />
  {:else if route.screen === 'allIn'}
    <AllIn betId={route.betId} />
  {:else if route.screen === 'result'}
    <Results betId={route.betId} />
  {:else if route.screen === 'recap'}
    <Recap seasonId={route.seasonId} number={route.number} />
  {:else if route.screen === 'member'}
    <MemberDetail memberId={route.memberId} />
  {:else if route.screen === 'bracket'}
    <Bracket />
  {:else if route.screen === 'plate'}
    <Plate />
  {:else if route.screen === 'stretch'}
    <!-- a new week is another race -->
    {#key hub.week?.id}<Stretch />{/key}
  {:else if route.screen === 'crowning'}
    {#key route.seasonId}<Crowning seasonId={route.seasonId} />{/key}
  {:else if route.screen === 'plateWon'}
    {#key route.seasonId}<PlateWon seasonId={route.seasonId} />{/key}
  {/if}
  {#if hasFoot}
    <div class="foot">
      {#if hasDock}<SlipDock />{/if}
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

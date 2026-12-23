/* A tapped notification leads to its place (`notifications.asked`): the results reveal, the held bet, everyone's
   bets, the bracket. On a cold start, over an open app, and while signed out (it waits for the sign-in). When what it was about is
   over, My bets or Standings says so in a line (`notifications.note`, TabScreen.svelte). */
import {untrack} from 'svelte';
import {swapScreen} from '../../kit/navigation.svelte.ts';
import {afterPaced} from '../../kit/pace.svelte.ts';
import {closeNotifications, setIconBadge} from '../../kit/push.ts';
import {sheets} from '../../kit/sheets.svelte.ts';
import type {PushPath} from '../../model/push.ts';
import {serverNow} from '../clock.svelte.ts';
import {welcomeStep} from '../firstRun.svelte.ts';
import {hub} from '../hub.svelte.ts';
import {navigator, openTab, type Tab} from '../navigation.ts';
import {askForPlace, notifications} from '../notifications.svelte.ts';
import {standingsView} from '../table.svelte.ts';
import {hasTurnoverToWatch, turnoverBets} from '../turnover.svelte.ts';
import {unseenResults} from '../unseenResults.svelte.ts';
import {followLeavings, takeUpWhereLeftOff} from './leftOff.svelte.ts';

/** how long the server gets to bring what the notification is about; the copy on the phone may be older */
const NEWS_WAIT_MS = 5000;
/** what the server says of my bets settles before the icon's number follows it */
const BADGE_AFTER_MS = 2000;

const areOddsOffered = () =>
  (hub.myBets ?? []).some((bet) => bet.status === 'oddsChanged' && (bet.offer?.expiresAt ?? 0) > serverNow());

interface Arrival {
  /** what the notification was about is still there; `isLate`: as far as will be known */
  isThere: (isLate: boolean) => boolean;
  go: () => void;
  /** goes at once, not only when it is there */
  goesFirst: boolean;
  /** when it is over: where that is said, and how */
  passed: {tab: Tab; text: string; offline: string} | null;
}
export const ARRIVALS: Record<PushPath['screen'], Arrival> = {
  result: {
    // the reveal shows what is in as it opens: this phone's old copy may lack the newest
    isThere: (isLate) => unseenResults().length > 0 && (isLate || hub.isOffline || !hub.isStale),
    // over whatever was open: back leads there again
    go: () => void (navigator.current.screen !== 'result' && navigator.push({screen: 'result'})),
    goesFirst: false,
    passed: {
      tab: 'bets',
      text: 'You’ve already watched these results. Each ticket is under Settled.',
      offline: 'You’re offline. Your results open once you’re back.',
    },
  },
  bets: {
    isThere: () => areOddsOffered() || !!hub.myBets?.some((bet) => bet.status === 'pending'),
    go: () => openTab('bets'),
    goesFirst: true,
    passed: {
      tab: 'bets',
      text: 'Those new odds are no longer on offer. If you didn’t accept them, your chips are back in your bankroll.',
      offline: 'You’re offline, so the new odds can’t load. No answer means no bet, and your chips come back.',
    },
  },
  standings: {
    isThere: () => !!turnoverBets(),
    // everyone's bets turning over, the table under it; just the table once that has been watched
    go() {
      standingsView.tab = 'week';
      if (!hasTurnoverToWatch()) return openTab('standings');
      if (navigator.current.screen !== 'turnover')
        swapScreen('fade', () => navigator.resetTo({screen: 'home'}, {screen: 'standings'}, {screen: 'turnover'}));
    },
    goesFirst: true,
    passed: {
      tab: 'standings',
      text: 'That week is over. This is the new one.',
      offline: 'You’re offline. Everyone’s bets show once you’re back.',
    },
  },
  // the bracket has words of its own for whatever it finds
  bracket: {
    isThere: () => true,
    go() {
      if (navigator.current.screen !== 'bracket')
        swapScreen('fade', () => navigator.resetTo({screen: 'home'}, {screen: 'standings'}, {screen: 'bracket'}));
    },
    goesFirst: true,
    passed: null,
  },
};

const closeSheets = () => [...sheets.open].reverse().forEach((sheet) => sheet.close());
let endVisit = () => {};

/** goes there, waiting for the news where it must, or says it is over */
function visit(place: PushPath['screen']) {
  endVisit();
  const {goesFirst, go, isThere, passed} = ARRIVALS[place];
  notifications.note = null;
  if (goesFirst) {
    closeSheets();
    go();
  }
  // a place has its screen's name
  const {screen: from} = navigator.current;
  const stopWatching = $effect.root(() => {
    $effect(() => {
      // gone elsewhere meanwhile: let them be
      const isLeft = ![from, place].includes(navigator.current.screen);
      if (!isLeft && !isThere(false)) return;
      untrack(() => {
        finish();
        if (isLeft) return;
        if (!goesFirst) closeSheets();
        // also for one that is there already: the news may lead further than its tab
        go();
      });
    });
  });
  const cancelLate = afterPaced(NEWS_WAIT_MS, () => {
    finish();
    if (!passed) return;
    closeSheets();
    if (isThere(true)) return go();
    openTab(passed.tab);
    notifications.note = {tab: passed.tab, text: hub.isOffline ? passed.offline : passed.text};
  });
  endVisit = () => {
    endVisit = () => {};
    cancelLate();
    stopWatching();
  };
  function finish() {
    endVisit();
    askForPlace(null);
  }
}

export function followArrivals() {
  followLeavings();
  $effect.root(() => {
    $effect(() => {
      const place = notifications.asked;
      if (!place || hub.status !== 'ready' || welcomeStep() !== null) return;
      untrack(() => {
        if (notifications.isLoadedForAsked) takeUpWhereLeftOff();
        notifications.isLoadedForAsked = false;
        visit(place);
      });
    });
    // the line stays until its tab is left; it may be there a moment before the tab is
    let isRead = false;
    $effect(() => {
      const isOpen = navigator.current.screen === notifications.note?.tab;
      if (isRead && !isOpen) notifications.note = null;
      isRead = isOpen;
    });
    $effect(followSeen);
    $effect(() => {
      const {screen} = navigator.current;
      if (hub.status !== 'ready') return;
      if (screen === 'standings' || screen === 'turnover') void closeNotifications(['standings']);
      if (screen === 'bracket') void closeNotifications(['bracket']);
    });
  });
}

/** what has been seen here leaves the phone's list, and the icon's number is what is still to watch */
function followSeen() {
  // an old copy does not know what came in
  if (hub.status !== 'ready' || !hub.myBets || hub.isStale || hub.isOffline) return;
  const count = unseenResults().length;
  const over = [...(count ? [] : ['result']), ...(areOddsOffered() ? [] : ['bets'])];
  return afterPaced(BADGE_AFTER_MS, () => {
    void setIconBadge(count);
    if (over.length) void closeNotifications(over);
  });
}

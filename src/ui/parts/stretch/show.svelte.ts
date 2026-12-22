/* What the home stretch has on stage: the week run from level (once), the race as it stands, what one play would do, the
   news of a score, and the winner. It keeps the time; the screen draws. Made inside a component (it owns effects). */
import {untrack} from 'svelte';
import {gameById} from '../../../app/hub.svelte.ts';
import {currentPhase, stretchBets, stretchGames, stretchRunners} from '../../../app/stretch.svelte.ts';
import {
  isFinishWaiting,
  isReplayWaiting,
  markBankrollsWatched,
  markFinishWatched,
  markReplayWatched,
} from '../../../app/table.svelte.ts';
import {haptic} from '../../../kit/haptics.ts';
import {reducedMotion} from '../../../kit/motion.ts';
import {afterPaced} from '../../../kit/pace.svelte.ts';
import {placeChanges, playOf, weekReplay, withPlay, type Play, type Runner} from '../../../model/stretch.ts';
import type {Game, PlayoffMatch} from '../../../model/types.ts';
import {momentBetween} from '../game/arenaView.ts';
import {changeWords, floodColor} from './stretchWords.ts';

const REPLAY = {steps: 9, atTheGateMs: 1500, stepMs: 460, restMs: 900};
/** how long a score's news stays, and an asked play's picture */
const NEWS_MS = 5000;
const WHAT_IF_MS = 6000;
/** the last result is read before the lights go down */
const FINISH_AFTER_MS = 1600;

export interface News {
  title: string;
  line: string;
}
export interface Asked extends Play {
  game: Game;
}

export function createShow(match: () => PlayoffMatch | null) {
  let isReplaying = $state(untrack(() => !match() && !reducedMotion.matches && isReplayWaiting()));
  let step = $state(-1);
  let asked = $state.raw<Asked | null>(null);
  let news = $state.raw<News | null>(null);
  let flood = $state.raw<{id: number; color: string} | null>(null);
  let beat = $state(0);
  let isFinishing = $state(false);
  let isFinishStill = $state(false);

  const phase = $derived(currentPhase());
  const live = $derived(stretchRunners({match: match()}));
  const replay = $derived(isReplaying ? weekReplay(live, stretchBets() ?? [], REPLAY.steps) : []);
  /** the runners at a step of the replay: settled chips only */
  const replayed = $derived.by((): Runner[] => {
    const profits = replay[step]?.profits ?? {};
    const field = live.map((runner): Runner => {
      const profit = profits[runner.memberId] ?? 0;
      return {...runner, settled: profit, now: profit, riding: 0, bets: []};
    });
    field.sort((a, b) => Number(b.place !== null) - Number(a.place !== null) || b.now - a.now);
    return field.map((runner) => {
      if (runner.place === null) return runner;
      const same = field.filter((one) => one.place !== null && one.now === runner.now);
      const ahead = field.filter((one) => one.place !== null && one.now > runner.now).length;
      return {...runner, place: ahead + 1, isTied: same.length > 1};
    });
  });
  const askedGame = $derived(asked && gameById(asked.game.id));
  const changed = $derived(asked && askedGame ? withPlay(askedGame, asked) : null);
  const runners = $derived.by(() => {
    if (isReplaying) return replayed;
    return changed ? stretchRunners({changed, match: match()}) : live;
  });

  function endReplay() {
    if (!isReplaying) return;
    isReplaying = false;
    step = -1;
    markReplayWatched();
  }
  $effect(() => {
    if (!isReplaying || !live.length) return;
    if (!replay.length) return endReplay();
    const isLast = step === replay.length - 1;
    const wait = step < 0 ? REPLAY.atTheGateMs : isLast ? REPLAY.restMs : REPLAY.stepMs;
    return afterPaced(wait, () => (isLast ? endReplay() : (step += 1)));
  });
  // everyone's profit has been shown here: the table need not turn over again
  $effect(() => {
    if (!isReplaying && live.length) untrack(markBankrollsWatched);
  });

  // a score has come in: whose, and what it did
  let lastGames: Game[] = [];
  let lastField: Runner[] = [];
  $effect(() => {
    const games = stretchGames().map(({game}) => $state.snapshot(game) as Game);
    const field = live;
    untrack(() => {
      const [gamesBefore, fieldBefore] = [lastGames, lastField];
      [lastGames, lastField] = [games, field];
      if (isReplaying) return;
      // two games may score in one reading: the bigger play is the news of what both did
      const scored = games.flatMap((game) => {
        const before = gamesBefore.find(({id}) => id === game.id);
        const moment = before && momentBetween(before, game);
        return moment ? [{game, moment}] : [];
      });
      scored.sort((a, b) => b.moment.points - a.moment.points);
      if (scored.length) tell(scored[0].game, scored[0].moment, fieldBefore, field);
    });
  });
  function tell(game: Game, moment: Pick<Play, 'side' | 'points'>, before: Runner[], after: Runner[]) {
    asked = null;
    const changes = placeChanges(before, after);
    const statesOf = (field: Runner[]) => field.flatMap(({bets}) => bets.map(({now}) => now.state)).join();
    const isBig = changes.length > 0 || statesOf(before) !== statesOf(after);
    beat += 1;
    // a basket that changes nothing is only a pulse along the lamps
    if (!isBig && (game.league === 'nba' || game.league === 'ncaab')) return;
    const play = playOf(game, moment.points);
    const team = game[moment.side];
    news = {title: `${team.name} ${play ?? '+' + moment.points}`, line: changeWords(changes, after)};
    if (!isBig) return;
    flood = {id: (flood?.id ?? 0) + 1, color: floodColor(team)};
    haptic();
  }
  $effect(() => (news ? afterPaced(NEWS_MS, () => (news = null)) : undefined));
  $effect(() => (asked ? afterPaced(WHAT_IF_MS, () => (asked = null)) : undefined));

  // the last bet is settled
  const winner = $derived(phase === 'over' && live[0]?.place === 1 ? live[0] : null);
  $effect(() => {
    if (!winner || isReplaying || isFinishing) return;
    if (untrack(() => !isFinishWaiting()) || reducedMotion.matches) {
      isFinishStill = isFinishing = true;
      return;
    }
    return afterPaced(FINISH_AFTER_MS, () => {
      news = null;
      isFinishing = true;
      markFinishWatched();
      haptic();
    });
  });

  return {
    get isReplaying() {
      return isReplaying;
    },
    /** when the step on stage was settled; null at the gate */
    get replayedAt() {
      return replay[step]?.at ?? null;
    },
    get runners() {
      return runners;
    },
    get live() {
      return live;
    },
    get asked() {
      return asked;
    },
    /** the asked game on the score it would have */
    get changed() {
      return changed;
    },
    get news() {
      return news;
    },
    get flood() {
      return flood;
    },
    get beat() {
      return beat;
    },
    get phase() {
      return phase;
    },
    get winner() {
      return isFinishing ? winner : null;
    },
    get isFinishStill() {
      return isFinishStill;
    },
    endReplay,
    runAgain() {
      asked = news = null;
      step = -1;
      isReplaying = true;
    },
    ask(game: Game, play: Play) {
      const isSame = asked?.game.id === game.id && asked.side === play.side && asked.points === play.points;
      news = null;
      asked = isSame ? null : {game, ...play};
    },
  };
}
export type Show = ReturnType<typeof createShow>;

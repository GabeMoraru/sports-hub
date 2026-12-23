/* The moves of a group parlay's ticket: paper fed up out of the machine in jerks, a copy torn off for everyone on it, the
   stock turning canary once it is mine. Transforms and clips only; nothing at all under reduced motion. Every one ends by itself, or at once
   when it is finished early. */
import {animate, EASE} from '../../../kit/motion.ts';

/** resolves when the animation has ended, been cut short or never ran */
export const ended = (animation: Animation | undefined): Promise<unknown> =>
  animation ? animation.finished.catch(() => {}) : Promise.resolve();
/** a held beat, which a finished show cuts short too */
export const hold = (element: Element | null | undefined, milliseconds: number) =>
  ended(animate(element, [{opacity: 1}, {opacity: 1}], milliseconds));

const FEED_MS = 760;
/** a line printer's paper: three pulls with a stop between, each a little shorter */
const PULLS = [1, 0.66, 0.66, 0.3, 0.3, 0];
const PULL_AT = [0, 0.2, 0.36, 0.56, 0.72, 1];
/** what is already out rides up from where it stood, `from` px lower, and the new line comes out under it */
export const feedUp = (paper: Element | undefined, from: number) =>
  animate(
    paper,
    PULLS.map((left, index) => ({transform: `translateY(${left * from}px)`, offset: PULL_AT[index], easing: EASE.out})),
    FEED_MS,
  );
/** the machine and the blank lines under it follow to where they now stand */
export const follow = (element: Element | undefined, from: number) =>
  Math.abs(from) < 1
    ? undefined
    : animate(element, [{transform: `translateY(${from}px)`}, {transform: 'none'}], {
        duration: FEED_MS,
        easing: EASE.out,
      });

/** the blank lines run back into the machine */
export const runBack = (blanks: Element | undefined) =>
  animate(blanks, [{transform: 'none'}, {transform: 'translateY(-105%)'}], {
    duration: 260,
    easing: EASE.in,
    fill: 'forwards',
  });
/** torn off the machine: up with a jerk, askew, and flat again */
export const tearOff = (paper: Element | undefined) =>
  animate(
    paper,
    [
      {transform: 'none'},
      {transform: 'translateY(-14px) rotate(-1.4deg)', offset: 0.45, easing: EASE.out},
      {transform: 'translateY(-6px) rotate(0.5deg)', offset: 0.7},
      {transform: 'none'},
    ],
    {duration: 420, easing: EASE.in},
  );
export const jolt = (paper: Element | undefined) =>
  animate(paper, [{scale: '1'}, {scale: '0.975', offset: 0.35}, {scale: '1'}], {duration: 300, delay: 110});

/** how far each copy stands out above the one before: its name shows */
export const COPY_STEP = 34;
/** The copies lie under the ticket, fan out upwards until every name shows, are held there, and go: left, right, left. */
export function dealCopy(copy: Element, index: number, count: number) {
  const side = index % 2 ? 1 : -1;
  const raised = -(count - index) * COPY_STEP;
  const lean = side * (0.7 + (index % 3) * 0.5);
  const fanned = `translate(${side * 5}px, ${raised}px) rotate(${lean}deg)`;
  return animate(
    copy,
    [
      {transform: 'none', easing: EASE.out},
      {transform: fanned, offset: 0.3},
      {transform: fanned, offset: 0.62, easing: EASE.in},
      {transform: `translate(${side * 125}%, ${raised + 60}px) rotate(${side * 17}deg)`},
    ],
    // the top one goes first
    {duration: 1500, delay: index * 90, fill: 'both'},
  );
}
/** mine comes to me */
export const slideToMe = (paper: Element | undefined) =>
  animate(
    paper,
    [
      {transform: 'none', easing: EASE.out},
      {transform: 'translateY(-10px) scale(1.012)', offset: 0.35},
      {transform: 'translateY(9px) scale(1.018)', offset: 0.72, easing: EASE.spring},
      {transform: 'none'},
    ],
    640,
  );

const LINE_MS = 120;
/** plain stock turns canary in one front, from the foot of the ticket up: `fromFoot` lines above it */
export const turnCanary = (stock: Element, fromFoot: number) =>
  animate(stock, [{clipPath: 'inset(100% 0 0)'}, {clipPath: 'inset(0 0 0)'}], {
    duration: LINE_MS,
    delay: 380 + fromFoot * LINE_MS,
    easing: 'linear',
    fill: 'backwards',
  });

/* A clean card's own moment: every lamp behind it swings at once and throws its light up through the holes, and the stamp
   comes down. */
import {animate, EASE} from '../../../kit/motion.ts';

const SWEEP_MS = 1150;
const BETWEEN_HOLES_MS = 70;
const STAMP_AT_MS = 620;

export function shine(card: HTMLElement) {
  card.querySelectorAll<HTMLElement>('.lit .beam').forEach((beam, index) => {
    const lean = index % 2 ? 16 : -16;
    animate(
      beam,
      [
        {opacity: 0, transform: `rotate(${-lean}deg) scaleY(0.2)`},
        {opacity: 0.85, transform: `rotate(${-lean / 2}deg) scaleY(1)`, offset: 0.3},
        {opacity: 0.7, transform: `rotate(${lean}deg) scaleY(1)`, offset: 0.75},
        {opacity: 0, transform: `rotate(${lean}deg) scaleY(0.7)`},
      ],
      {duration: SWEEP_MS, delay: index * BETWEEN_HOLES_MS, easing: 'ease-in-out'},
    );
  });
  // the stamp's blow
  animate(card, [{transform: 'none'}, {transform: 'scale(0.985)', offset: 0.3}, {transform: 'none'}], {
    duration: 240,
    delay: STAMP_AT_MS + 120,
    easing: EASE.out,
  });
}

/** Attachment: the stamp lands, when the card has just been read */
export const press = (isLanding: boolean) => (stamp: HTMLElement) => {
  if (!isLanding) return;
  animate(
    stamp,
    [
      {opacity: 0, transform: 'scale(2.4) rotate(-10deg)'},
      {opacity: 1, transform: 'scale(0.94)', offset: 0.7},
      {opacity: 1, transform: 'none'},
    ],
    {duration: 230, delay: STAMP_AT_MS, easing: EASE.in, fill: 'backwards'},
  );
};

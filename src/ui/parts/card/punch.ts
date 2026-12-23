/* The punch: a side of today's card taken. The die comes down, the paper gives, light flashes through the new hole and the
   chad drops out of the card. A changed mind: the chad flies over and plugs the hole that was there. Transforms and
   opacity only, and nothing waits for it: a tap during one simply starts the next. */
import {haptic} from '../../../kit/haptics.ts';
import {animate, EASE, REDUCED_FADE_MS, reducedMotion} from '../../../kit/motion.ts';

/** when the die is through the paper */
const THROUGH_MS = 50;
const CHAD_FALLS_MS = 470;
const CHAD_FLIES_MS = 300;

const part = (spot: HTMLElement, name: string) => spot.querySelector<HTMLElement>('.' + name)!;
const centerOf = (element: HTMLElement) => {
  const {left, top, width, height} = element.getBoundingClientRect();
  return {x: left + width / 2, y: top + height / 2};
};

/** the card bends around the hole */
function flex(card: HTMLElement, spot: HTMLElement) {
  const {left, top, width, height} = card.getBoundingClientRect();
  const {x, y} = centerOf(spot);
  const [across, down] = [(x - left) / width - 0.5, (y - top) / height - 0.5];
  const bent = `perspective(900px) rotateX(${-down * 5}deg) rotateY(${across * 5}deg) scale(0.988)`;
  animate(card, [{transform: 'none'}, {transform: bent, offset: 0.24}, {transform: 'none'}], {
    duration: 300,
    easing: EASE.out,
  });
}

/** `plugged`: the spot whose hole the chad closes. Call it from the tap, once the page shows the new pick. */
export function punch(card: HTMLElement, row: HTMLElement, spot: HTMLElement, plugged: HTMLElement | null) {
  haptic();
  if (reducedMotion.matches) {
    for (const element of [part(spot, 'hole'), plugged && part(plugged, 'plug')])
      element?.animate([{opacity: 0}, {opacity: 1}], {duration: REDUCED_FADE_MS, easing: 'linear'});
    return;
  }
  flex(card, spot);
  // over the rows below while the chad is in the air
  animate(row, [{zIndex: 2}, {zIndex: 2}], CHAD_FALLS_MS);
  animate(
    part(spot, 'die'),
    [
      {opacity: 0, transform: 'scale(1.7)'},
      {opacity: 0.6, transform: 'scale(1)', offset: 0.45},
      {opacity: 0, transform: 'scale(1.1)'},
    ],
    {duration: THROUGH_MS * 3, easing: 'linear'},
  );
  animate(
    part(spot, 'hole'),
    [
      {opacity: 0, transform: 'scale(0.55)'},
      {opacity: 1, transform: 'scale(1.1)', offset: 0.5},
      {opacity: 1, transform: 'none'},
    ],
    {duration: 150, delay: THROUGH_MS, fill: 'backwards'},
  );
  animate(
    part(spot, 'flash'),
    [
      {opacity: 0, transform: 'scale(0.6)'},
      {opacity: 0.95, transform: 'scale(1.25)', offset: 0.25},
      {opacity: 0, transform: 'scale(2.5)'},
    ],
    {duration: 290, delay: THROUGH_MS, easing: EASE.out},
  );
  if (plugged) fly(spot, plugged);
  else drop(part(spot, 'chad'));
}

/** up a little, then down past the card, tumbling: gravity does the easing */
function drop(chad: HTMLElement) {
  const steps = 12;
  const lean = Math.random() * 40 - 20;
  const frames = Array.from({length: steps + 1}, (_, index): Keyframe => {
    const time = index / steps;
    const down = -52 * time + 300 * time * time;
    return {
      opacity: time < 0.8 ? 1 : (1 - time) / 0.2,
      transform: `translate(${lean * time}px, ${down}px) rotate(${lean * 9 * time}deg) rotateX(${time * 620}deg)`,
    };
  });
  animate(chad, frames, {duration: CHAD_FALLS_MS, delay: THROUGH_MS, easing: 'linear'});
}

/** from the new hole into the old one, in an arc toward whoever is watching */
function fly(from: HTMLElement, plugged: HTMLElement) {
  const [start, end] = [centerOf(from), centerOf(plugged)];
  const [x, y] = [end.x - start.x, end.y - start.y];
  animate(
    part(from, 'chad'),
    [
      {opacity: 1, transform: 'none'},
      {opacity: 1, transform: `translate(${x / 2}px, ${y / 2 - 16}px) rotate(110deg) scale(1.45)`, offset: 0.5},
      {opacity: 1, transform: `translate(${x}px, ${y}px) rotate(200deg)`},
    ],
    {duration: CHAD_FLIES_MS, delay: THROUGH_MS, easing: 'linear'},
  );
  // open until the chad is in it
  const closesAt = CHAD_FLIES_MS + THROUGH_MS;
  animate(part(plugged, 'hole'), [{opacity: 1}, {opacity: 1}], closesAt);
  animate(part(plugged, 'plug'), [{opacity: 0}, {opacity: 0}], closesAt);
}

/** the server said no: the hole closes again */
export function heal(spot: HTMLElement) {
  if (reducedMotion.matches) return;
  animate(
    part(spot, 'hole'),
    [
      {opacity: 1, transform: 'none'},
      {opacity: 0, transform: 'scale(0.3)'},
    ],
    {duration: 180, easing: EASE.in},
  );
}

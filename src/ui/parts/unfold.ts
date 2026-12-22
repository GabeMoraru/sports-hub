/* Attachment for a ticket's paper: when what is printed on it makes it taller or shorter, the paper runs out or back to
   its new length and carries the money half, the perforation and the notches with it, as one piece. Only transforms and
   the mask move, so the counter under it is laid out once. */
import {animate, DURATION, EASE} from '../../kit/motion.ts';

export const unfoldOnResize = (paper: HTMLElement) => {
  let lastHeight = paper.offsetHeight;
  const observer = new ResizeObserver(() => {
    const height = paper.offsetHeight,
      grownBy = height - lastHeight;
    const from = lastHeight;
    lastHeight = height;
    if (Math.abs(grownBy) < 1 || !from || !height) return;
    const timing = {duration: DURATION.base, easing: EASE.out};
    const [stock, money] = [paper.querySelector('.paper'), paper.querySelector<HTMLElement>('.money')];
    animate(paper, [{maskPosition: `0 ${-grownBy}px`}, {maskPosition: '0 0'}], timing);
    if (stock)
      animate(
        stock,
        [
          {transform: `scaleY(${from / height})`, transformOrigin: '0 0'},
          {transform: 'none', transformOrigin: '0 0'},
        ],
        timing,
      );
    if (money) animate(money, [{transform: `translateY(${-grownBy}px)`}, {transform: 'none'}], timing);
  });
  observer.observe(paper);
  return () => observer.disconnect();
};

/** where a lost ticket's paper gives way: a ragged line from top to bottom, the same for every ticket */
export const TEAR = (() => {
  const points: string[] = [];
  let across = 58;
  for (let down = 0; down <= 100; down += 2) {
    across += Math.sin(down * 12.9898) * 1.1 - 0.12;
    points.push(`${across.toFixed(2)}% ${down}%`);
  }
  return points.join(', ');
})();

/* Chips as they would be paid out: 100s, 25s and 5s, as few as possible. What the chips can't show is `loose` (under 5):
   the number is always written beside them, so nothing is hidden. */
export const CHIP_VALUES = [100, 25, 5] as const;
export type ChipValue = (typeof CHIP_VALUES)[number];
export interface ChipStack {
  value: ChipValue;
  count: number;
}

export function chipStacksFor(chips: number): {stacks: ChipStack[]; loose: number} {
  let left = Math.max(0, Math.floor(chips));
  const stacks: ChipStack[] = [];
  for (const value of CHIP_VALUES) {
    const count = Math.floor(left / value);
    if (count) stacks.push({value, count});
    left -= count * value;
  }
  return {stacks, loose: left};
}

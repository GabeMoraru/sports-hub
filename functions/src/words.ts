/** chips won or lost, as the feed says them: "+840 chips", "-1,000 chips" */
export const formatChips = (chips: number): string =>
  `${chips > 0 ? '+' : ''}${chips.toLocaleString('en-US')} chips`;

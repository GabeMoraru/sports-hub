/* A seeded generator (mulberry32): the sample club is the same on every launch, so screenshots repeat. */
export interface Random {
  (): number;
  /** a whole number from `low` to `high`, both included */
  whole(low: number, high: number): number;
  pick<Value>(values: readonly Value[]): Value;
  chance(probability: number): boolean;
}

export function seededRandom(seed: number): Random {
  let state = seed >>> 0;
  const random = (() => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  }) as Random;
  random.whole = (low, high) => low + Math.floor(random() * (high - low + 1));
  random.pick = (values) => values[Math.floor(random() * values.length)]!;
  random.chance = (probability) => random() < probability;
  return random;
}

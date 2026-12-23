/* What a market's id says: `<gameId>:<kind>…`, and `:live` at the end of a live one. */
export const gameIdOf = (marketId: string) => marketId.split(':')[0];
export const isLiveMarket = (marketId: string) => marketId.endsWith(':live');
/** the same line before the game started: a pregame market goes on as its live one */
export const pregameIdOf = (marketId: string) => marketId.replace(/:live$/, '');

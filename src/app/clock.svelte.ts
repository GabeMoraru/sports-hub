/* The time, as the server has it. A phone's own clock can be hours or days wrong, and everything that opens, closes or
   runs out is dated by the server: compare those with `serverNow()`, never with Date.now(). Until the server has been heard
   the phone's clock stands in. */
const clock = $state({offset: 0});

export const serverNow = () => Date.now() + clock.offset;
/** the server's clock less this phone's, in ms (hubWiring.ts hears it) */
export const setClockOffset = (offset: number) => void (clock.offset = offset);

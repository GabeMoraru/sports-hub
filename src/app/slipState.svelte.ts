/* What is on the bet slip, apart from its rules (betSlip.svelte.ts, whose code comes a moment after the first screen): the
   app's shell only asks whether the slip is docked. Change it through betSlip.svelte.ts. */
import type {Slip} from './slipTypes.ts';

export const emptySlip = (): Slip => ({
  picks: [],
  mode: 'singles',
  stake: null,
  boostOn: null,
  isAllIn: false,
  isShared: false,
  pickReason: null,
  tailedBetId: null,
  fadedBetId: null,
  groupParlayId: null,
  tickets: [],
});

export const slip: Slip = $state(emptySlip());

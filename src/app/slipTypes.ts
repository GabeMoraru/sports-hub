/* The bet slip's shapes (betSlip.svelte.ts). */
import type {BetLeg, PickReason, SelectionSide} from '../model/types.ts';
import type {CallCode} from './hubSource.ts';

export interface SlipPick {
  /** `<marketId>:<side>`, the selection's id */
  key: string;
  marketId: string;
  side: SelectionSide;
  /** the numbers the bettor has seen and agreed to */
  seenLine: number | null;
  seenPrice: number;
  /** singles only: this pick's own stake, when it differs from the slip's */
  stake: number | null;
  /** fresh numbers the server sent with a refusal, used until the market's own copy catches up */
  offered: {line: number | null; price: number; otherPrice?: number; seenAt: number} | null;
  /** once placed, the bet's own leg: its numbers are fixed, whatever the market does next */
  placed: BetLeg | null;
}

/** where one bet of the slip is (a parlay is one bet; singles are one each) */
export type TicketPhase = 'placing' | 'pending' | 'accepted' | 'oddsChanged' | 'rejected';
export interface Ticket {
  /** the pick's key, or 'parlay' */
  key: string;
  phase: TicketPhase;
  betId: string | null;
  code: CallCode | null;
  /** the price a same game parlay was taken at */
  sameGamePrice?: number;
  /** of the bet as the server answered it: an older copy still on its way here says nothing new */
  placedAt?: number;
}

export interface Slip {
  picks: SlipPick[];
  mode: 'singles' | 'parlay';
  /** the stake of the single or the parlay, and of each single without its own */
  stake: number | null;
  /** the pick (or 'parlay') the boost is on */
  boostOn: string | null;
  isAllIn: boolean;
  isShared: boolean;
  /** why I like it, only while it is shared */
  pickReason: PickReason | null;
  tailedBetId: string | null;
  fadedBetId: string | null;
  /** these picks, as a parlay, are this locked group parlay: placing it shares it, whatever `isShared` says */
  groupParlayId: string | null;
  /** what was sent and how it went; empty while editing */
  tickets: Ticket[];
}

export type SlipPhase = 'editing' | TicketPhase;

export interface PickView {
  key: string;
  marketId: string;
  side: SelectionSide;
  /** "Chiefs -3.5" and "BUF @ KC" */
  label: string;
  gameLabel: string;
  /** what it needs, in a sentence; null once its line is gone */
  words: string | null;
  isLive: boolean;
  /** what it takes right now */
  line: number | null;
  price: number;
  /** set when the numbers moved since the bettor last agreed; `needsAccept` when worse or the line moved */
  change: {line: number | null; price: number; better: boolean; needsAccept: boolean} | null;
  /** plain words when this pick can't be bet (suspended, closed, against a bet I hold), else null */
  problem: string | null;
  stake: number | null;
  payout: number;
  toWin: number;
  /** a boost can go on it: the price is short enough and one is left for this game */
  canBoost: boolean;
  /** it is the week's boosted game, whose own boost is still there: it goes first */
  hasGameBoost: boolean;
  isBoosted: boolean;
}

export interface SlipView {
  picks: PickView[];
  phase: SlipPhase;
  mode: 'singles' | 'parlay';
  /** may they share a ticket? Two picks from one game, only when they can be priced together */
  canParlay: boolean;
  /** why these picks can only be singles; null when they need not be, or there is one */
  apartBecause: string | null;
  /** two picks from one game on one ticket, at one price */
  isSameGame: boolean;
  /** the slip is a group parlay: everyone will see the pick */
  isGroupParlay: boolean;
  /** the parlay's price, null in singles or with one pick */
  parlayPrice: number | null;
  /** the whole slip */
  totalStake: number;
  toWin: number;
  payout: number;
  canBoost: boolean;
  /** of the three that go on any game */
  boostsLeft: number;
  canAllIn: boolean;
  /** what the ticket needs to win, in words; null when it can't be said */
  words: string | null;
  /** chips the slip's games still take, for a single or a parlay: the tightest game decides */
  room: {chips: number; isLive: boolean} | null;
  /** what the slip adds to the chips my week needs, when that is under half its stake and the week still needs some */
  countingChips: number | null;
  /** one sentence to show by the button, null when there is nothing to say */
  message: string | null;
  /** the Place button works */
  canPlace: boolean;
  needsAccept: boolean;
}

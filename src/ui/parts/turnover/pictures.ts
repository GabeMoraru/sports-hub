/* The turnover's beats as plain values for its scene: which slips lie where, and what is printed on them. */
import {hub} from '../../../app/hub.svelte.ts';
import type {Backer, PickBacked, Turnover, TurnoverBeat} from '../../../model/turnover.ts';
import {count, signed} from '../figures.ts';
import {nameOf} from '../names.ts';
import {chipsOf} from './turnoverWords.ts';

export interface TableSlip {
  id: string;
  isMine: boolean;
  /** "175" */
  stake: string;
  /** whose stack it is, while the slips are large enough to say so */
  owner?: string;
}
export interface NamedSlip extends TableSlip {
  name: string;
  pick: string;
}
export interface PlaceStrip {
  id: string;
  isMine: boolean;
  place: string;
  name: string;
  profit: string;
}
export type Picture =
  | {kind: 'turn'}
  | {kind: 'shared'; pile: NamedSlip[]}
  | {kind: 'split'; sides: {pile: NamedSlip[]; chips: number}[]}
  /** the biggest last: it lands on top */
  | {kind: 'allIns'; slips: (NamedSlip & {chips: number})[]}
  | {kind: 'places'; strips: PlaceStrip[]};
export interface TableOfSlips {
  /** one a member: their slips, the ones a later picture needs first */
  stacks: TableSlip[][];
  pictures: Picture[];
}

const MOST_NAMED_STACKS = 12;
const isMe = (memberId: string) => memberId === hub.memberId;
const written = (chips: number) => chips.toLocaleString('en-US');

export function tableOf({stacks, beats}: Turnover, mostBigSlips: number): TableOfSlips {
  const pickOf = new Map(stacks.flatMap(({slips}) => slips.map(({betId, pick}) => [betId, pick] as const)));
  const pileOf = ({backers}: PickBacked): NamedSlip[] =>
    // mine on top, where all of it shows; the others as they are, the smallest stake first
    [...backers]
      .reverse()
      .sort((a, b) => Number(isMe(a.memberId)) - Number(isMe(b.memberId)))
      .map(named);
  const named = ({betId, memberId, chips}: Backer): NamedSlip => ({
    id: betId,
    isMine: isMe(memberId),
    stake: written(chips),
    name: nameOf(memberId),
    pick: pickOf.get(betId) ?? '',
  });
  const pictureOf = (beat: TurnoverBeat): Picture => {
    switch (beat.kind) {
      case 'turn':
        return {kind: 'turn'};
      case 'shared':
        return {kind: 'shared', pile: pileOf(beat)};
      case 'split':
        return {kind: 'split', sides: beat.sides.map((side) => ({pile: pileOf(side), chips: chipsOf(side)}))};
      case 'allIns':
        return {
          kind: 'allIns',
          slips: beat.allIns
            .slice(0, mostBigSlips)
            .reverse()
            .map((slip) => ({...named(slip), chips: slip.chips})),
        };
      case 'places':
        return {
          kind: 'places',
          strips: beat.places.map(({memberId, place, isTied, profit}) => ({
            id: 'place ' + memberId,
            isMine: isMe(memberId),
            place: (isTied ? 'T' : '') + place,
            name: nameOf(memberId),
            profit: signed(profit),
          })),
        };
    }
  };
  const pictures = beats.map(pictureOf);
  const isShownLater = new Set(
    pictures.flatMap((picture) =>
      picture.kind === 'shared'
        ? picture.pile.map(({id}) => id)
        : picture.kind === 'split'
          ? picture.sides.flatMap(({pile}) => pile.map(({id}) => id))
          : picture.kind === 'allIns'
            ? picture.slips.map(({id}) => id)
            : [],
    ),
  );
  return {
    pictures,
    stacks: stacks.map(({memberId, slips}) =>
      [...slips]
        .sort((a, b) => Number(isShownLater.has(b.betId)) - Number(isShownLater.has(a.betId)))
        .map(({betId, chips}) => ({
          id: betId,
          isMine: isMe(memberId),
          stake: written(chips),
          owner: stacks.length <= MOST_NAMED_STACKS ? nameOf(memberId) : undefined,
        })),
    ),
  };
}

/** over each side of the split: whose it is, and what is on it */
export const sideWords = (side: PickBacked) => ({
  what: side.what.replace(/^the /, ''),
  chips: count(chipsOf(side), 'chip'),
});

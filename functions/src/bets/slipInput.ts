/* What the phone sends of a pick, checked before it names a document or a market. */
import type {SelectionSide} from '../../../src/model/types.ts';
import {badRequest} from '../refusal.ts';
import {isGameId, isRecord} from '../server.ts';

const SIDES: readonly SelectionSide[] = ['home', 'away', 'over', 'under', 'yes'];

export function readSelection(value: unknown): {marketId: string; side: SelectionSide} {
  if (!isRecord(value)) throw badRequest('A leg is an object');
  const {marketId, side} = value;
  if (typeof marketId !== 'string' || marketId.length > 120 || !isGameId(marketId.split(':')[0]))
    throw badRequest('marketId is not a market');
  if (!SIDES.includes(side as SelectionSide)) throw badRequest('side is not a side');
  return {marketId, side: side as SelectionSide};
}
export const isPropLeg = ({marketId}: {marketId: string}) => marketId.split(':')[1] === 'playerProp';

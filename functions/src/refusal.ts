/* How a callable says no: `details.code` is one of the interface's codes (docs/architecture.md). */
import {HttpsError} from 'firebase-functions/https';
import type {RefusalCode} from '../../src/model/betting.ts';
import type {GroupRefusalCode} from '../../src/model/groupParlay.ts';

export type CallCode =
  | RefusalCode
  | GroupRefusalCode
  | 'alreadySignedUp'
  | 'usernameTaken'
  | 'usernameNotAllowed'
  | 'usernameChangedRecently'
  | 'signUpsFull'
  | 'pickLocked'
  | 'tooManyRequests';

export class Refusal extends HttpsError {
  readonly callCode: CallCode;
  constructor(callCode: CallCode, details: Record<string, unknown> = {}) {
    super(callCode === 'tooManyRequests' ? 'resource-exhausted' : 'failed-precondition', callCode, {
      ...details,
      code: callCode,
    });
    this.callCode = callCode;
  }
}

export const badRequest = (message: string) => new HttpsError('invalid-argument', message);

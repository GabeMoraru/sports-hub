/* Inviting someone: the phone's share sheet with a message ready to send, or the clipboard where there is none. The link
   is always the app's own address, wherever this copy of it runs. */
import appConfig from '../../app.config.ts';
import {WEEKLY_BANKROLL} from '../model/limits.ts';
import {copyText} from './browser.ts';

export const INVITE_LINK = appConfig.siteUrl;
const MESSAGE = `Come bet against me on ${appConfig.name}. Real odds, no money: everyone gets ${WEEKLY_BANKROLL.toLocaleString('en-US')} chips a week.`;

/** left: the share sheet took it from there, or was closed; nothing to say either way */
export type InviteOutcome = 'left' | 'copied' | 'refused';
export async function inviteAFriend(): Promise<InviteOutcome> {
  if ('share' in navigator)
    try {
      await navigator.share({text: MESSAGE, url: INVITE_LINK});
      return 'left';
    } catch (error) {
      // closed, or already open from a first tap
      if (error instanceof DOMException && /AbortError|InvalidStateError/.test(error.name)) return 'left';
    }
  return (await copyText(`${MESSAGE} ${INVITE_LINK}`)) ? 'copied' : 'refused';
}

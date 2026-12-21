/* Which way in this browser allows, for the welcome screen. */
import {canAddToHomeScreen} from '../kit/platform.ts';

/** a page opened inside another app (a chat or social app's own browser): Google refuses to sign anyone in there, and
    nothing can be added to the Home Screen from it */
const isInsideAnotherApp = () =>
  /FBAN|FBAV|FB_IAB|Instagram|Snapchat|musical_ly|TikTok|Line\/|MicroMessenger|GSA\//.test(window.navigator.userAgent);

/** installFirst: iPhone Safari, whose sign-in the Home Screen app would not share */
export type WayIn = 'openInSafari' | 'installFirst' | 'signInHere';
export function wayIn(): WayIn {
  if (isInsideAnotherApp()) return 'openInSafari';
  return canAddToHomeScreen() ? 'installFirst' : 'signInHere';
}

/* Which way in this browser allows, for the welcome screen. */
import {canAddToHomeScreen, isInAppBrowser, isOtherIosBrowser, urlForRealBrowser} from '../kit/platform.ts';

/** leaveThisApp: Google signs nobody in here. switchToSafari: another browser on an iPhone, where the guide's taps don't
    match. installFirst: iPhone Safari, whose sign-in the Home Screen app would not share. */
export type WayIn = 'leaveThisApp' | 'switchToSafari' | 'installFirst' | 'signInHere';
export function wayIn(): WayIn {
  if (isInAppBrowser()) return 'leaveThisApp';
  if (!canAddToHomeScreen()) return 'signInHere';
  return isOtherIosBrowser() ? 'switchToSafari' : 'installFirst';
}

/** this page without what a chat app adds to a link it opens */
const thisPage = () => location.origin + location.pathname;
export const thisPageInRealBrowser = () => urlForRealBrowser(thisPage());
export const copyThisPage = () => copyText(thisPage());

/** false when the browser refuses */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

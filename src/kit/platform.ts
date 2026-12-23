/* What the app runs in. */

/** opened from its Home Screen icon (iOS standalone): no browser chrome, popups refused */
export const isHomeScreenApp = (): boolean =>
  !!(navigator as Navigator & {standalone?: boolean}).standalone || matchMedia('(display-mode: standalone)').matches;

/** an iPhone or iPad (iPadOS reports itself as a Mac with touch) */
export const isAppleTouchDevice = (): boolean =>
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

export const isAndroid = (): boolean => navigator.userAgent.includes('Android');

/** a page opened inside another app (a chat, mail or social app's own browser): Google refuses to sign anyone in there,
    and nothing can be added to the Home Screen from it. On iOS such a view never says Safari/ (neither does a Home
    Screen app, which is no such thing) and on Android it says wv; the names are those that say otherwise. Not
    detectable: Safari's own view inside an app, which looks like Safari and signs in like it. */
export const isInAppBrowser = (): boolean => {
  if (isHomeScreenApp()) return false;
  const {userAgent} = navigator;
  return (
    /FBAN|FBAV|FB_IAB|Instagram|Snapchat|musical_ly|TikTok|BytedanceWebview|Line\/|MicroMessenger|LinkedInApp|Pinterest\/|GSA\/|; wv\)/.test(
      userAgent,
    ) ||
    (isAppleTouchDevice() && !userAgent.includes('Safari/'))
  );
};

/** Chrome, Firefox, Edge, Opera or DuckDuckGo on an iPhone: a real browser, whose menus are not Safari's */
export const isOtherIosBrowser = (): boolean =>
  isAppleTouchDevice() && /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|Ddg\//.test(navigator.userAgent);

/** After something could not be fetched: runs `tryAgain` once, when the connection returns or the person comes back to the
    app (navigator.onLine says yes on a dead connection, so `online` alone may never come). The result runs it now. */
export function whenBack(tryAgain: () => void): () => void {
  const again = () => {
    removeEventListener('online', onReturn);
    document.removeEventListener('visibilitychange', onReturn);
    tryAgain();
  };
  const onReturn = () => {
    if (!document.hidden) again();
  };
  addEventListener('online', onReturn);
  document.addEventListener('visibilitychange', onReturn);
  return again;
}

/** an address that leaves this app's browser for the phone's own: Safari on an iPhone (iOS 17 and up), the default browser
    on Android. The app around the page may refuse to follow it, so always offer the link to copy too. */
export function urlForRealBrowser(url: string): string {
  if (!isAndroid()) return 'x-safari-' + url;
  const {protocol, host, pathname} = new URL(url);
  return `intent://${host}${pathname}#Intent;scheme=${protocol.slice(0, -1)};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
}

/** in a browser on an iPhone or iPad, not opened from the Home Screen: it can be added there (kit/ui/HomeScreenGuide) */
export const canAddToHomeScreen = (): boolean => isAppleTouchDevice() && !isHomeScreenApp() && !isInAppBrowser();

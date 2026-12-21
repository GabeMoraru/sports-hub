/* What the app runs in. */

/** opened from its Home Screen icon (iOS standalone): no browser chrome, popups refused */
export const isHomeScreenApp = (): boolean =>
  !!(navigator as Navigator & {standalone?: boolean}).standalone || matchMedia('(display-mode: standalone)').matches;

/** an iPhone or iPad (iPadOS reports itself as a Mac with touch) */
export const isAppleTouchDevice = (): boolean =>
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

/** in Safari on an iPhone or iPad, not opened from the Home Screen: it can be added there (kit/ui/HomeScreenGuide) */
export const canAddToHomeScreen = (): boolean => isAppleTouchDevice() && !isHomeScreenApp();

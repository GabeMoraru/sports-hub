/* The on-screen keyboard. iOS lays it over the page without resizing the layout viewport, so a bottom sheet
   (position: fixed; bottom: 0) would sit under it. This keeps --keyboard-inset (px) on <html> at the keyboard's height,
   0 when it is down; bottom-anchored parts add it to their bottom (kit/ui/Sheet.svelte).
   Installed once by main.ts. */
export function trackKeyboardInset() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const root = document.documentElement;
  const update = () => {
    const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    // under 80 px is the toolbar of Safari coming and going, not a keyboard
    root.style.setProperty('--keyboard-inset', `${covered > 80 ? Math.round(covered) : 0}px`);
  };
  viewport.addEventListener('resize', update);
  viewport.addEventListener('scroll', update);
  update();
}

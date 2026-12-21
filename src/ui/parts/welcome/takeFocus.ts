/** Attachment: a new step's heading takes the focus, so a screen reader starts there and not on the button that is gone.
    Not on the first step after launch: nothing had the focus yet. */
export const takeFocus = (heading: HTMLElement) => {
  const hadFocus = document.activeElement !== document.body || heading.closest('[data-moved]');
  if (hadFocus) heading.focus({preventScroll: true});
};

/* A light tap of the Taptic Engine for moments that matter (a toggle, a snap, a delete), where the platform allows it.
   iOS Safari has no Vibration API, but since iOS 18 toggling a native <input type=checkbox switch> plays the system's
   selection haptic, also from script and in a Home Screen app; elsewhere navigator.vibrate, else nothing. Best effort:
   never the only feedback (every tap also animates). Call it from inside a user gesture (a click or pointer handler). */
let hiddenSwitchLabel: HTMLLabelElement | null = null;

function switchLabel(): HTMLLabelElement {
  if (hiddenSwitchLabel?.isConnected) return hiddenSwitchLabel;
  const label = document.createElement('label'),
    input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  label.append(input);
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;left:-9px';
  document.body.append(label);
  return (hiddenSwitchLabel = label);
}

export function haptic() {
  if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
    navigator.vibrate(8);
    return;
  }
  // clicking the label toggles its switch without moving focus
  switchLabel().click();
}

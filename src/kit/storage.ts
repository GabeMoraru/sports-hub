/* Device saves: JSON in localStorage under `<slug>.<name>.v<version>` keys, so apps sharing an origin (GitHub Pages
   serves every project of an account from one) never read each other's data. A save that fails (private mode, full
   storage) is reported once and the app keeps working from memory. Shapes that change get a new version and a
   migration (persisted.svelte.ts's `normalize`, CLAUDE-KIT.md "Saves"). The first save asks the browser to keep this
   site's storage when space runs low (navigator.storage.persist; a Home Screen app is already exempt from Safari's
   7-day limit, but not from eviction under storage pressure). */
import appConfig from '../../app.config.ts';

/** the localStorage key for `name` at `version` */
export const storageKey = (name: string, version: number) => `${appConfig.slug}.${name}.v${version}`;

export function loadSaved<Value>(key: string): Value | null {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as Value);
  } catch (error) {
    console.error('Could not read saved ' + key + '; starting fresh', error);
    return null;
  }
}

let warnedThatSavingFails = false;
let askedToPersist = false;
export function save(key: string, value: unknown) {
  if (!askedToPersist) {
    askedToPersist = true;
    // best effort: the browser decides, and a refusal changes nothing
    navigator.storage
      ?.persist?.()
      .catch((error: unknown) => console.warn('Could not ask to keep this app’s storage', error));
  }
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    if (!warnedThatSavingFails) console.error('Saving failed; this session keeps its changes in memory only', error);
    warnedThatSavingFails = true;
  }
}

/** every key this app saved on this device (sign-out and ?fresh clear them) */
export function forgetEverythingSaved() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(appConfig.slug + '.')) localStorage.removeItem(key);
  } catch {}
}

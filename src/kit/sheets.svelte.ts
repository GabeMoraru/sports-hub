/* Bottom sheets, as a stack (a sheet can open another over itself). kit/ui/SheetHost.svelte renders them; each rises
   over a dimmed screen and drops away when closed (its close button, a tap on the dim, Escape, or a flick down).
   Open a sheet only through an opener the app names (src/ui/sheets/index.ts), so every sheet has one door. */
import type {Component} from 'svelte';

/** what a sheet's component gets besides its own props: `close()` animates it away, then drops it */
export interface SheetProps {
  close: () => void;
}
/** a sheet's component takes its props and `close` (a sheet that never closes itself may leave `close` out) */
type SheetComponent<Props extends Record<string, unknown>> = Component<Props & SheetProps> | Component<Props>;
/** a heavy sheet loads on first open (its code is a separate chunk; the service worker caches it once idle) */
type SheetLoader<Props extends Record<string, unknown>> = () => Promise<{default: SheetComponent<Props>}>;

export interface OpenSheet {
  id: number;
  title: string;
  /** null until a loader's code has arrived (SheetHost fills it in) */
  component: SheetComponent<Record<string, unknown>> | null;
  load: SheetLoader<Record<string, unknown>> | null;
  props: Record<string, unknown>;
  /** set by SheetHost when a loader's code could not arrive: the sheet says so instead of its content */
  loadFailure?: string;
  /** set by SheetHost: plays the sheet's exit, then removes it */
  close: () => void;
  onClosed?: () => void;
}

export const sheets = $state({open: [] as OpenSheet[]});
let nextSheetId = 1;

/** Opens a sheet titled `title` showing `component` (or a loader of it) with `props`; resolves when it has closed. */
export function openSheet<Props extends Record<string, unknown>>(
  title: string,
  component: SheetComponent<Props> | SheetLoader<Props>,
  props: Props,
): Promise<void> {
  // a component is a function of (anchor, props); a loader takes nothing
  const isLoader = component.length === 0;
  return new Promise((resolve) => {
    const id = nextSheetId++;
    sheets.open.push({
      id,
      title,
      component: isLoader ? null : (component as SheetComponent<Record<string, unknown>>),
      load: isLoader ? (component as SheetLoader<Record<string, unknown>>) : null,
      props,
      close: () => removeSheet(id),
      onClosed: resolve,
    });
  });
}

/** removes a sheet at once (SheetHost calls this after its exit animation) */
export function removeSheet(id: number) {
  const index = sheets.open.findIndex((sheet) => sheet.id === id);
  if (index < 0) return;
  const [removed] = sheets.open.splice(index, 1);
  removed.onClosed?.();
}

/** closes the top sheet with its exit animation */
export const closeTopSheet = () => sheets.open.at(-1)?.close();
/** true while any sheet is open (a reload onto a new deploy waits for none) */
export const anySheetOpen = () => sheets.open.length > 0;

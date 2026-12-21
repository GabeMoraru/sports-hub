/* Drags and flings: one pointer followed with its velocity, as an attachment ({@attach draggable({...})}). Locks to an
   axis once the finger has clearly chosen one (a vertical drag on a horizontal control lets the page scroll instead),
   and reports the release velocity so the motion that follows can carry it (kit/spring.ts). The sheet's grabber and
   the screens' edge swipe use it; so can swipeable rows, card stacks, sliders and anything thrown. */

export interface DragUpdate {
  /** movement since the press, in px */
  deltaX: number;
  deltaY: number;
  /** px per millisecond over the last moments of the drag (positive: right, down) */
  velocityX: number;
  velocityY: number;
  event: PointerEvent;
}
export interface DragOptions {
  /** follow only this axis; a drag that starts along the other is let go (the page scrolls) */
  axis?: 'x' | 'y';
  /** whether a press may start a drag (e.g. only near the screen's edge) */
  startsAt?: (event: PointerEvent) => boolean;
  onStart?: (event: PointerEvent) => void;
  onMove?: (drag: DragUpdate) => void;
  /** the finger lifted after a drag */
  onEnd?: (drag: DragUpdate) => void;
  /** the system took the pointer, or the drag went the wrong way */
  onCancel?: () => void;
}

/** px the finger travels before the drag commits to an axis */
const AXIS_LOCK_SLOP_PX = 8;
/** velocity is measured over this much of the latest movement */
const VELOCITY_WINDOW_MS = 80;

export const draggable = (options: DragOptions) => (element: HTMLElement) => {
  let start: {x: number; y: number; pointerId: number} | null = null,
    committed = false,
    samples: {x: number; y: number; time: number}[] = [];

  const updateOf = (event: PointerEvent): DragUpdate => {
    const recent = samples.filter((sample) => event.timeStamp - sample.time <= VELOCITY_WINDOW_MS);
    const oldest = recent[0] ?? samples.at(-1) ?? {x: event.clientX, y: event.clientY, time: event.timeStamp},
      elapsed = Math.max(1, event.timeStamp - oldest.time);
    return {
      deltaX: event.clientX - start!.x,
      deltaY: event.clientY - start!.y,
      velocityX: (event.clientX - oldest.x) / elapsed,
      velocityY: (event.clientY - oldest.y) / elapsed,
      event,
    };
  };
  // once pressed, the finger is followed wherever it goes (it leaves a small grabber at once): on the window, not the
  // element, and without pointer capture, so a tap on a button inside still clicks it
  const reset = () => {
    start = null;
    committed = false;
    samples = [];
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', cancel);
  };
  const down = (event: PointerEvent) => {
    if (start || (options.startsAt && !options.startsAt(event))) return;
    start = {x: event.clientX, y: event.clientY, pointerId: event.pointerId};
    samples = [{x: event.clientX, y: event.clientY, time: event.timeStamp}];
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
  };
  const isOurs = (event: PointerEvent) => !!start && event.pointerId === start.pointerId;
  const move = (event: PointerEvent) => {
    if (!start || !isOurs(event)) return;
    samples.push({x: event.clientX, y: event.clientY, time: event.timeStamp});
    if (samples.length > 20) samples.shift();
    const deltaX = event.clientX - start.x,
      deltaY = event.clientY - start.y;
    if (!committed) {
      if (Math.hypot(deltaX, deltaY) < AXIS_LOCK_SLOP_PX) return;
      const alongX = Math.abs(deltaX) > Math.abs(deltaY);
      if (options.axis && alongX !== (options.axis === 'x')) {
        reset();
        return options.onCancel?.();
      }
      committed = true;
      options.onStart?.(event);
    }
    options.onMove?.(updateOf(event));
  };
  const up = (event: PointerEvent) => {
    if (!isOurs(event)) return;
    if (committed) options.onEnd?.(updateOf(event));
    reset();
  };
  const cancel = (event: PointerEvent) => {
    if (!isOurs(event)) return;
    if (committed) options.onCancel?.();
    reset();
  };
  element.addEventListener('pointerdown', down);
  return () => {
    element.removeEventListener('pointerdown', down);
    reset();
  };
};

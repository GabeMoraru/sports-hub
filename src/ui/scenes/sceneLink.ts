/* How a screen talks to its scene: scenes take plain values, never the store. The screen makes a link, hands it to the
   scene's maker, and calls `update` when a value changes; the scene listens and asks for a frame. */
export interface SceneLink<Values> {
  readonly values: Values;
  update(next: Values): void;
  /** the scene's end: one listener, gone when the scene is disposed */
  listen(onChange: ((values: Values) => void) | null): void;
}

export function createSceneLink<Values>(first: Values): SceneLink<Values> {
  let values = first;
  let listener: ((values: Values) => void) | null = null;
  return {
    get values() {
      return values;
    },
    update(next) {
      values = next;
      listener?.(next);
    },
    listen(onChange) {
      listener = onChange;
    },
  };
}

const BODY_PX = 16;
/** how much larger than usual type is set on this phone (kit.css `--pt`): for layouts that are worked out in pixels */
export const textScale = () => parseFloat(getComputedStyle(document.body).fontSize) / BODY_PX;

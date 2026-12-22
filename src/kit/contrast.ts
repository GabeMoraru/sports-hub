/* How two colors read against each other (WCAG's contrast ratio), for colors that are not ours to choose: a team's. Six-digit
   hex in and out. Pure. */
export type Rgb = [red: number, green: number, blue: number];

export const rgbOf = (hex: string): Rgb => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as Rgb;
const hexOf = (rgb: Rgb) =>
  '#' +
  rgb
    .map((part) =>
      Math.round(part * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

export function luminance(hex: string): number {
  const [red, green, blue] = rgbOf(hex).map((part) =>
    part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4,
  );
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}
/** 1 (the same) to 21 (black on white); text needs 4.5 */
export function contrast(one: string, other: string): number {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}
export function mixed(from: string, to: string, share: number): string {
  const [a, b] = [rgbOf(from), rgbOf(to)];
  return hexOf(a.map((part, index) => part + (b[index] - part) * share) as Rgb);
}

/** The ink that reads best on `ground`. On a middling color neither may reach 4.5: the ground then gives way toward the other
    ink, no further than it must. */
export function readableOn(ground: string, inks: readonly [string, string]): {ground: string; ink: string} {
  const [ink, other] = contrast(ground, inks[0]) >= contrast(ground, inks[1]) ? inks : [inks[1], inks[0]];
  let shown = ground;
  for (let share = 0.03; share < 1 && contrast(shown, ink) < 4.5; share += 0.03) shown = mixed(ground, other, share);
  return {ground: shown, ink};
}

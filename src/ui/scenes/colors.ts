/* Scenes draw in the theme's colors: they read the CSS tokens (src/styles/theme.css), so a new look recolors them. */
/** each is read once, as they never change: painting an arena's floor asks for one thousands of times */
const known = new Map<string, string>();
export function cssColor(token: string): string {
  let value = known.get(token);
  if (value === undefined) {
    value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
    if (!value) throw new Error('Missing color token ' + token + ' (src/styles/theme.css)');
    known.set(token, value);
  }
  return value;
}

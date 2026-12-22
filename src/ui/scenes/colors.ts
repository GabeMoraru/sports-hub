/* Scenes draw in the theme's colors: they read the CSS tokens (src/styles/theme.css), so a new look recolors them. */
export function cssColor(token: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  if (!value) throw new Error('Missing color token ' + token + ' (src/styles/theme.css)');
  return value;
}

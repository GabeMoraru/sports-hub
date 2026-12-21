# Design

No design yet. The base ships no look of its own: `src/styles/theme.css` holds iOS's dark system colors and text
styles as placeholders, so a new app starts plain, and its design is made with the owner (the impeccable plugin's
commands read PRODUCT.md and this file, and its document command records the finished system here).

What stays fixed is the set of token names: the kit and every component read them, and components never write a raw
color or curve (`test/conventions.js`). An app's design gives them values, and may add tokens of its own.

## The tokens and their roles

- Background `--color-background` (also `backgroundColor` in `app.config.ts`, for the launch screen and first paint).
  Always dark: the status bar's text is white over it.
- Surfaces: `--color-surface` (cards, sheets), `--color-surface-raised` (buttons, fields), `--color-surface-pressed`
  (the `:active` state). Lines: `--color-line`. The dim behind a sheet: `--color-scrim`.
- Text: `--color-text`, `--color-text-muted` (secondary), `--color-text-faint` (placeholders, hints).
- Accent `--color-accent` (also `accentColor`), `--color-accent-strong` (pressed), `--color-on-accent` (text on it):
  the one main action per view, focus rings. Signals: `--color-warm` (highlights), `--color-danger`,
  `--color-success`.
- Type: `--font-family-text`, `--font-family-display`, and the styles `--font-large-title`, `--font-title`,
  `--font-headline`, `--font-body`, `--font-callout`, `--font-caption`. Fields stay at 16 px or more (iOS zooms into
  smaller ones).
- Shape and space: `--radius-small`, `--radius-medium`, `--radius-large`, `--radius-sheet`, `--radius-pill`; `--shadow-raised`; the
  spacing steps `--space-1` … `--space-8` and `--page-gutter`. Tap targets stay at least `--tap-min` (44 px).
- Motion: `--ease-out` (settling in), `--ease-in` (exits), `--ease-spring` (pops), `--ease-sheet` and
  `--ease-screen` (iOS's sheet and push curves); `--duration-fast` (also the longest fade reduced motion allows),
  `--duration-base`, `--duration-slow`, `--duration-screen`.

## Shared components

`src/styles/components.css`: `.button` (`.primary` for the one main action, `.danger`), grouped lists (`.group`,
`.groupRow`, `.groupLabel`) and `.field`, all built from the tokens; `.barButton` (`src/kit/styles/kit.css`) for bars
and sheet heads. Restyle them freely.

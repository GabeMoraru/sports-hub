/* SF Symbol look-alikes for the miniature iOS Safari: 24×24 path data, drawn by Glyph.svelte. */
export const GLYPH = {
  menu: 'M4 7h16M4 12h16M4 17h16',
  reload: 'M19 12a7 7 0 1 1-2-4.9M19 4v4h-4',
  back: 'm15 6-6 6 6 6',
  tabs: 'M9 9h10v10H9ZM5 15V5h10',
  share: 'M12 3v11M8 7l4-4 4 4M7 10H5v11h14V10h-2',
  copy: 'M9 9h10v12H9ZM5 15V3h10',
  bookmark: 'M7 3h10v18l-5-4-5 4Z',
  glasses: 'M3 14a3 3 0 1 0 6 0 3 3 0 1 0-6 0m12 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0M9 14h6',
  more: 'm6 9 6 6 6-6',
  star: 'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z',
  page: 'M6 3h9l4 4v14H6Z',
  add: 'M4 4h16v16H4ZM12 8v8m-4-4h8',
  siri: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0',
  zoom: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15 15l5 5',
  play: 'M8 5v14l11-7Z',
  pause: 'M8 5v14M16 5v14',
} as const;
export type GlyphName = keyof typeof GLYPH;

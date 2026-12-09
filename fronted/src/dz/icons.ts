/* 设计稿「光影云-前端」图标（gy-app 内联 sprite），线宽、尺寸由 dz.css 的 svg.ic 控制。 */
export const ICONS = {
  'file-check':
    '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6z"/><path d="M14 3v6h6M9 15l2 2 4-4"/>',
  mic: '<rect x="9" y="2.8" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.2"/>',
  video:
    '<rect x="2.8" y="5.5" width="13.5" height="13" rx="2"/><path d="M16.3 10.5l4.9-2.8v8.6l-4.9-2.8"/>',
  tag: '<path d="M20 12l-8 8-9-9V4h7l10 8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  'chev-d': '<path d="M6 9l6 6 6-6"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 10h4M3 14h4M17 10h4M17 14h4"/>',
  graph:
    '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="8" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M8 7.5l7.5.5M7.2 8.2L11 15.7M16.4 10.1L13.2 16"/>',
  box: '<path d="M12 3l8 4v10l-8 4-8-4V7l8-4zM4 7l8 4 8-4M12 11v10"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
  flame:
    '<path d="M12 21c4 0 6.5-2.6 6.5-6.2 0-2.6-1.5-4.6-3-6.3-.8 1-1.3 1.9-1.4 3.1-.9-.6-1.5-1.7-1.6-3.1-2.6 1.6-4 4-4 6.3C8.5 18.4 11 21 12 21z"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5"/>',
  pin: '<path d="M12 17v5M9 4h6l1 6 3 2v2H5v-2l3-2 1-6z"/>',
  download: '<path d="M12 3v12M6 11l6 6 6-6M4 21h16"/>',
  refresh: '<path d="M20 5v5h-5"/><path d="M20 10a8.2 8.2 0 1 0 .6 4.4"/>',
  plug: '<path d="M9 7V4M15 7V4M7 7h10v4a5 5 0 0 1-10 0V7zM12 16v5"/>',
  'chev-l': '<path d="M15 18l-6-6 6-6"/>',
  spark: '<path d="M12 3l2.1 6.4L20.5 11.5l-6.4 2.1L12 20l-2.1-6.4-6.4-2.1 6.4-2.1L12 3z"/>',
  'chev-r': '<path d="M9 18l6-6-6-6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/>',
  shield:
    '<path d="M12 3l7 3v6c0 4.4-3 7.4-7 9-4-1.6-7-4.6-7-9V6l7-3z"/><path d="M9.5 12l2 2 3.5-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  doc: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6z"/><path d="M14 3v6h6M9 13h6M9 17h4"/>',
  clap: '<path d="M4 11h16v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8zM4 11l-.8-3.2A2 2 0 0 1 4.7 5.4l13.4-3.2a2 2 0 0 1 2.4 1.5L21 6.5 4 11z"/>',
  zap: '<path d="M13 2.5L4.5 13.5H11L9.8 21.5l8.7-11H12l1-8z"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  'arr-up': '<path d="M12 19V5M6 11l6-6 6 6"/>',
  chart: '<path d="M4 20h16M7 20v-6M12 20V8M17 20v-9"/>',
  'arr-down': '<path d="M12 5v14M6 13l6 6 6-6"/>',
  bot: '<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/>',
  play: '<path d="M8 5l11 7-11 7V5z"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M15 15h3"/>',
  msg: '<path d="M21 14a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v8z"/>',
  skill:
    '<path d="M4 7h10M4 17h16M18 7h2M10 12h10M4 12h2"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="12" r="2"/>',
  target:
    '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  scissors:
    '<circle cx="6" cy="6.5" r="2.5"/><circle cx="6" cy="17.5" r="2.5"/><path d="M8.2 8L20 19M8.2 16L20 5"/>',
  at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5"/>',
  upload: '<path d="M12 15V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
  ban: '<circle cx="12" cy="12" r="8"/><path d="M6.3 6.3l11.4 11.4"/>',
  image:
    '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
  alert: '<path d="M12 3.2L22 20H2L12 3.2z"/><path d="M12 9.5v4.4M12 16.8v.4"/>',
  check: '<path d="M4.5 12.5l5 5L19.5 7"/>',
  cut: '<circle cx="6" cy="6.5" r="2.5"/><circle cx="6" cy="17.5" r="2.5"/><path d="M8.2 8L20 19M8.2 16L20 5"/>',
  inbox:
    '<path d="M3 12l2-7h14l2 7v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6z"/><path d="M3 12h5l2 3h4l2-3h5"/>',
} as const;

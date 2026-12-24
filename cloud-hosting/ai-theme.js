// AI Studio tasarım sistemi: tek tip çizgi ikonlar (24px ızgara, 1.7 kontur) ve ortak tema.
// ai-studio-ui.js ve ai-media-studio.js'den önce yüklenir; window.AIIcon(name, size) döndürür.
(() => {
 'use strict';
 const P = {
  mic: '<rect x="9" y="2.5" width="6" height="11.5" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
  wave: '<path d="M3 12h2M7 8v8M11 4.5v15M15 7.5v9M19 10v4M21 12h0"/>',
  scissors: '<circle cx="6" cy="6.5" r="2.7"/><circle cx="6" cy="17.5" r="2.7"/><path d="M8.2 8.2 20 18.5M8.2 15.8 20 5.5"/>',
  captions: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M10.5 10.2a2.3 2.3 0 1 0 0 3.6M17 10.2a2.3 2.3 0 1 0 0 3.6"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><circle cx="9" cy="9" r="1.8"/><path d="m21 15-4.2-4.2a1.8 1.8 0 0 0-2.6 0L5 20"/>',
  imagePlus: '<path d="M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5"/><path d="M16 5h6M19 2v6"/><circle cx="9" cy="9" r="1.8"/><path d="m21 15-4-4-11 10"/>',
  video: '<rect x="2.5" y="6" width="13.5" height="12" rx="2.5"/><path d="m16 10.5 5.5-3.2v9.4L16 13.5"/>',
  cube: '<path d="M12 2.8 20.5 7.5v9L12 21.2 3.5 16.5v-9z"/><path d="M3.8 7.6 12 12.2l8.2-4.6M12 12.2v8.8"/>',
  book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3M8 7h8M8 11h6"/>',
  chat: '<path d="M20.5 11.5a8 8 0 0 1-11.7 7.1L3.5 20l1.4-4.6A8 8 0 1 1 20.5 11.5z"/>',
  folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.2h7.5A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
  drive: '<path d="M8.5 3.5h7l6 10.5-3.5 6H6l-3.5-6z"/><path d="m8.5 3.5 9.5 16.5M15.5 3.5 6 20M2.5 14h19"/>',
  cloud: '<path d="M17.5 19H7.2a4.7 4.7 0 1 1 1-9.3A6 6 0 0 1 19.8 11a4 4 0 0 1-2.3 8z"/>',
  sparkles: '<path d="M11 3.5 12.6 8l4.4 1.6-4.4 1.6L11 15.7l-1.6-4.5L5 9.6 9.4 8z"/><path d="M18.5 14.5l.8 2.1 2.2.9-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.9z"/>',
  wand: '<path d="m4 20 11-11M14 5l1-2 1 2 2 1-2 1-1 2-1-2-2-1zM19 12l.6-1.2L21 10l-1.4-.8L19 8l-.6 1.2L17 10l1.4.8z"/><path d="m13.5 7.5 3 3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  scan: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="10" r="3"/><path d="M7.5 17a5 5 0 0 1 9 0"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  pen: '<path d="M4 20h4.2L19.4 8.8a2 2 0 0 0 0-2.8l-1.4-1.4a2 2 0 0 0-2.8 0L4 15.8z"/><path d="m13.5 6.5 4 4"/>',
  upscale: '<path d="M14 3h7v7M10 21H3v-7M21 3l-7.5 7.5M3 21l7.5-7.5"/>',
  maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M3 16v3a2 2 0 0 0 2 2h3"/>',
  download: '<path d="M12 3.5v11m0 0-4.2-4.2M12 14.5l4.2-4.2"/><path d="M4 16.5v2A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-2"/>',
  upload: '<path d="M12 15V4m0 0L7.8 8.2M12 4l4.2 4.2"/><path d="M4 16.5v2A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-2"/>',
  trash: '<path d="M4 6.5h16M9 6.5V4.5h6v2M6.5 6.5l.9 12.6A2 2 0 0 0 9.4 21h5.2a2 2 0 0 0 2-1.9l.9-12.6M10 11v6M14 11v6"/>',
  refresh: '<path d="M20.5 12a8.5 8.5 0 1 1-2.5-6"/><path d="M20.5 3.5V8H16"/>',
  shuffle: '<path d="M16 3.5h4.5V8M3.5 20 20.5 3.5M20.5 16v4.5H16M14.5 14.5l6 6M3.5 4l5 5"/>',
  sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6A2.5 2.5 0 0 0 13 3.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19.5 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 2.5V6M15 2.5V6M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5"/>',
  dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  gridLg: '<rect x="3.5" y="3.5" width="17" height="7.5" rx="1.5"/><rect x="3.5" y="13" width="17" height="7.5" rx="1.5"/>',
  gridSm: '<path d="M3.5 3.5h4v4h-4zM10 3.5h4v4h-4zM16.5 3.5h4v4h-4zM3.5 10h4v4h-4zM10 10h4v4h-4zM16.5 10h4v4h-4zM3.5 16.5h4v4h-4zM10 16.5h4v4h-4zM16.5 16.5h4v4h-4z"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M7.5 3v18M16.5 3v18M3 8h4.5M3 12h18M3 16h4.5M16.5 8H21M16.5 16H21"/>',
  camera: '<path d="M4.5 7.5h2.8L9 5h6l1.7 2.5h2.8A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V9a1.5 1.5 0 0 1 1.5-1.5z"/><circle cx="12" cy="13" r="3.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1 0 1.6-.7 1.6-1.5 0-1.2-1-1.6-1-2.6 0-.8.7-1.4 1.5-1.4H16a5 5 0 0 0 5-5c0-4.1-4-7.5-9-7.5z"/><circle cx="7.5" cy="11" r="1" fill="currentColor" stroke="none"/><circle cx="10" cy="7" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="7.5" r="1" fill="currentColor" stroke="none"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5"/><path d="M3.5 3.5v5h5M12 7.5V12l3 2"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.2"/>',
  alert: '<path d="M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4M12 16.8v.2"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  compare: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M12 2.5v19"/><path d="m8 10-2 2 2 2M16 10l2 2-2 2"/>',
  key: '<circle cx="8" cy="15" r="4.5"/><path d="m11.2 11.8 8.8-8.8M16.5 6.5l3 3M14.5 8.5l2 2"/>',
  type: '<path d="M4.5 7V4.5h15V7M9 19.5h6M12 4.5v15"/>',
  ratio: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10v4M17 10v4"/>',
  gauge: '<path d="M12 14l4-4.5"/><path d="M3.5 18.5a9.5 9.5 0 1 1 17 0"/>',
  more: '<circle cx="5.5" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
  bolt: '<path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12z"/>',
  pulse: '<path d="M3 12h4l2.5-6.5 5 13 2.5-6.5H21"/>',
  flame: '<path d="M12 3c.5 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.6 1.4-3.8 2-6 1.5 1 2.4 2.5 2.5 4.2 1.2-1.7 1.5-5.2 1-9.2z"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8" fill="currentColor" stroke="none"/>',
  brush: '<path d="M18.5 3.5 9.8 12.2l2 2 8.7-8.7a1.4 1.4 0 0 0-2-2z"/><path d="M9.8 12.2c-2.3 0-3.8 1.6-3.8 3.6 0 1.9-1.3 3-2.5 3.7 3.8 1.2 8.3-.2 8.3-5.3"/>',
  zoomIn: '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.5-4.5M11 8v6M8 11h6"/>',
  send: '<path d="M4 12 20.5 4l-4 16.5-4.5-6.5z"/><path d="m12 14 8.5-10"/>',
  paperclip: '<path d="m20 11.5-8.2 8.2a5 5 0 0 1-7-7l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7"/>',
  broom: '<path d="M19.5 3.5 12 11M8.6 10.7l4.7 4.7-1.4 5.1a1 1 0 0 1-1.5.6l-6.7-4.6a1 1 0 0 1 .1-1.7z"/><path d="m5 17.2 2.3-2.3M8 19.3l1.6-1.6"/>',
  external: '<path d="M14 3.5h6.5V10M20.5 3.5 11 13M18 14v4.5a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2H10"/>',
  monitor: '<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 20.5h8M12 17v3.5"/>',
  tablet: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  contrast: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor" stroke="none"/>',
  save: '<path d="M5 3.5h11.5L20.5 7.5V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V5A1.5 1.5 0 0 1 5 3.5z"/><path d="M7.5 3.5v5h8v-5M7.5 20.5v-6h9v6"/>',
  hdd: '<rect x="2.5" y="13" width="19" height="7" rx="2"/><path d="M5 13l2.5-8.5h9L19 13M17 16.5h.2M13.5 16.5h.2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.5-4.5"/>',
  logo: '<path d="M12 2.5 14.6 9.4 21.5 12l-6.9 2.6L12 21.5l-2.6-6.9L2.5 12l6.9-2.6z"/>',
  helmet: '<path d="M3.5 15.5a8.5 8.5 0 0 1 17 0z"/><path d="M2.5 15.5h19M8 15.5V12M12 7v8.5"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
 };
 window.AIIcon = (name, size = 16, cls = '') => `<svg class="ai-ic${cls ? ' ' + cls : ''}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.logo}</svg>`;

 // ---------------------------------------------------------------- tema + kabuk
 const I = window.AIIcon;
 const css = document.createElement('style'); css.id = 'ai-theme-style';
 css.textContent = `
#aiStudio,.ams,.ams-cs,.ams-vw{--k-bg:#09090b;--k-panel:#0f0f11;--k-panel2:#141417;--k-raise:#1a1a1e;--k-hover:#212126;--k-line:rgba(255,255,255,.065);--k-line2:rgba(255,255,255,.11);--k-txt:#f1f1f3;--k-mut:#a0a0aa;--k-dim:#6c6c76;--k-acc:#d4f84b;--k-acc-ink:#101204;--k-acc-soft:rgba(212,248,75,.10);--k-acc-line:rgba(212,248,75,.42);--k-ok:#4ade80;--k-warn:#f5c451;--k-bad:#f87171;--k-r:10px;--k-r2:14px;--k-font:'Inter',ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
.ai-ic{flex-shrink:0;display:inline-block;vertical-align:-.18em}
#aiStudio{font-family:var(--k-font);color:var(--k-txt);-webkit-font-smoothing:antialiased;font-feature-settings:'cv11','ss01'}
main.ai-mode>#aiStudio{grid-template-columns:236px minmax(0,1fr);gap:10px;padding:10px 0}
#aiStudio .ai-side{background:var(--k-panel);border:1px solid var(--k-line);border-radius:var(--k-r2);padding:14px 12px;gap:10px}
#aiStudio .ai-side h2{font-size:15px;font-weight:650;letter-spacing:-.2px;color:var(--k-txt);gap:8px}
#aiStudio .ai-side h2 .ai-ic{color:var(--k-acc)}
#aiStudio .ai-pro-badge{background:var(--k-acc-soft);color:var(--k-acc);border:1px solid var(--k-acc-line);font-size:9.5px;letter-spacing:.06em;padding:2px 6px;border-radius:5px;font-weight:650}
#aiStudio .ai-status{background:var(--k-panel2);border:1px solid var(--k-line);color:var(--k-mut);font-size:11px;border-radius:7px;padding:6px 9px;line-height:1.35}
#aiStudio .ai-status.on{color:#c9f7d8;border-color:rgba(74,222,128,.22);background:rgba(74,222,128,.05)}
#aiStudio .ai-status i{background:var(--k-dim)}#aiStudio .ai-status.on i{background:var(--k-ok);box-shadow:0 0 0 3px rgba(74,222,128,.15)}
#aiStudio #aiNew{background:var(--k-acc);color:var(--k-acc-ink);border:0;border-radius:9px;font-weight:650;font-size:13px;min-height:36px}
#aiStudio #aiNew:hover{filter:brightness(1.06)}
#aiStudio .ai-convs button{border-radius:8px;color:var(--k-mut);font-size:12.5px;padding:8px 9px;border:1px solid transparent;background:transparent}
#aiStudio .ai-convs button:hover{background:var(--k-raise);color:var(--k-txt)}
#aiStudio .ai-convs button.active{background:var(--k-raise);color:var(--k-txt);border-color:var(--k-line2)}
#aiStudio .ai-pair{background:var(--k-panel2);border:1px solid var(--k-line);border-radius:10px;font-size:11.5px;color:var(--k-mut);padding:10px}
#aiStudio .ai-pair button{background:var(--k-raise)!important;border:1px solid var(--k-line2)!important;color:var(--k-txt)!important;border-radius:7px!important}
#aiStudio .ai-main{background:var(--k-panel);border:1px solid var(--k-line);border-radius:var(--k-r2);box-shadow:none}
#aiStudio .ai-nav-tabs{background:var(--k-panel);border-bottom:1px solid var(--k-line);padding:0 10px;gap:2px;min-height:46px;align-items:stretch;overflow-x:auto;scrollbar-width:none}
#aiStudio .ai-nav-tabs::-webkit-scrollbar{display:none}
#aiStudio .ai-nav-tab{background:transparent;border:0;border-radius:0;color:var(--k-mut);font-size:12.5px;font-weight:500;padding:0 12px;display:inline-flex;align-items:center;gap:7px;white-space:nowrap;position:relative;min-height:46px}
#aiStudio .ai-nav-tab:hover{color:var(--k-txt);background:transparent}
#aiStudio .ai-nav-tab.active{color:var(--k-txt);background:transparent;box-shadow:none}
#aiStudio .ai-nav-tab.active::after{content:'';position:absolute;left:10px;right:10px;bottom:-1px;height:2px;border-radius:2px;background:var(--k-acc)}
#aiStudio .ai-nav-tab.active .ai-ic{color:var(--k-acc)}
#aiStudio .ai-nav-tab svg:not(.ai-ic){display:none}
#aiStudio .ai-top{background:var(--k-panel);border-bottom:1px solid var(--k-line)}
#aiStudio .ai-top select{background:var(--k-panel2);border:1px solid var(--k-line2);border-radius:8px;color:var(--k-txt);font-size:12.5px}
#aiStudio .ai-guide-badge{background:var(--k-panel2);border:1px solid var(--k-line);color:var(--k-txt);border-radius:7px}
#aiStudio .ai-guide-tip{color:var(--k-dim)}
#aiStudio .ai-tool-pill{background:var(--k-panel2);border:1px solid var(--k-line2);color:var(--k-txt);border-radius:8px;font-size:12px;display:inline-flex;align-items:center;gap:6px;padding:6px 10px}
#aiStudio .ai-tool-pill.on{border-color:var(--k-acc-line);color:var(--k-acc);background:var(--k-acc-soft)}
#aiStudio .ai-tool-pill:hover{background:var(--k-hover);border-color:rgba(255,255,255,.16)}
#aiStudio .ai-log{background:var(--k-bg)}
#aiStudio .ai-msg.user{background:var(--k-raise);border:1px solid var(--k-line2);color:var(--k-txt)}
#aiStudio .ai-msg.assistant{background:transparent;border:0}
#aiStudio .ai-compose{background:var(--k-panel);border-top:1px solid var(--k-line)}
#aiStudio .ai-compose textarea{background:var(--k-panel2);border:1px solid var(--k-line2);border-radius:12px;color:var(--k-txt)}
#aiStudio .ai-compose textarea:focus{border-color:var(--k-acc-line);box-shadow:0 0 0 3px var(--k-acc-soft)}
#aiStudio .ai-compose #aiSend{background:var(--k-acc);color:var(--k-acc-ink);border:0;border-radius:10px;font-weight:650}
#aiStudio .ai-compose #aiSend:disabled{opacity:.4}
#aiStudio .ai-icon-btn{background:var(--k-panel2);border:1px solid var(--k-line2);color:var(--k-mut);border-radius:10px;display:inline-flex;align-items:center;gap:6px}
#aiStudio .ai-icon-btn:hover{color:var(--k-txt);background:var(--k-hover)}
#aiStudio .ai-hero h3{letter-spacing:-.4px}
#aiStudio .ai-hero-card{background:var(--k-panel2);border:1px solid var(--k-line);border-radius:12px}
#aiStudio .ai-hero-card:hover{border-color:var(--k-acc-line);background:var(--k-raise)}
#aiStudio .ai-preview-column{background:var(--k-panel);border-left:1px solid var(--k-line)}
#aiStudio .ai-prev-btn{background:var(--k-panel2);border:1px solid var(--k-line);color:var(--k-mut);border-radius:7px;display:inline-flex;align-items:center;gap:5px}
#aiStudio .ai-prev-btn.active,#aiStudio .ai-prev-btn:hover{color:var(--k-txt);border-color:var(--k-line2);background:var(--k-hover)}
#aiStudio .ai-extra-panel{background:var(--k-bg)}
#aiStudio .ai-panel-container{max-width:none!important;padding:18px 20px}
#aiStudio .ai-clean-box{background:transparent;border:0;box-shadow:none;padding:0}
#aiStudio .ai-clean-header h3{font-size:17px;font-weight:650;letter-spacing:-.3px;display:flex;align-items:center;gap:9px}
#aiStudio .ai-clean-header h3 .ai-ic{color:var(--k-acc)}
#aiStudio .ai-clean-header p{color:var(--k-mut);font-size:12.5px}
#aiStudio .ai-gallery-filter{gap:4px;background:var(--k-panel);border:1px solid var(--k-line);border-radius:10px;padding:3px;display:inline-flex;flex-wrap:wrap}
#aiStudio .ai-filter-chip{background:transparent;border:0;color:var(--k-mut);border-radius:7px;font-size:12px;padding:6px 11px;display:inline-flex;align-items:center;gap:6px}
#aiStudio .ai-filter-chip:hover{color:var(--k-txt);background:var(--k-raise)}
#aiStudio .ai-filter-chip.active{background:var(--k-raise);color:var(--k-txt);box-shadow:inset 0 0 0 1px var(--k-line2)}
#aiStudio .ai-gal-hint{color:var(--k-dim);font-size:11px;margin:10px 0 12px}
#aiStudio .ai-gal-hint kbd{font:inherit;font-size:10.5px;background:var(--k-raise);border:1px solid var(--k-line2);border-bottom-width:2px;border-radius:4px;padding:0 5px;color:var(--k-mut)}
#aiStudio .ai-gallery-grid{grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}
#aiStudio .ai-card-media{background:var(--k-panel);border:1px solid var(--k-line);border-radius:12px;transition:border-color .15s,background .15s}
#aiStudio .ai-card-media:hover{transform:none;box-shadow:none;border-color:var(--k-line2);background:var(--k-panel2)}
#aiStudio .ai-card-media.sel{border-color:var(--k-acc)!important;box-shadow:0 0 0 1px var(--k-acc)}
#aiStudio .ai-card-media.sel .ai-card-check{background:var(--k-acc);border-color:var(--k-acc);color:var(--k-acc-ink)}
#aiStudio .ai-media-thumb-wrap{aspect-ratio:4/3;height:auto;background:#060607;display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative;color:var(--k-dim)}
#aiStudio .ai-media-thumb{width:100%;height:100%;object-fit:cover;transition:transform .3s}
#aiStudio .ai-card-media:hover .ai-media-thumb{transform:scale(1.03)}
#aiStudio .ai-media-badge{position:absolute;right:8px;top:8px;left:auto;background:rgba(9,9,11,.72);backdrop-filter:blur(6px);border:1px solid var(--k-line2);color:var(--k-txt);font-size:10px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;border-radius:5px;padding:2px 6px}
#aiStudio .ai-card-body{padding:10px 11px 11px;gap:9px}
#aiStudio .ai-card-name{font-size:12.5px;font-weight:500;color:var(--k-txt)}
#aiStudio .ai-card-meta{font-size:11px;color:var(--k-dim)}
#aiStudio .ai-card-actions{display:flex;gap:4px;flex-wrap:wrap;grid-template-columns:none}
#aiStudio .ai-action-btn{background:transparent;border:1px solid var(--k-line);color:var(--k-mut);border-radius:7px;width:30px;height:30px;padding:0;display:inline-flex;align-items:center;justify-content:center;font-size:0;min-height:0}
#aiStudio .ai-action-btn .ai-ic{width:15px;height:15px}
#aiStudio .ai-action-btn:hover{color:var(--k-txt);background:var(--k-hover);border-color:var(--k-line2)}
#aiStudio .ai-action-btn.primary{background:var(--k-raise);color:var(--k-txt);border-color:var(--k-line2);width:auto;padding:0 10px;font-size:11.5px;gap:6px;font-weight:500}
#aiStudio .ai-action-btn.danger{margin-left:auto}
#aiStudio .ai-card-media{container-type:inline-size}
#aiStudio .ai-card-actions{flex-wrap:nowrap;gap:3px}
@container (max-width:290px){#aiStudio .ai-action-btn{width:26px;height:28px}#aiStudio .ai-action-btn.primary{width:28px;padding:0;font-size:0}#aiStudio .ai-action-btn.primary .ai-ic{width:15px;height:15px}}
#aiStudio .ai-card-media.deleting{opacity:.35;pointer-events:none;transition:opacity .2s}
#aiStudio .ai-thumb-fail{display:flex;flex-direction:column;align-items:center;gap:6px;color:var(--k-dim);font-size:11px}
#aiStudio .ai-media-thumb-wrap img:not([src]),#aiStudio .ai-media-thumb{color:transparent}
#aiStudio .ai-card-actions .ai-action-btn:not(.primary){opacity:.55;transition:opacity .15s}
#aiStudio .ai-card-media:hover .ai-action-btn,#aiStudio .ai-card-media.sel .ai-action-btn{opacity:1}
#aiStudio .ai-action-btn.danger:hover{color:#fff;background:rgba(248,113,113,.18);border-color:rgba(248,113,113,.4)}
#aiStudio .ai-sel-bar{background:var(--k-raise);border:1px solid var(--k-acc-line);border-radius:10px;color:var(--k-mut)}
#aiStudio .ai-sel-bar .ai-tool-pill[data-sb=del]{background:rgba(248,113,113,.14)!important;border-color:rgba(248,113,113,.4)!important;color:#fecaca!important}
#aiStudio .ai-card-check{border-radius:6px;border-width:1.5px;width:22px;height:22px}
#aiStudio .ai-marquee,.ai-marquee{border-color:var(--k-acc,#d4f84b);background:rgba(212,248,75,.10)}
#aiStudio .ai-search-bar input{background:var(--k-panel2);border:1px solid var(--k-line2);border-radius:10px;color:var(--k-txt)}
#aiStudio .ai-file-item{background:var(--k-panel);border:1px solid var(--k-line);border-radius:10px}
#aiStudio .ai-file-item:hover{background:var(--k-panel2);border-color:var(--k-line2)}
#aiStudio .ai-file-btn{background:var(--k-raise);border:1px solid var(--k-line2);color:var(--k-txt);border-radius:7px}
#aiStudio .ai-lightbox{background:rgba(5,5,6,.94);backdrop-filter:blur(8px)}
/* StudioDrive genel stillerine karşı kalkan: button (min-height/padding/zemin), nötr temanın .active ve .primary !important kuralları */
#aiStudio button,.ams button,.ams-vw button,.ams-cs button{min-height:0;transform:none}
#aiStudio .ams-tb,.ams-vw .ams-tb{padding:0}
#aiStudio .active{box-shadow:none}
#aiStudio .ai-extra-panel.active{background:var(--k-bg)!important;border:0!important;color:var(--k-txt)!important;box-shadow:none!important}
#aiStudio .ai-nav-tab.active{background:transparent!important;border:0!important;color:var(--k-txt)!important;box-shadow:none!important}
#aiStudio .ai-convs button.active{background:var(--k-raise)!important;border:1px solid var(--k-line2)!important;color:var(--k-txt)!important}
#aiStudio .ai-filter-chip.active{background:var(--k-raise)!important;border:0!important;color:var(--k-txt)!important;box-shadow:inset 0 0 0 1px var(--k-line2)!important}
#aiStudio .ai-prev-btn.active,#aiStudio .ai-seg-btn.active{background:var(--k-hover)!important;border:1px solid var(--k-line2)!important;color:var(--k-txt)!important}
#aiStudio .ams-mode.active{background:var(--k-raise)!important;border:0!important;color:var(--k-txt)!important;box-shadow:inset 0 0 0 1px var(--k-line2)!important}
#aiStudio .ams-seg button.active{background:var(--k-raise)!important;border:0!important;color:var(--k-txt)!important;box-shadow:inset 0 0 0 1px var(--k-line2)!important}
#aiStudio .ams-style.active{background:transparent!important;border:0!important;color:var(--k-txt)!important}
#aiStudio .ams-fmt.active{background:var(--k-acc-soft)!important;border:1px solid var(--k-acc-line)!important;color:var(--k-txt)!important}
#aiStudio .ams-eng.active{background:var(--k-acc-soft)!important;border:1px solid var(--k-acc-line)!important;color:var(--k-txt)!important}
#aiStudio .primary,#aiStudio button.primary{background:var(--k-acc)!important;color:var(--k-acc-ink)!important;border:0!important;box-shadow:none!important}
#aiStudio .primary:hover,#aiStudio button.primary:hover{background:var(--k-acc)!important;filter:brightness(1.06)}
#aiStudio .ai-action-btn.primary{background:var(--k-raise)!important;color:var(--k-txt)!important;border:1px solid var(--k-line2)!important}
#aiStudio .ai-action-btn.primary:hover{background:var(--k-hover)!important;filter:none}
#aiStudio a{color:var(--k-acc)!important}
.ai-ctx-item:hover{background:#212126!important}
.ai-ctx-item .ai-ic{color:#a0a0aa}
#aiStudio .ai-hero-icon{color:var(--k-acc);background:var(--k-acc-soft);border:1px solid var(--k-acc-line);width:56px;height:56px;border-radius:16px;display:flex;align-items:center;justify-content:center;margin:0 auto 14px;font-size:0}
#aiStudio .ai-hero-card-title{display:flex;align-items:center;gap:8px;font-weight:600}
#aiStudio .ai-hero-card-title .ai-ic{color:var(--k-acc)}
#aiStudio .ai-lightbox-close{display:flex;align-items:center;justify-content:center}
.ams-st-media{position:relative;background:#050506;display:flex;flex-direction:column;gap:6px;padding:8px}
.ams-st-frames{display:grid;grid-template-columns:1fr;gap:6px}.ams-st-card.pair .ams-st-frames{grid-template-columns:1fr 1fr}
.ams-st-frame{position:relative;aspect-ratio:16/10;border-radius:8px;overflow:hidden;background:#141417;display:flex;align-items:center;justify-content:center;cursor:zoom-in}
.ams-st-frame img{width:100%;height:100%;object-fit:cover}
.ams-st-frame>span{display:flex;flex-direction:column;align-items:center;gap:5px;color:#6c6c76;font-size:11px}
.ams-st-frame em{position:absolute;left:6px;top:6px;font-style:normal;font-size:10px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;background:rgba(0,0,0,.6);color:#f4f4f5;padding:2px 6px;border-radius:5px}
.ams-st-video{width:100%;border-radius:8px;display:block;background:#000}
.ams-st-prog:empty{display:none}
.ams-st-prompts{display:grid;gap:8px}.ams-st-prompts.pair{grid-template-columns:1fr 1fr}
@media(max-width:900px){.ams-st-prompts.pair{grid-template-columns:1fr}}
.ams .ams-st-card.pair{grid-template-columns:1fr}
.ams .ams-st-card.pair .ams-st-frame{aspect-ratio:16/9}
.ams .ams-st-card .ams-res-body{min-width:0}
.ams .ams-st-card{display:grid;grid-template-columns:minmax(220px,340px) 1fr;align-items:stretch;break-inside:auto;margin:0}
.ams .ams-st-card .ams-res-media{display:flex;align-items:center;justify-content:center;line-height:1.4;min-height:170px;cursor:zoom-in}
.ams .ams-st-card .ams-res-media img{height:100%;object-fit:cover}
@media(max-width:700px){.ams .ams-st-card{grid-template-columns:1fr}}
#amsVResults{column-width:340px}
`;
 document.head.append(css);
 window.AITheme = { I };
})();

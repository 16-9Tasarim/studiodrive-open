// Neutral studio chrome with deliberate contrast for file types, Drive folders,
// and operational states. Loaded last so feature modules cannot reintroduce violet.
const neutralTheme=document.createElement('style');
neutralTheme.id='studio-neutral-theme';
neutralTheme.textContent=`
:root{--accent:#bcc4cf}
body{background:radial-gradient(ellipse at 85% 0,#37404d42,transparent 55%),var(--bg)}
h1 b{color:#d8dde5!important}.studio-brand small{color:#aab3c0!important}
.active,.source-root.active,nav button.active{background:linear-gradient(110deg,#394351,#242b35)!important;color:#f1f3f6!important;border:1px solid #778292!important}
nav button:hover,button:hover{border-color:#687484}
button.primary,.primary{background:linear-gradient(135deg,#747f8e,#535e6d)!important;border-color:#9ba5b2!important;color:#fff!important;box-shadow:0 4px 16px #0004!important}
button.primary:hover,.primary:hover{background:linear-gradient(135deg,#828d9b,#626d7c)!important;border-color:#bac2cc!important}
button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible{outline-color:#d1d6de!important}
.avatar{background:#aeb8c21c!important;color:#e0e4e9!important;border-color:#aeb8c230!important}
.icon{background:#aeb8c216!important;color:#c3cbd5!important;border-color:#aeb8c220!important}
.crumb button,a{color:#c1c8d2!important}
.card:hover{border-color:#7d8998!important}
.card.selected{border-color:#aab4c2!important;box-shadow:inset 0 0 0 1px #aab4c288!important;background:#6a74812b!important}
.grid:not(.list) .card.selected{border-color:#aab4c288!important;background:#7c87951b!important}
.selection-mark{background:#c7ced8!important;color:#171b22!important}
.selection-box{border-color:#c4ccd6!important;background:#aab4c21f!important}
.context-menu button:hover{background:#343b47!important}
#touchSelect.active,#clipboardState{color:#d0d6df!important}
.file-kind,.card.no-preview .file-kind{color:var(--file-color)!important}
.trash-nav .ui-icon,.trash-badge,.studio-tag{color:#aeb8c2!important}
.file-download{background:#151b29e8!important;color:#c9d0d9!important;border-color:#ffffff18!important}
.fileicon,.type-icon{color:var(--file-color,#b7c0cd)!important}
.type-icon .ui-icon{fill:color-mix(in srgb,var(--file-color,#b7c0cd) 16%,transparent)!important}
.type-extension{color:var(--file-color,#c9d0d9)!important}
.badge{color:var(--file-color,#c5ccd6)!important;border-color:color-mix(in srgb,var(--file-color,#9da8b8) 28%,transparent)!important}
.folder,.folder .ui-icon{color:var(--folder-color,#c1a578)!important}
.folder .ui-icon{fill:color-mix(in srgb,var(--folder-color,#dfbb77) 18%,transparent)!important}
.primary .ui-icon{color:#fff!important}
#drop{border-color:#687484;background:#b8c2cf08;color:#aab4c2}
#drop:hover,.dropover{border-color:#aab4c2!important;background:#aab4c21a!important;outline-color:#c1c8d2!important}
dialog input:focus,dialog select:focus{border-color:#aab4c2!important;outline-color:#aab4c2!important}
#toast{background:#202833;border-color:#626d7c;color:#eef1f5}
::selection{background:#aeb8c255;color:#fff}
`;
document.head.append(neutralTheme);

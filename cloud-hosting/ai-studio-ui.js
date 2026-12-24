// AI Studio Pro v2.4: sohbet, Drive ve StudioAI galerisi. Görsel / Animasyon / 3D stüdyoları ai-media-studio.js içindedir.
(()=>{
 const I=(n,z)=>window.AIIcon?window.AIIcon(n,z):'';
 const css=document.createElement('style');css.id='ai-studio-style';css.textContent=`
main.ai-mode>*:not(#aiStudio){display:none!important}
#aiStudio{display:none;height:calc(100vh - 0px);padding:14px 0 14px;box-sizing:border-box}
main.ai-mode>#aiStudio{display:grid;grid-template-columns:250px minmax(0,1fr);gap:14px}

/* Left Sidebar */
.ai-side{display:flex;flex-direction:column;gap:10px;min-height:0;background:#0d111a;border:1px solid rgba(255,255,255,0.07);border-radius:14px;padding:14px}
.ai-side-header{display:flex;justify-content:space-between;align-items:center}
.ai-side h2{font-size:17px;margin:0;letter-spacing:-.5px;display:flex;align-items:center;gap:8px;color:#f1f5f9;font-weight:700}
.ai-pro-badge{font-size:10px;font-weight:700;background:linear-gradient(135deg,#2563eb,#0284c7);color:#fff;padding:2px 7px;border-radius:6px;letter-spacing:0.5px}
.ai-status{font-size:11px;border-radius:20px;padding:4px 9px;display:inline-flex;gap:6px;align-items:center;width:max-content;font-weight:500}
.ai-status.on{background:rgba(16,185,129,0.12);color:#34d399;border:1px solid rgba(16,185,129,0.3)}.ai-status.off{background:rgba(245,158,11,0.12);color:#fbbf24;border:1px solid rgba(245,158,11,0.3)}
.ai-status i{width:7px;height:7px;border-radius:50%;background:currentColor;display:inline-block;box-shadow:0 0 6px currentColor}
.ai-notes[hidden]{display:none}
.ai-notes{flex:1;display:flex;flex-direction:column;gap:8px;min-height:80px;overflow:auto}
.ai-notes-h{display:flex;align-items:center;justify-content:space-between;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#94a3b8}
.ai-note{position:relative;border:1px solid rgba(255,255,255,0.08);background:rgba(255,255,255,0.03);border-radius:10px;padding:6px}
.ai-note textarea{width:100%;box-sizing:border-box;min-height:70px;max-height:260px;resize:vertical;background:transparent;border:0;outline:0;color:#e2e8f0;font:inherit;font-size:12.5px;line-height:1.45}
.ai-note-bar{display:flex;gap:4px;justify-content:flex-end}
.ai-note-bar button{font-size:11px;min-height:0;padding:3px 8px;background:rgba(255,255,255,0.05);border:1px solid transparent;color:#cbd5e1;border-radius:6px;cursor:pointer}
.ai-note-bar button:hover{background:rgba(255,255,255,0.1);color:#fff}
.ai-note-bar button.del:hover{color:#f87171}
.ai-convs{flex:1;overflow:auto;display:flex;flex-direction:column;gap:4px;min-height:60px;padding-right:2px}
.ai-convs button{text-align:left;font-size:12.5px;padding:9px 10px;min-height:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border:1px solid transparent;background:rgba(255,255,255,0.02);color:#cbd5e1;border-radius:8px;display:flex;justify-content:space-between;align-items:center;gap:8px;transition:all .15s}
.ai-convs button:hover{background:rgba(255,255,255,0.06);border-color:rgba(255,255,255,0.08);color:#fff}
.ai-convs button.active{background:rgba(37,99,235,0.15)!important;border-color:rgba(37,99,235,0.4)!important;color:#bae6fd!important;font-weight:600}
.ai-convs button span{overflow:hidden;text-overflow:ellipsis;flex:1}
.ai-convs button b{opacity:0;font-weight:400;font-size:13px;color:#94a3b8;padding:2px 4px;border-radius:4px;transition:all .15s}
.ai-convs button:hover b{opacity:.7}.ai-convs button b:hover{opacity:1;color:#f87171;background:rgba(248,113,113,0.15)}

/* Main Workspace */
.ai-main{display:flex;flex-direction:column;min-height:0;min-width:0;background:#0d111a;border:1px solid rgba(255,255,255,0.07);border-radius:14px;overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,0.3)}

/* Top Navigation Tabs */
.ai-nav-tabs{display:flex;gap:4px;padding:8px 14px;background:#090d14;border-bottom:1px solid rgba(255,255,255,0.07);overflow-x:auto}
.ai-nav-tab{background:transparent;border:0;color:#94a3b8;font-size:12.5px;padding:7px 12px;border-radius:8px;display:inline-flex;align-items:center;gap:7px;cursor:pointer;font-weight:500;transition:all .15s;white-space:nowrap}
.ai-nav-tab:hover{background:rgba(255,255,255,0.04);color:#e2e8f0}
.ai-nav-tab.active{background:rgba(37,99,235,0.15);color:#38bdf8;font-weight:600;border:1px solid rgba(37,99,235,0.3)}

/* Main Split / Workspace Grid */
.ai-workspace{display:grid;grid-template-columns:minmax(0,1fr);flex:1;min-height:0;min-width:0}
.ai-workspace.split{grid-template-columns:minmax(340px,1fr) minmax(380px,1.25fr)}

/* Chat Column */
.ai-chat-column{display:flex;flex-direction:column;min-height:0;min-width:0}

/* Header & Model Bar */
.ai-top{display:flex;gap:10px;align-items:center;padding:10px 16px;border-bottom:1px solid rgba(255,255,255,0.07);flex-wrap:wrap;background:#101522}
.ai-top select{background:#0a0d14;color:#f1f5f9;border:1px solid #2d374d;border-radius:8px;padding:7px 10px;font-size:12.5px;min-width:210px;max-width:100%;font-weight:500}
.ai-top select:focus{outline:none;border-color:#2563eb}
.ai-guide-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:6px;font-size:11.5px;background:rgba(37,99,235,0.1);border:1px solid rgba(37,99,235,0.25);color:#bae6fd}
.ai-guide-tip{font-size:11.5px;color:#94a3b8;margin-left:auto;white-space:nowrap}
.ai-top-actions{display:flex;gap:6px;margin-left:auto}
.ai-tool-pill{background:#161d2d;border:1px solid #2b364e;color:#cbd5e1;font-size:11.5px;padding:5px 9px;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;transition:all .15s}
.ai-tool-pill:hover{background:#232d44;color:#fff}

/* Chat Messages Log */
.ai-log{flex:1;overflow:auto;padding:18px 18px 10px;display:flex;flex-direction:column;gap:14px;scroll-behavior:smooth;background:#0d111a}
.ai-msg{max-width:min(900px,100%);line-height:1.68;font-size:13.5px;overflow-wrap:anywhere}
.ai-msg.user{align-self:flex-end;background:linear-gradient(135deg,#1e293b,#1e40af);color:#f8fafc;border:1px solid rgba(255,255,255,0.12);border-radius:16px 16px 4px 16px;padding:10px 15px;white-space:pre-wrap;box-shadow:0 4px 12px rgba(30,41,59,0.3)}
.ai-msg.assistant{align-self:flex-start;width:100%;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.05);border-radius:14px;padding:12px 16px}
.ai-msg.assistant .ai-who{font-size:11.5px;color:#94a3b8;margin-bottom:8px;display:flex;align-items:center;gap:8px;font-weight:600}
.ai-msg.assistant .ai-who span{background:#1a2133;padding:2px 8px;border-radius:6px;border:1px solid #29344f}

/* Code Blocks inside Chat */
.ai-msg pre{background:#06080e;border:1px solid #1f2738;border-radius:10px;padding:16px 14px 12px;overflow:auto;position:relative;font:12.5px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre;margin:10px 0}
.ai-code-tools{position:absolute;top:6px;right:6px;display:flex;gap:5px;flex-wrap:wrap}
.ai-code-tools button{font-size:10.5px;padding:4px 8px;min-height:0;background:#141a27;border:1px solid #28334b;color:#cbd5e1;border-radius:6px;cursor:pointer;transition:all .15s}
.ai-code-tools button:hover{background:#232d44;color:#fff;border-color:#1e40af}
.ai-msg code{background:#121724;border-radius:5px;padding:2px 6px;font:12px ui-monospace,Menlo,Consolas,monospace;color:#e2e8f0;border:1px solid rgba(255,255,255,0.06)}
.ai-msg pre code{background:none;padding:0;color:inherit;border:0}
.ai-msg details{background:#090d15;border:1px solid #1c2436;border-radius:9px;padding:8px 12px;margin-bottom:8px;color:#94a3b8;font-size:12px}
.ai-msg details summary{padding:0;border:0!important;font-size:12px;cursor:pointer;font-weight:500;color:#cbd5e1}
.ai-msg .ai-err{color:#fca5a5;margin-top:8px;background:rgba(239,68,68,0.1);padding:6px 10px;border-radius:6px;border:1px solid rgba(239,68,68,0.25)}
.ai-cursor::after{content:'▍';animation:aiblink 1s steps(1) infinite;color:#60a5fa}@keyframes aiblink{50%{opacity:0}}

/* Welcome Hero (Empty State) */
.ai-hero{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:30px 20px;max-width:720px;margin:auto}
.ai-hero-icon{width:56px;height:56px;border-radius:16px;background:linear-gradient(135deg,#2563eb,#06b6d4);display:flex;align-items:center;justify-content:center;font-size:28px;margin-bottom:14px;box-shadow:0 8px 24px rgba(37,99,235,0.35)}
.ai-hero h3{font-size:20px;color:#f8fafc;margin:0 0 8px;font-weight:700}
.ai-hero p{font-size:13.5px;color:#94a3b8;line-height:1.6;margin:0 0 24px}
.ai-hero-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;width:100%}
.ai-hero-card{background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07);border-radius:12px;padding:14px;text-align:left;cursor:pointer;transition:all .18s;display:flex;flex-direction:column;gap:4px}
.ai-hero-card:hover{background:rgba(37,99,235,0.08);border-color:rgba(37,99,235,0.3);transform:translateY(-2px)}
.ai-hero-card-title{font-size:13px;font-weight:600;color:#e2e8f0;display:flex;align-items:center;gap:6px}
.ai-hero-card-desc{font-size:11.5px;color:#8892b0;line-height:1.5}

/* Attachments */
.ai-attachments{display:flex;gap:6px;padding:6px 12px 0;flex-wrap:wrap;background:#101522}
.ai-attach-pill{background:#182133;border:1px solid #2d3b58;color:#cbd5e1;font-size:11px;border-radius:6px;padding:3px 8px;display:inline-flex;align-items:center;gap:6px}
.ai-attach-pill b{cursor:pointer;color:#94a3b8}.ai-attach-pill b:hover{color:#f87171}

/* Input / Compose Area */
.ai-compose{display:flex;flex-direction:column;border-top:1px solid rgba(255,255,255,0.07);background:#101522}
.ai-compose-row{display:flex;gap:8px;padding:10px 14px 12px;align-items:flex-end}
.ai-compose textarea{flex:1;resize:none;min-height:44px;max-height:180px;background:#090d15;color:#f8fafc;border:1px solid #28334b;border-radius:10px;padding:10px 12px;font:inherit;line-height:1.5;font-size:13.5px}
.ai-compose textarea:focus{outline:none;border-color:#2563eb;box-shadow:0 0 0 2px rgba(37,99,235,0.25)}
.ai-btn-group{display:flex;gap:6px}
.ai-icon-btn{background:#161d2d;border:1px solid #29344c;border-radius:10px;color:#94a3b8;padding:8px 12px;cursor:pointer;min-height:44px;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:500;gap:6px;transition:all .15s}
.ai-icon-btn:hover{background:#222d44;color:#fff;border-color:#1e40af}

/* Canvas / Live Preview Column */
.ai-preview-column{display:none;flex-direction:column;min-height:0;min-width:0;background:#070a10;border-left:1px solid rgba(255,255,255,0.07)}
.ai-preview-header{display:flex;justify-content:space-between;align-items:center;padding:9px 14px;background:#0f1420;border-bottom:1px solid rgba(255,255,255,0.07)}
.ai-preview-title{font-size:13px;font-weight:600;color:#e2e8f0;display:flex;align-items:center;gap:7px}
.ai-preview-controls{display:flex;gap:4px}
.ai-prev-btn{background:#161d2c;border:1px solid #28334a;color:#cbd5e1;font-size:11.5px;padding:4px 9px;border-radius:6px;min-height:0;cursor:pointer;transition:all .15s}
.ai-prev-btn:hover{background:#232e46;color:#fff}
.ai-prev-btn.active{background:rgba(37,99,235,0.2);border-color:rgba(37,99,235,0.5);color:#bae6fd;font-weight:600}
.ai-preview-frame-wrap{flex:1;min-height:0;overflow:auto;display:flex;justify-content:center;background:#07090f;padding:10px;transition:all .2s}
.ai-preview-frame-wrap iframe{width:100%;height:100%;border:0;background:#fff;border-radius:8px;box-shadow:0 4px 20px rgba(0,0,0,0.5);transition:all .2s}
.ai-preview-frame-wrap.tablet iframe{width:768px;height:100%;border:8px solid #1c2436;border-radius:18px}
.ai-preview-frame-wrap.mobile iframe{width:390px;height:844px;margin:auto;border:10px solid #1c2436;border-radius:32px;box-shadow:0 0 35px rgba(0,0,0,0.7)}
.ai-preview-frame-wrap.dark-canvas iframe{background:#0f172a}
.ai-preview-footer{display:flex;gap:8px;padding:10px 14px;background:#0f1420;border-top:1px solid rgba(255,255,255,0.07);flex-wrap:wrap;align-items:center}
.ai-preview-footer button{font-size:11.5px;padding:6px 12px;min-height:0}

/* Panels */
.ai-extra-panel{display:none;padding:20px;overflow:auto;flex:1;background:#0b0f17}
.ai-extra-panel.active{display:block}
.ai-panel-container{max-width:980px;margin:0 auto}

/* Sleek Minimalist Studio Card */
.ai-clean-box{background:#111622;border:1px solid rgba(255,255,255,0.08);border-radius:16px;padding:24px;box-shadow:0 8px 32px rgba(0,0,0,0.35);margin-bottom:20px}
.ai-clean-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;flex-wrap:wrap;gap:10px}
.ai-clean-header h3{margin:0;font-size:18px;color:#f8fafc;display:flex;align-items:center;gap:8px;font-weight:700}
.ai-clean-header p{margin:4px 0 0;font-size:13px;color:#94a3b8}

/* Modern Focused Prompt Area */
.ai-prompt-wrap{background:#080b12;border:1.5px solid #232d42;border-radius:14px;padding:14px 14px 10px;margin-bottom:18px;transition:border-color .2s;box-shadow:inset 0 2px 6px rgba(0,0,0,0.4)}
.ai-prompt-wrap:focus-within{border-color:#2563eb;box-shadow:0 0 0 3px rgba(37,99,235,0.18)}
.ai-clean-textarea{width:100%;border:none;background:transparent;color:#f8fafc;font:inherit;font-size:14px;line-height:1.6;resize:none;min-height:64px;max-height:220px;outline:none;padding:0;box-sizing:border-box}
.ai-prompt-bar{display:flex;justify-content:space-between;align-items:center;border-top:1px solid #161e2e;padding-top:10px;margin-top:8px;flex-wrap:wrap;gap:8px}
.ai-prompt-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap}

/* Segmented Control Buttons (Clean iOS/macOS Style) */
.ai-ctrl-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;margin-bottom:18px}
.ai-ctrl-item{display:flex;flex-direction:column;gap:6px}
.ai-ctrl-label{font-size:11.5px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:0.5px}
.ai-seg{display:flex;background:#090d15;border:1px solid #1e273a;border-radius:10px;padding:3px;gap:2px;overflow:hidden}
.ai-seg-btn{flex:1;background:transparent;border:none;color:#94a3b8;font-size:12px;padding:7px 10px;border-radius:7px;cursor:pointer;font-weight:500;transition:all .15s;text-align:center;white-space:nowrap}
.ai-seg-btn:hover{color:#f1f5f9;background:rgba(255,255,255,0.04)}
.ai-seg-btn.active{background:#2563eb;color:#fff;font-weight:600;box-shadow:0 2px 8px rgba(37,99,235,0.4)}

.ai-clean-select{width:100%;background:#090d15;border:1px solid #1e273a;color:#f1f5f9;border-radius:10px;padding:8px 12px;font:inherit;font-size:12.5px;outline:none;cursor:pointer}
.ai-clean-select:focus{border-color:#2563eb}

/* Reference Image Chip */
.ai-ref-chip{display:inline-flex;align-items:center;gap:7px;background:rgba(37,99,235,0.12);border:1px solid rgba(37,99,235,0.3);color:#bae6fd;padding:4px 10px;border-radius:20px;font-size:11.5px}
.ai-ref-chip img{width:18px;height:18px;border-radius:4px;object-fit:cover}
.ai-ref-chip b{cursor:pointer;color:#94a3b8}.ai-ref-chip b:hover{color:#f87171}

/* Clean Collapsible for Pro Photographers */
.ai-accordion{border:1px solid #1c2538;border-radius:12px;background:#0a0e17;overflow:hidden;margin-bottom:18px}
.ai-accordion summary{padding:12px 16px;cursor:pointer;font-size:13px;font-weight:600;color:#bae6fd;user-select:none;display:flex;align-items:center;justify-content:space-between;list-style:none}
.ai-accordion summary::-webkit-details-marker{display:none}
.ai-accordion summary:hover{background:rgba(255,255,255,0.02)}
.ai-accordion-body{padding:14px 16px 16px;border-top:1px solid #1c2538;display:flex;flex-direction:column;gap:14px}
.ai-sub-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}

/* Big Action Button */
.ai-primary-btn{width:100%;background:linear-gradient(135deg,#2563eb,#2563eb);color:#fff;border:none;border-radius:12px;padding:14px;font-size:15px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;box-shadow:0 6px 20px rgba(37,99,235,0.35);transition:all .18s}
.ai-primary-btn:hover{filter:brightness(1.1);transform:translateY(-1px);box-shadow:0 8px 24px rgba(37,99,235,0.45)}
.ai-primary-btn:disabled{opacity:0.6;cursor:not-allowed;transform:none}

/* StudioAI Zero-Click Visual Gallery Grid */
.ai-gallery-filter{display:flex;gap:6px;margin-bottom:16px;overflow-x:auto;padding-bottom:4px}
.ai-filter-chip{background:#111622;border:1px solid #212c40;color:#94a3b8;font-size:12px;padding:6px 14px;border-radius:20px;cursor:pointer;white-space:nowrap;transition:all .15s}
.ai-filter-chip:hover{color:#fff;border-color:#384868}
.ai-filter-chip.active{background:#2563eb;color:#fff;border-color:#2563eb;font-weight:600}

.ai-gallery-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px;user-select:none;-webkit-user-select:none;min-height:240px;padding-bottom:30px}
.ai-card-fav{position:absolute;top:8px;right:8px;width:28px;height:28px;border-radius:8px;border:0;background:rgba(0,0,0,.45);color:#fff;display:flex;align-items:center;justify-content:center;font-size:16px;line-height:1;opacity:0;transition:opacity .15s,color .15s;z-index:3;cursor:pointer;padding:0}
.ai-card-media:hover .ai-card-fav,.ai-card-fav.on{opacity:1}.ai-card-fav.on{color:#f43f5e}
.ai-card-check{position:absolute;top:8px;left:8px;width:24px;height:24px;border-radius:7px;border:2px solid rgba(255,255,255,.75);background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:700;color:#fff;opacity:0;transition:opacity .15s;z-index:3;cursor:pointer}
.ai-card-media:hover .ai-card-check,.ai-gallery-grid.selecting .ai-card-check{opacity:1}
.ai-card-media.sel{border-color:#3b82f6!important;box-shadow:0 0 0 2px #3b82f6}
.ai-card-media.sel .ai-card-check{background:#2563eb;border-color:#60a5fa;opacity:1}
.ai-card-media.sel .ai-media-thumb-wrap{opacity:.85}
.ai-marquee{position:fixed;border:1px solid #60a5fa;background:rgba(59,130,246,.16);z-index:9000;pointer-events:none;border-radius:3px}
.ai-sel-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 12px;margin:0 0 12px;background:#0f1a2e;border:1px solid #1e3a8a;border-radius:10px;font-size:13px;color:#cbd5e1;position:sticky;top:0;z-index:6}
.ai-sel-bar b{color:#fff}.ai-sel-bar .sp{flex:1}
.ai-gal-hint{font-size:11.5px;color:#64748b;margin:-4px 0 10px}
.ai-card-media{background:#0e131d;border:1px solid #1e2638;border-radius:12px;overflow:hidden;transition:all .2s;display:flex;flex-direction:column;position:relative}
.ai-card-media:hover{border-color:#2563eb;transform:translateY(-2px);box-shadow:0 8px 24px rgba(0,0,0,0.5)}
.ai-media-thumb-wrap{width:100%;height:160px;background:#05070c;position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center}
.ai-media-thumb{width:100%;height:100%;object-fit:cover;transition:all .25s;cursor:pointer}
.ai-media-thumb:hover{transform:scale(1.04)}
.ai-play-badge{position:absolute;left:8px;bottom:8px;width:28px;height:28px;border-radius:50%;background:rgba(0,0,0,.6);color:#fff;display:flex;align-items:center;justify-content:center;pointer-events:none}
.ai-media-badge{position:absolute;top:7px;left:7px;background:rgba(0,0,0,0.7);backdrop-filter:blur(4px);color:#cbd5e1;padding:2px 7px;border-radius:5px;font-size:10px;font-weight:600}
.ai-card-body{padding:10px 12px;flex:1;display:flex;flex-direction:column;justify-content:space-between;gap:8px}
.ai-card-name{font-size:12.5px;font-weight:600;color:#f1f5f9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ai-card-meta{font-size:11px;color:#7e8b9f;display:flex;justify-content:space-between}
.ai-card-actions{display:flex;gap:4px;flex-wrap:wrap;border-top:1px solid #1b2334;padding-top:8px;margin-top:4px}
.ai-action-btn{background:#141c2c;border:1px solid #25334d;color:#cbd5e1;padding:4px 8px;border-radius:6px;font-size:11px;cursor:pointer;flex:1;text-align:center;white-space:nowrap;transition:all .15s}
.ai-action-btn:hover{background:#23314f;color:#fff}
.ai-action-btn.primary{background:#1e40af;color:#fff;border-color:#2563eb}
.ai-action-btn.danger{background:rgba(239,68,68,0.12);color:#fca5a5;border-color:rgba(239,68,68,0.3)}
.ai-action-btn.danger:hover{background:#dc2626;color:#fff}

/* Fullscreen Lightbox Modal */
.ai-lightbox{position:fixed;inset:0;background:rgba(0,0,0,0.88);backdrop-filter:blur(10px);z-index:9999;display:none;align-items:center;justify-content:center;padding:24px}
.ai-lightbox.open{display:flex}
.ai-lightbox-content{max-width:92vw;max-height:92vh;display:flex;flex-direction:column;align-items:center;position:relative}
.ai-lightbox-content img{max-width:100%;max-height:82vh;border-radius:10px;box-shadow:0 10px 40px rgba(0,0,0,0.8);object-fit:contain}
.ai-lightbox-close{position:absolute;top:-36px;right:0;background:none;border:none;color:#fff;font-size:24px;cursor:pointer;padding:4px}

/* Drive & Search */
.ai-search-bar{display:flex;gap:8px;margin-bottom:16px}
.ai-search-bar input{flex:1;background:#080b12;border:1px solid #28334b;color:#f8fafc;border-radius:9px;padding:10px 14px;font:inherit;font-size:13px}
.ai-file-list{display:flex;flex-direction:column;gap:8px;max-height:calc(100vh - 360px);min-height:240px;overflow:auto}
.ai-drive-filters{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}.ai-file-btn.on{background:#2a3a5c;border-color:#4b6aa8;color:#fff}
.ai-file-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 14px;background:#0a0e16;border:1px solid #1e2638;border-radius:10px;transition:all .15s}
.ai-file-item:hover{background:#131a29;border-color:#33415c}
.ai-file-info{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
.ai-file-icon{font-size:20px;flex-shrink:0}
.ai-file-text{min-width:0;overflow:hidden}
.ai-file-name{font-size:13px;font-weight:600;color:#e2e8f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ai-file-meta{font-size:11px;color:#8892b0;margin-top:2px}
.ai-file-actions{display:flex;gap:6px;flex-shrink:0}
.ai-file-btn{background:#182133;border:1px solid #2a374f;color:#cbd5e1;font-size:11.5px;padding:5px 10px;border-radius:6px;cursor:pointer;transition:all .15s}
.ai-file-btn:hover{background:#273550;color:#fff}
.ai-file-btn.primary{background:#2563eb;color:#fff;border-color:#2563eb}
.ai-file-btn.danger{background:rgba(239,68,68,0.1);color:#fca5a5;border-color:rgba(239,68,68,0.3)}
.ai-file-btn.danger:hover{background:#dc2626;color:#fff}

.ai-pair{font-size:12px;line-height:1.6;color:#94a3b8;background:#101522;border:1px solid #232c3f;border-radius:10px;padding:12px}
.ai-pair code{word-break:break-all;user-select:all;color:#38bdf8}

@media(max-width:860px){
 #aiStudio{height:auto;padding-top:8px}
 main.ai-mode>#aiStudio{grid-template-columns:1fr}
 .ai-convs{flex-direction:row;overflow:auto;min-height:0}
 .ai-convs button{flex:0 0 auto;max-width:170px}
 .ai-main{height:calc(100vh - 210px);min-height:450px}
 .ai-workspace.split{grid-template-columns:1fr}
 .ai-preview-column{position:fixed;inset:0;z-index:99;display:none}
 .ai-guide-tip{display:none}
}
/* 2.12.2 galeri kartı: İndir · Önizle · ⋯ · Sil — ek işlemler ⋯ menüsünde, düğmeler aynı hizada */
.ai-card-actions{align-items:center!important;flex-wrap:nowrap!important}
.ai-card-actions .ai-act-load-settings,.ai-card-actions .ai-act-ref,.ai-card-actions .ai-act-video,.ai-card-actions .ai-act-chat{display:none!important}
.ai-card-actions .ai-action-btn{box-sizing:border-box;height:30px!important;min-height:30px;margin:0;vertical-align:middle;line-height:1;opacity:1}
.ai-card-actions .ai-action-btn.primary{flex:1 1 auto!important;display:inline-flex!important;align-items:center;justify-content:center;gap:6px;font-size:11.5px!important;padding:0 10px!important}
.ai-card-actions .ai-action-btn:not(.primary){flex:0 0 30px!important;width:30px!important}
.ai-card-actions .ai-action-btn.danger{margin-left:0!important}
`;document.head.append(css);

 const MODEL_GUIDE={
  'auto':{badge:'Otomatik · önerilen',speed:'',title:'İşe göre en uygun yerel model',desc:'Kod sorularında Kod Asistanı, çeviri isteklerinde Türkçe Çevirmen, diğer her şeyde (sohbet, hikâye, analiz, belge özeti, internet araması) AI PC’nin en güçlü modeli Gemma 4 31B kullanılır. Belirli bir modeli istiyorsanız listeden seçin.'},
  'qwen2.5:3b':{badge:'Hızlı · küçük model',speed:'1-2 sn',title:'Hızlı Sohbet & Günlük Asistan',desc:'Günlük sorular, metin yazma, e-posta taslakları ve hızlı danışma için ultra hızlı ve akıcı model.'},
  'turkce-cevirmen:latest':{badge:'Türkçe · Önerilen',speed:'1-2 sn',title:'Türkçe Sohbet & Çeviri',desc:'Türkçe sohbet, metin yazma ve Türkçe-İngilizce çeviri için hızlı yerel model. Uzun hikâye, senaryo ve storyboard için Gemma 4 31B daha iyidir.'},
  'kod-asistani:latest':{badge:'Uzman Kodlama',speed:'4-8 sn',title:'Kod Asistanı (Qwen3 Coder 30B)',desc:'HTML/CSS/JS, Python ve PHP için yerel kod modeli; Canvas önizlemesiyle birlikte kullanın.'},
  'gemma4:31b':{badge:'Güçlü · uzun metin',speed:'5-15 sn',title:'Hikâye, Senaryo & Storyboard',desc:'AI PC’nin en güçlü yerel modeli: uzun hikâye, senaryo, sahne listesi ve ayrıntılı prompt yazımı. Görsel/video üretimi başlayınca bellekten çıkar, sonra yeniden yüklenir (ilk yanıt biraz gecikebilir).'},
  'gemma3:27b':{badge:'Güçlü · uzun metin',speed:'5-15 sn',title:'Hikâye, Senaryo & Storyboard',desc:'Uzun hikâye, senaryo ve storyboard için güçlü yerel model. Görsel/video üretimi başlayınca bellekten çıkar, sonra yeniden yüklenir.'},
  'gemma3:12b':{badge:'Dengeli',speed:'2-5 sn',title:'Prompt geliştirme & Günlük işler',desc:'Prompt iyileştirme, kısa metin ve fikir üretimi için hızlı ve dengeli yerel model.'},
  'qwen3-coder:30b':{badge:'Uzman Kodlama',speed:'4-8 sn',title:'Yazılım & Web Mimarı (Canvas)',desc:'HTML/CSS/JS web tasarımı, Python ve PHP scriptleri için gelişmiş kodlama modeli.'}
 };

 const LABELS={'auto':'Otomatik · işe göre en uygun model','qwen2.5:3b':'Qwen 2.5 3B · ultra hızlı (1-2 sn)','gemma4:31b':'Gemma 4 31B · uzun hikâye & senaryo','gemma3:27b':'Gemma 3 27B · uzun hikâye & senaryo','gemma3:12b':'Gemma 3 12B · dengeli','turkce-cevirmen:latest':'Türkçe Çevirmen · 1-2 sn','qwen3-coder:30b':'Qwen3 Coder 30B · uzman kod','kod-asistani:latest':'Kod Asistanı · Qwen3 Coder 30B'};
 const cloudList=()=>(state.cloud&&state.cloud.text)||[];
 const allModels=()=>[...state.models,...cloudList().map(c=>c.id)];
 const label=m=>{const c=cloudList().find(x=>x.id===m);if(c)return c.label+' · '+c.model+' (bulut)';return LABELS[m]||m};
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

 let identity='local',state={online:false,models:[],owner:false,paired:null,workspace:[]},convs=[],current=null,busy=null,statusTimer=null;
 let pendingAttachments=[];
 let currentPreviewCode='',currentPreviewLang='html';

 let activeGalleryFilter='all';

 const FILE_SETTINGS_KEY='studio_ai_file_settings_v1';
 function getFileSettings(fn){try{return JSON.parse(localStorage.getItem(FILE_SETTINGS_KEY)||'{}')[fn]||null}catch{return null}}
 function saveFileSettings(fn,meta){try{const m=JSON.parse(localStorage.getItem(FILE_SETTINGS_KEY)||'{}');m[fn]=meta;localStorage.setItem(FILE_SETTINGS_KEY,JSON.stringify(m))}catch{}}


 const storeKey=()=>'studio-ai-v1:'+identity;

 function loadConvs(){try{const d=JSON.parse(localStorage.getItem(storeKey())||'[]');convs=Array.isArray(d)?d:[]}catch{convs=[]}}
 function saveConvs(){convs.sort((a,b)=>b.updated-a.updated);convs=convs.slice(0,40);try{localStorage.setItem(storeKey(),JSON.stringify(convs))}catch{toast('Sohbet kaydedilemedi.')}}
 async function call(route,opts={},q=''){const r=await fetch('/ai-api.php?route='+route+q,{credentials:'same-origin',...opts,headers:{'Content-Type':'application/json',...(opts.headers||{})}});let j={};try{j=await r.json()}catch{}if(!r.ok)throw Error(j.error||('Sunucu hatası ('+r.status+')'));return j}

 function md(src){
  let think='',text=String(src);
  const t=text.match(/^\s*<think>([\s\S]*?)(<\/think>|$)/);
  if(t){think=t[1].trim();text=text.slice(t[0].length);}
  const parts=text.split(/```/);let html='';
  parts.forEach((p,i)=>{
   if(i%2){
    const nl=p.indexOf('\n');const lang=nl>=0?p.slice(0,nl).trim().toLowerCase():'';const code=nl>=0?p.slice(nl+1):p;
    const isHtml=lang==='html'||code.includes('<!DOCTYPE')||code.includes('<html')||lang==='svg';
    let ext='.txt';
    if(lang==='html'||isHtml)ext='.html';
    else if(lang==='python'||lang==='py')ext='.py';
    else if(lang==='javascript'||lang==='js')ext='.js';
    else if(lang==='php')ext='.php';
    else if(lang==='css')ext='.css';
    else if(lang==='json')ext='.json';
    else if(lang==='markdown'||lang==='md')ext='.md';

    html+='<pre data-lang="'+esc(lang)+'"><div class="ai-code-tools"><button type="button" class="ai-copy">'+I('copy',13)+' Kopyala</button>'+(isHtml?'<button type="button" class="ai-preview" title="Canvas içinde canlı önizle">Canlı Önizle</button>':'')+'<button type="button" class="ai-save-disk" data-ext="'+ext+'" title="Doğrudan AI PC StudioAI diskine kaydet">StudioAI Diske Kaydet</button><button type="button" class="ai-dl" data-ext="'+ext+'">İndir ('+ext+')</button></div><code>'+esc(code.replace(/\n$/,''))+'</code></pre>';
   }
   else html+=esc(p).replace(/`([^`\n]+)`/g,'<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g,'<b>$1</b>').replace(/^#{1,4} (.+)$/gm,'<b>$1</b>').replace(/^[-*] (.+)$/gm,'• $1').replace(/\n/g,'<br>');
  });
  return (think?'<details'+(t&&!t[2]?' open':'')+'><summary>Düşünme süreci (tıkla)</summary>'+esc(think).replace(/\n/g,'<br>')+'</details>':'')+html;
 }

 const panel=document.createElement('section');panel.id='aiStudio';panel.innerHTML=`
<div class="ai-side">
  <div class="ai-side-header">
    <h2>${I('logo',17)} AI Studio</h2>
    <span class="ai-pro-badge">PRO 2.14.68</span>
  </div>
  <span class="ai-status off" id="aiStatus"><i></i>Kontrol ediliyor…</span>
  <button class="primary" id="aiNew" type="button" style="display:flex;align-items:center;justify-content:center;gap:6px">${I('plus')} Yeni sohbet</button>
  <div class="ai-convs" id="aiConvs"></div>
  <div class="ai-notes" id="aiNotes" hidden><div class="ai-notes-h"><span>Notlar</span><button type="button" class="ai-note-add" id="aiNoteAdd" style="font-size:12px;min-height:0;padding:4px 10px">+ Not</button></div><div id="aiNoteList" style="display:flex;flex-direction:column;gap:8px"></div></div>
  <div id="aiAdmin"></div>
</div>
<div class="ai-main">
  <div class="ai-nav-tabs">
    <button class="ai-nav-tab active" data-tab="chat" type="button">${I('chat')} Sohbet &amp; Canvas</button>
    <button class="ai-nav-tab" data-tab="image" type="button">${I('image')} Görsel</button>
    <button class="ai-nav-tab" data-tab="video" type="button">${I('video')} Video</button>
    <button class="ai-nav-tab" data-tab="3d" type="button">${I('cube')} 3D</button>
    <button class="ai-nav-tab" data-tab="audio" type="button">${I('mic')} Ses</button>
    <button class="ai-nav-tab" data-tab="story" type="button">${I('book')} Storyboard</button>
    <button class="ai-nav-tab" data-tab="vector" type="button">${I('pen')} Vektör</button>
    <button class="ai-nav-tab" data-tab="design" type="button">${I('type')} Grafik Tasarım</button>
    <button class="ai-nav-tab" data-tab="drive" type="button" hidden style="display:none">${I('search')} Dosya ara</button>
    <button class="ai-nav-tab" data-tab="workspace" type="button">${I('hdd')} Medya Galerisi</button>
  </div>
  <div class="ai-workspace" id="aiWorkspace">
    <div class="ai-chat-column" id="aiChatColumn">
      <div class="ai-top" id="aiChatHeader">
        <select id="aiModel" aria-label="Model"></select>
        <div id="aiGuideBadge" class="ai-guide-badge">Günlük asistan</div>
        <span class="ai-guide-tip" id="aiGuideTip">Metin yazma, fikir danışma ve anlık yanıtlar için ideal.</span>
        <div class="ai-top-actions">
          <button type="button" class="ai-tool-pill" id="aiClearChat" title="Mevcut sohbeti sıfırla">${I('broom',14)} Temizle</button>
          <button type="button" class="ai-tool-pill" id="aiExportMd" title="Sohbeti Markdown olarak indir">${I('download',14)} Dışa aktar</button>
          <button type="button" class="ai-tool-pill" id="aiWebToggle" title="Açıkken sohbet yanıtları Google Arama bağlantılı Gemini’den gelir (güncel bilgi, bulut · ücretli). Kapalıyken seçili yerel model yanıtlar." hidden>${I('search',14)} <span>İnternet: kapalı</span></button>
          <button type="button" class="ai-tool-pill" id="aiToggleCanvas" title="Canlı Önizleme Panelini Aç/Kapat">${I('monitor',14)} Canvas</button>
        </div>
      </div>
      <div class="ai-log" id="aiLog"></div>

      <!-- Görsel ve Animasyon stüdyoları: ai-media-studio.js doldurur -->
      <div class="ai-extra-panel" id="aiImagePanel"></div>
      <div class="ai-extra-panel" id="aiVideoPanel"></div>
      <div class="ai-extra-panel" id="aiStoryPanel"></div>
      <div class="ai-extra-panel" id="aiAudioPanel"></div>
      <div class="ai-extra-panel" id="aiVectorPanel"></div>
      <div class="ai-extra-panel" id="aiDesignPanel"></div>
      <!-- Dosya ara ve analiz et: Google Drive + Online Sunucu + Bilgisayarlar -->
      <div class="ai-extra-panel" id="aiDrivePanel">
        <div class="ai-panel-container">
          <div class="ai-clean-box">
            <h3>${I('search',18)} Dosya ara ve analiz et</h3>
            <p>Google Drive, Online Sunucu ve bağlı bilgisayarlarınızda dosya arayın; belgeyi (PDF, Word, Excel, PowerPoint, metin) sohbete ekleyip özetletin, karşılaştırın ya da soru sorun.</p>
            <div class="ai-search-bar">
              <input type="text" id="aiDriveQuery" placeholder="Dosya adı ya da adın bir kısmı (Enter)…" autocomplete="off">
              <button type="button" class="primary" id="aiDriveSearchBtn">${I('search',14)} Ara</button>
            </div>
            <div class="ai-drive-filters" id="aiDriveFilters"></div>
            <div id="aiDriveStatus" style="font-size:12px;color:#94a3b8;margin:8px 0 12px"></div>
            <div class="ai-file-list" id="aiDriveList">
              <div style="text-align:center;padding:30px;color:#64748b;font-size:13px">Aramak için bir kelime yazıp Enter’a basın. Sonuçtaki belgeyi “Sohbete ekle” ile yapay zekâya okutabilirsiniz.</div>
            </div>
          </div>
        </div>
      </div>

      <!-- StudioAI YEREL MEDYA GALERİSİ (Sıfır Tıklama Canlı Vitrin) -->
      <div class="ai-extra-panel" id="aiWorkspacePanel">
        <div class="ai-panel-container" style="max-width:1100px">
          <div class="ai-clean-box">
            <div class="ai-clean-header">
              <div>
                <h3>${I('hdd',18)} StudioAI Medya Galerisi</h3>
                <p>AI PC’nin StudioAI diskinde (/Volumes/StudioAI) üretilen görseller, videolar ve 3D modeller.</p>
              </div>
              <div style="display:flex;gap:8px;align-items:center">
                <span id="aiWorkspaceCount" style="font-size:12px;color:#94a3b8">Yükleniyor…</span>
                <button type="button" class="ai-tool-pill" id="aiWorkspaceRefresh">${I('refresh',14)} Yenile</button>
              </div>
            </div>

            <!-- Kolay Filtreleme Butonları -->
            <div class="ai-gallery-filter" id="aiGalleryFilter">
              <button type="button" class="ai-filter-chip active" data-filter="all">${I('grid',14)} Tümü</button>
              <button type="button" class="ai-filter-chip" data-filter="image">${I('image',14)} Görseller</button>
              <button type="button" class="ai-filter-chip" data-filter="video">${I('video',14)} Videolar</button>
              <button type="button" class="ai-filter-chip" data-filter="3d">${I('cube',14)} 3D</button>
              <button type="button" class="ai-filter-chip" data-filter="audio">${I('wave',14)} Ses</button>
              <button type="button" class="ai-filter-chip" data-filter="fav">${I('star',14)} ♥ Favoriler</button>
              <button type="button" class="ai-filter-chip" data-filter="other">${I('folder',14)} Diğer</button>
            </div>
            <div class="ai-gal-hint">Sürükleyerek veya <kbd>Ctrl</kbd>/<kbd>Shift</kbd>+tık ile çoklu seçim · <kbd>Ctrl</kbd>+<kbd>A</kbd> tümü · <kbd>Delete</kbd> sil · <kbd>Esc</kbd> seçimi kaldır · <kbd>Enter</kbd> önizle</div>
            <div class="ai-sel-bar" id="aiSelBar" style="display:none"></div>

            <div class="ai-gallery-grid" id="aiGalleryGrid"></div>
          </div>
        </div>
      </div>

      <!-- 3D Stüdyosu: ai-media-studio.js doldurur -->
      <div class="ai-extra-panel" id="ai3dPanel"></div>

      <form class="ai-compose" id="aiForm">
        <div class="ai-attachments" id="aiAttachments"></div>
        <div class="ai-compose-row">
          <button class="ai-icon-btn" id="aiAttachBtn" type="button" title="Bilgisayardan Dosya Ekle">${I('paperclip',17)}</button>
          <button class="ai-icon-btn" id="aiDriveQuickBtn" type="button" title="Drive, Online Sunucu veya bilgisayarlarınızdan belge bul ve ekle" >${I('search',16)} Dosya bul</button>
          <input type="file" id="aiAttachInput" multiple style="display:none">
          <textarea id="aiInput" rows="1" placeholder="Mesajını yaz… (Enter gönderir, Shift+Enter yeni satır)" maxlength="32000"></textarea>
          <button class="primary" id="aiSend" type="submit">Gönder</button>
        </div>
      </form>
    </div>

    <!-- Canvas Live Preview Pane -->
    <div class="ai-preview-column" id="aiPreviewColumn">
      <div class="ai-preview-header">
        <div class="ai-preview-title">${I('monitor',15)} Canvas önizleme</div>
        <div class="ai-preview-controls">
          <button type="button" class="ai-prev-btn active" id="aiPrevDesktop">${I('monitor',14)} Masaüstü</button>
          <button type="button" class="ai-prev-btn" id="aiPrevTablet">${I('tablet',14)} Tablet</button>
          <button type="button" class="ai-prev-btn" id="aiPrevMobile">${I('phone',14)} Mobil</button>
          <button type="button" class="ai-prev-btn" id="aiPrevTheme" title="Tuval Koyu/Açık Mod">${I('contrast',14)}</button>
          <button type="button" class="ai-prev-btn" id="aiPrevReload" title="Yenile">${I('refresh',14)}</button>
          <button type="button" class="ai-prev-btn" id="aiPrevTab" title="Yeni Sekmede Tam Ekran Aç">${I('external',14)}</button>
          <button type="button" class="ai-prev-btn" id="aiPrevClose" title="Kapat">${I('x',14)}</button>
        </div>
      </div>
      <div class="ai-preview-frame-wrap" id="aiPrevFrameWrap">
        <iframe id="aiPreviewFrame" sandbox="allow-scripts allow-modals allow-forms"></iframe>
      </div>
      <div class="ai-preview-footer">
        <button type="button" class="primary" id="aiPrevDownload">${I('download',14)} HTML indir</button>
        <button type="button" id="aiPrevSaveLocal">${I('hdd',14)} StudioAI'e kaydet</button>
        <button type="button" id="aiPrevCopyCode">${I('copy',14)} Kodu kopyala</button>
      </div>
    </div>
  </div>
</div>

<!-- Fullscreen Lightbox Modal -->
<div class="ai-lightbox" id="aiLightbox">
  <div class="ai-lightbox-content">
    <button class="ai-lightbox-close" id="aiLightboxClose" title="Kapat">${I('x',16)}</button>
    <img id="aiLightboxImg" src="" alt="">
    <div id="aiLightboxCaption" style="margin-top:10px;color:#cbd5e1;font-size:13px;text-align:center"></div>
    <button type="button" id="aiLightboxCont" class="ai-action-btn primary" style="display:none;margin-top:10px;padding:8px 14px;gap:6px;align-items:center">${I('arrowRight',14)} Son kareden devam et</button>
  </div>
</div>
`;
 document.querySelector('main').append(panel);
 const $a=id=>document.getElementById(id);

 const nav=document.createElement('button');nav.type='button';nav.id='aiNav';nav.innerHTML=svgIcon('logo')+'<span>AI Studio</span>';
 const sources=document.getElementById('sources');sources.after(nav);nav.style.cssText='margin-top:6px';
 function enter(){try{sessionStorage.setItem('sd-ai-open','1')}catch{}document.querySelector('main').classList.add('ai-mode');document.querySelectorAll('#sources button').forEach(b=>b.classList.remove('active'));nav.classList.add('active');refreshStatus();clearInterval(statusTimer);statusTimer=setInterval(refreshStatus,15000);renderConvs();renderLog();setTimeout(()=>$a('aiInput').focus(),50)}
 function leave(){try{sessionStorage.removeItem('sd-ai-open')}catch{}document.querySelector('main').classList.remove('ai-mode');nav.classList.remove('active');clearInterval(statusTimer)}
 nav.onclick=enter;
 sources.addEventListener('click',e=>{if(e.target.closest('button'))leave()},true);

 // Notlar: sohbet dışındaki sekmelerde sol panel not defteridir (tarif, renk kodu, fikir…); yalnız bu tarayıcıda saklanır.
 { const NK='sd-ai-notes';let notes=[];try{notes=JSON.parse(localStorage.getItem(NK)||'[]')}catch{}if(!Array.isArray(notes))notes=[];
  const save=()=>{try{localStorage.setItem(NK,JSON.stringify(notes))}catch{}};
  const draw=()=>{const L=$a('aiNoteList');L.innerHTML='';if(!notes.length)notes.push({id:Math.random().toString(36).slice(2),t:''});
   for(const n of notes){const d=document.createElement('div');d.className='ai-note';
    d.innerHTML='<textarea placeholder="Notunuzu yazın…" spellcheck="false"></textarea><div class="ai-note-bar"><button type="button" data-a="copy">Kopyala</button><button type="button" class="del" data-a="del">Sil</button></div>';
    const ta=d.querySelector('textarea');ta.value=n.t;ta.oninput=()=>{n.t=ta.value;save()};
    d.querySelector('[data-a=copy]').onclick=async e=>{try{await navigator.clipboard.writeText(ta.value);e.target.textContent='Kopyalandı';setTimeout(()=>e.target.textContent='Kopyala',1200)}catch{ta.select();document.execCommand('copy')}};
    d.querySelector('[data-a=del]').onclick=()=>{notes=notes.filter(x=>x!==n);save();draw()};
    L.append(d)}};
  $a('aiNoteAdd').onclick=()=>{notes.unshift({id:Math.random().toString(36).slice(2),t:''});save();draw();$a('aiNoteList').querySelector('textarea')?.focus()};
  draw(); }
 // Mode tab switching
 document.querySelectorAll('.ai-nav-tab').forEach(tab=>{
  tab.onclick=()=>{
   document.querySelectorAll('.ai-nav-tab').forEach(t=>t.classList.remove('active'));
   tab.classList.add('active');
   const t=tab.dataset.tab;try{sessionStorage.setItem('sd-ai-tab',t)}catch{}
   $a('aiChatHeader').style.display=t==='chat'?'flex':'none';
   $a('aiNew').style.display=t==='chat'?'flex':'none';$a('aiConvs').style.display=t==='chat'?'':'none';$a('aiNotes').hidden=t==='chat';
   $a('aiLog').style.display=t==='chat'?'flex':'none';
   $a('aiForm').style.display=t==='chat'?'flex':'none';
   $a('aiImagePanel').classList.toggle('active',t==='image');
   $a('aiVideoPanel').classList.toggle('active',t==='video');
   $a('ai3dPanel').classList.toggle('active',t==='3d');
   $a('aiStoryPanel').classList.toggle('active',t==='story');
   $a('aiAudioPanel')?.classList.toggle('active',t==='audio');
   $a('aiVectorPanel')?.classList.toggle('active',t==='vector');
   $a('aiDesignPanel')?.classList.toggle('active',t==='design');
   $a('aiDrivePanel').classList.toggle('active',t==='drive');
   $a('aiWorkspacePanel').classList.toggle('active',t==='workspace');
   if(t==='workspace'){refreshStatus();renderWorkspaceGallery();loadCloudMedia();}
   if(t==='workspace')renderWorkspaceGallery();
   if(t!=='chat')closePreview();
  };
 });

 function updateModelGuide(){
  const m=$a('aiModel').value;const cm=cloudList().find(x=>x.id===m);const g=cm?{badge:'Bulut · '+cm.label,title:cm.model,desc:'Uzun metin, hikâye, senaryo ve storyboard için en güçlü seçenek. AI PC kapalıyken de çalışır; API kredinizden harcar.'}:{...(MODEL_GUIDE[m]||{badge:'Model Hazır',title:m,desc:'Yerel model.'})};if(!cm&&/[:\-](0\.5|1|1\.5|2|3|4)b\b/i.test(m))g.desc+=' Not: küçük bir model; uzun hikâye, senaryo ve storyboard yazarken aynı cümleleri tekrar edebilir. Bu işler için bulut modelini (Claude/Gemini/ChatGPT) seçin.';
  $a('aiGuideBadge').innerHTML='<b>'+esc(g.badge)+'</b> · '+esc(g.title);
  $a('aiGuideTip').textContent=g.desc;
 }
 let webPref=(()=>{try{return localStorage.getItem('studio-ai-web')==='1'}catch{return false}})();
 $a('aiWebToggle').onclick=()=>{webPref=!webOn();try{localStorage.setItem('studio-ai-web',webPref?'1':'0')}catch{}paintWeb();toast(webOn()?(String($a('aiModel').value).startsWith('cloud:')?'İnternette ara açık: yanıtlar Google Arama bağlantılı Gemini ile verilecek.':(cloudList().some(c=>c.provider==='gemini')?'İnternette ara açık: soru Google’da aranacak, yanıtı yerel model kaynaklarıyla yazacak.':'İnternette ara açık (yedek arama). Google araması için Bulut API ayarlarına Gemini anahtarı ekleyin.')):'İnternette ara kapalı.')};
 $a('aiModel').addEventListener('change',()=>{updateModelGuide();updateSend();paintWeb();localStorage.setItem('studio-ai-model',$a('aiModel').value)});

 // Yerel modellerde öncelik: Türkçe çevirmen ve büyük genel modeller önce; küçük Qwen 2.5 3B en sonda.
 const MODEL_RANK=['gemma4:31b','gemma3:27b','qwen3:32b','qwen3:14b','gemma3:12b','qwen3:8b','qwen2.5:14b','qwen2.5:7b','gemma3:4b','turkce-cevirmen'];
 function rankModel(m){const i=MODEL_RANK.findIndex(k=>m.startsWith(k));return i<0?(/qwen2\.5:3b/.test(m)?99:50):i}
 function preferredLocal(){return [...(state.models||[])].sort((a,b)=>rankModel(a)-rankModel(b))[0]||''}
 // Eski sürümlerin kendiliğinden kaydettiği qwen2.5:3b seçimi bir kez bırakılır.
 // Otomatik: içeriğe göre yerel model (kod → Kod Asistanı, çeviri → Türkçe Çevirmen, diğerleri → en güçlü genel model).
 function autoModel(text){
  const ms=state.models||[],pick=(...n)=>n.map(k=>ms.find(m=>m.startsWith(k))).find(Boolean);
  const t=String(text||'');
  if(/```|<\/?(html|div|script|style)\b|\b(html|css|javascript|typescript|python|php|sql|regex|json|kod(u|unu|da)?|script|fonksiyon|hata ayıkla|debug)\b/i.test(t))return pick('kod-asistani','qwen3-coder')||pick('gemma4:31b','gemma3:27b')||preferredLocal();
  if(t.length<4000&&/(çevir|tercüme|translate|ingilizce(ye|si|ye çevir)|türkçe(ye|si))/i.test(t))return pick('turkce-cevirmen')||pick('gemma4:31b','gemma3:27b')||preferredLocal();
  return pick('gemma4:31b','gemma3:27b','qwen3:32b','qwen3:14b','gemma3:12b')||preferredLocal();
 }
 function storedModel(){let m='';try{m=localStorage.getItem('studio-ai-model')||'';if(!localStorage.getItem('studio-ai-model-v2')){localStorage.setItem('studio-ai-model-v2','1');if(/qwen2\.5:3b/.test(m)){localStorage.removeItem('studio-ai-model');m=''}}
  // 2.12.2: yerel model seçimleri bir kez “Otomatik”e geçer (bulut seçimi korunur).
  if(!localStorage.getItem('studio-ai-model-v3')){localStorage.setItem('studio-ai-model-v3','1');if(m&&!m.startsWith('cloud:')){m='auto';localStorage.setItem('studio-ai-model','auto')}}}catch{}return m}
 let wsKeep={sig:'',list:null};
 function healthText(){const h=String(state.caps?.health||'');if(!h)return'';const m=Object.fromEntries(h.split('|').map(x=>x.split('=')));const up=+m.up||0;return 'ajan '+(state.caps.agent||'?')+' · ComfyUI '+(state.caps.comfy?'açık':'KAPALI')+(m.disk>=0?' · disk '+(m.disk>=1000?(m.disk/1000).toFixed(1)+' TB':m.disk+' GB')+' boş':'')+' · '+(up>=60?Math.floor(up/60)+' sa '+(up%60)+' dk':up+' dk')+'dır açık · son 1 saatte '+(+m.err||0)+' hata'}
 async function refreshStatus(){
  try{const st=await call('status',{},wsKeep.sig?'&ws='+wsKeep.sig:'');if(st.wsSame&&wsKeep.list)st.workspace=wsKeep.list;else if(Array.isArray(st.workspace)&&st.wsSig)wsKeep={sig:st.wsSig,list:st.workspace};if(!Array.isArray(st.workspace))st.workspace=[];state=st}catch(e){state={online:false,models:[],owner:false,paired:null,workspace:[],error:e.message}}
  const s=$a('aiStatus');s.className='ai-status '+(state.online?'on':'off');s.title=state.online?healthText():'';s.innerHTML='<i></i>'+(state.online?'AI PC · '+state.models.length+' model':'AI PC çevrimdışı')+(cloudList().length?' · Bulut: '+cloudList().map(c=>c.label).join(', '):'');
  // 2.18.12: sohbetin varsayılanı Claude (anahtar ayarlıysa). Bir kez uygulanır; sonra kullanıcının seçimi kalıcıdır.
  const claude=cloudList().find(c=>c.provider==='anthropic');
  const sel=$a('aiModel');let keep=sel.value||current?.model||storedModel()||claude?.id||(state.models.length?'auto':cloudList()[0]?.id)||'';
  try{if(claude&&!localStorage.getItem('studio-ai-model-v4')){localStorage.setItem('studio-ai-model-v4','1');localStorage.setItem('studio-ai-model',claude.id);keep=claude.id}}catch{}
  const sorted=[...state.models].sort((a,b)=>rankModel(a)-rankModel(b));
  const local=(sorted.length?'<option value="auto">'+esc(label('auto'))+'</option>':'')+sorted.map(m=>'<option value="'+esc(m)+'">'+esc(label(m))+'</option>').join('');
  const cloud=cloudList().map(c=>'<option value="'+esc(c.id)+'">'+esc(label(c.id))+'</option>').join('');
  sel.innerHTML=(local||cloud)?(cloud?'<optgroup label="Bulut (API)">'+cloud+'</optgroup>':'')+(local?'<optgroup label="AI PC (yerel)">'+local+'</optgroup>':''):'<option value="">Model yok</option>';
  if(allModels().includes(keep)||(keep==='auto'&&state.models.length))sel.value=keep;
  updateModelGuide();renderAdmin();paintUpdates();updateSend();paintWeb();
  if($a('aiWorkspacePanel').classList.contains('active')){renderWorkspaceGallery();loadCloudMedia();}
  window.dispatchEvent(new CustomEvent('studio-ai-status',{detail:state}));
 }

 // Model güncelleme bildirimi (yalnız site sahibi): ajan haftada bir bakar; kapatılan sürüm bir daha gösterilmez. Güncellemeyi Claude yapar.
 function paintUpdates(){
  const main=document.querySelector('.ai-main');if(!main)return;
  let bar=$a('aiUpdBar');
  if(!bar){bar=document.createElement('div');bar.id='aiUpdBar';bar.style.cssText='display:none;align-items:center;gap:10px;justify-content:space-between;padding:9px 14px;background:rgba(251,191,36,.10);border-bottom:1px solid rgba(251,191,36,.3);color:#fcd34d;font-size:12.5px;line-height:1.5';main.insertBefore(bar,main.firstChild)}
  let dis=[];try{dis=JSON.parse(localStorage.getItem('sd-upd-dis')||'[]')}catch{}
  const items=state.owner?String(state.caps?.updates||'').split('|').filter(Boolean).filter(k=>!dis.includes(k)):[];
  if(!items.length){bar.style.display='none';return}
  bar.innerHTML='<span>'+I('download',14)+' <b>Model güncellemesi var:</b> '+items.map(k=>esc(k.split(':')[0].replace(/-/g,' '))).join(', ')+'. Güncellemek için Claude’a “modelleri güncelle” deyin.</span><button type="button" id="aiUpdX" class="ai-tool-pill" style="flex:none">Kapat</button>';
  bar.style.display='flex';
  $a('aiUpdX').onclick=()=>{try{localStorage.setItem('sd-upd-dis',JSON.stringify([...new Set([...dis,...items])]))}catch{}bar.style.display='none'};
 }
 // 2.18.14 Kullanım kutusu (yalnız yönetici): bu ayın ücretli / hesap kredili işleri, kalan kredi, uyarı sınırı.
 let usageCache={t:0,d:null};const usageWarned=new Set();
 const USAGE_LABEL={anthropic:'Claude',gemini:'Gemini',openai:'ChatGPT',hfcli:'Higgsfield (hesabım)',tvmcp:'TopView (hesabım)',higgsfield:'Higgsfield API',veo:'Veo',magnific:'Magnific','enhance-prompt':'Tarif geliştirme (bulut)'};
 const BAL_KEY={hfcli:'hf',tvmcp:'tv'};
 const kfmt=n=>n>=1e6?(n/1e6).toFixed(1)+' M':n>=1000?(n/1000).toFixed(1)+' B':String(n);
 async function loadUsage(force){if(!state.owner)return;if(force||Date.now()-usageCache.t>60000){try{usageCache={t:Date.now(),d:await call('usage')}}catch{usageCache.t=Date.now()}}paintUsage()}
 function paintUsage(){
  const box=$a('aiAdmin'),d=usageCache.d;if(!box||!d||!state.owner)return;
  let el=document.getElementById('aiUsageBox');if(!el){el=document.createElement('div');el.id='aiUsageBox';el.className='ai-pair';el.style.marginBottom='8px';box.prepend(el)}
  if(el.contains(document.activeElement))return;
  const u=d.usage||{},lim=d.limits||{},bal=d.balance||{};const keys=[...new Set([...Object.keys(u),...Object.keys(BAL_KEY).filter(k=>bal[BAL_KEY[k]]!==undefined)])];
  const rows=keys.map(k=>{const e=u[k]||{jobs:0,credits:0,in:0,out:0};const byCredit=e.credits>0||k==='tvmcp';const used=byCredit?e.credits:e.jobs;const L=+lim[k]||0;const over=L>0&&used>=L;
   if(over&&!usageWarned.has(d.month+k)){usageWarned.add(d.month+k);toast((USAGE_LABEL[k]||k)+': bu ayki sınır aşıldı ('+used+' / '+L+(byCredit?' kredi':' iş')+').')}
   const parts=[e.jobs+' iş'];if(e.credits>0)parts.push(e.credits+' kredi');if(e.in||e.out)parts.push(kfmt(e.in)+' giriş / '+kfmt(e.out)+' çıkış belirteç');const b=bal[BAL_KEY[k]];if(b!==undefined)parts.push('kalan '+b+' kredi');
   return '<div style="display:flex;gap:6px;align-items:center;margin-top:4px'+(over?';color:#e5484d;font-weight:600':'')+'"><span style="flex:1;min-width:0">'+esc(USAGE_LABEL[k]||k)+' · '+esc(parts.join(' · '))+'</span><input type="number" min="0" step="any" data-k="'+esc(k)+'" value="'+(L||'')+'" placeholder="sınır" title="Aylık uyarı sınırı ('+(byCredit?'kredi':'iş sayısı')+'). Aşılınca yalnız uyarır, engellemez." style="width:64px;min-height:0;padding:2px 4px;font-size:11.5px"></div>'}).join('');
  el.innerHTML='<b>Bu ay kullanım ('+esc(d.month)+')</b>'+(rows||'<div style="margin-top:4px">Henüz ücretli iş yok.</div>');
  el.querySelectorAll('input[data-k]').forEach(i=>i.onchange=async()=>{const limits={};el.querySelectorAll('input[data-k]').forEach(x=>{if(+x.value>0)limits[x.dataset.k]=+x.value});try{usageCache={t:Date.now(),d:await call('usage',{method:'POST',body:JSON.stringify({limits})})};i.blur();paintUsage()}catch(e){toast(e.message)}});
 }
 function renderAdmin(){
  const box=$a('aiAdmin');if(!state.owner){box.innerHTML='';return}
  box.innerHTML='<div class="ai-pair" style="margin-bottom:8px">'+I('cloud',14)+' Bulut yapay zekâ: '+(cloudList().length?esc(cloudList().map(c=>c.label).join(', ')):'ayarlı değil')+'<br><button type="button" id="aiCloudBtn" style="margin-top:8px;font-size:12px;min-height:0;padding:6px 10px">Bulut API ayarları</button></div><div class="ai-pair">'+(state.paired?'AI PC eşleştirildi.':'Henüz bir AI PC eşleştirilmedi.')+'<br><button type="button" id="aiPairBtn" style="margin-top:8px;font-size:12px;min-height:0;padding:6px 10px">'+(state.paired?'Anahtarı yenile':'Bilgisayar eşleştir')+'</button>'+(state.paired?' <button type="button" id="aiUnpairBtn" style="font-size:12px;min-height:0;padding:6px 10px">Kaldır</button>':'')+'</div>';
  if(state.online&&healthText()){const d=document.createElement('div');d.className='ai-pair';d.style.marginBottom='8px';d.textContent='AI PC sağlığı: '+healthText();box.prepend(d)}
  $a('aiPairBtn').onclick=async()=>{const ok=await ask(state.paired?'Yeni anahtar üretilirse eski anahtarla çalışan bilgisayar bağlantısı kesilir. Devam edilsin mi?':'AI PC için tek kullanımlık gösterilecek bir anahtar üretilsin mi?');if(!ok)return;try{const r=await call('pair',{method:'POST',body:'{}'});box.innerHTML='<div class="ai-pair"><b>Anahtar (yalnızca bir kez gösterilir):</b><br><code>'+esc(r.key)+'</code><br><button type="button" id="aiKeyCopy" style="margin-top:8px;font-size:12px;min-height:0;padding:6px 10px">Kopyala</button><br>AI PC terminalinde kurulum betiğini çalıştırıp bu anahtarı yapıştırın.</div>';$a('aiKeyCopy').onclick=()=>navigator.clipboard.writeText(r.key).then(()=>toast('Anahtar kopyalandı'));state.paired=true}catch(e){toast(e.message)}};
  $a('aiCloudBtn').onclick=()=>window.AIMediaStudio?.openCloudSettings?.();
  loadUsage();
  const un=$a('aiUnpairBtn');if(un)un.onclick=async()=>{if(!await ask('Eşleştirme kaldırılsın mı? AI PC bağlantısı hemen kesilir.'))return;try{await call('unpair',{method:'POST',body:'{}'});refreshStatus()}catch(e){toast(e.message)}};
 }
 async function ask(text){return window.studioConfirm?await window.studioConfirm(text):confirm(text)}

 function renderConvs(){
  const box=$a('aiConvs');box.innerHTML='';
  for(const c of convs){
   const b=document.createElement('button');b.type='button';b.className=c.id===current?.id?'active':'';b.title=c.title;
   b.innerHTML='<span>'+esc(c.title||'Yeni sohbet')+'</span><b title="Sil">✕</b>';
   b.onclick=e=>{
    if(e.target.tagName==='B'){e.stopPropagation();remove(c.id);return}
    if(busy)return toast('Yanıt tamamlanınca sohbet değiştirilebilir.');
    current=c;if(allModels().includes(c.model)||(c.model==='auto'&&state.models.length))$a('aiModel').value=c.model;updateModelGuide();renderConvs();renderLog();
   };
   box.append(b);
  }
 }
 async function remove(id){
  if(busy&&current?.id===id)return toast('Yanıt sürerken silinemez.');
  if(!await ask('Bu sohbet tarayıcıdan silinsin mi?'))return;
  convs=convs.filter(c=>c.id!==id);if(current?.id===id)current=null;saveConvs();renderConvs();renderLog();
 }

 function renderLog(){
  const log=$a('aiLog');log.innerHTML='';
  if(!current||!current.messages.length){
   log.innerHTML=`
    <div class="ai-hero">
      <div class="ai-hero-icon">${I('logo',30)}</div>
      <h3>Bugün ne inşa etmek istiyorsunuz?</h3>
      <p>Yerel modeller AI PC’de, Claude · ChatGPT · Gemini bulutta çalışır. Dosyalarınız Google Drive ve StudioAI diskiyle entegredir.</p>
      <div class="ai-hero-grid">${[
        ['prompt','monitor','Web sitesi ve arayüz','HTML/CSS/JS kodlarını Canlı Canvas üzerinde anında test edin ve indirin.','Bana modern, karanlık modlu, şık ve responsive bir portfolyo / ajans web sayfası tasarla (HTML, CSS ve JS tek dosyada olsun).'],
        ['image','image','Görsel Stüdyosu','Metinden görsel, portre benzetme, kadro, fotomontaj, düzenleme, arka plan silme ve 4K büyütme.'],
        ['video','video','Animasyon ve video','Görseli canlandırın, başlangıç → bitiş kurun ya da metinden sesli kısa sahne üretin.'],
        ['story','book','Storyboard','Konudan hikâye, karakter kartları ve sahneler; hepsi aynı stille görsele ve videoya.'],
        ['3d','cube','3D Stüdyosu','Fotoğraftan dokulu 3D model; kendi modelinizi açıp istediğiniz açıdan PNG alın.'],
        ['audio','mic','Ses Stüdyosu','Türkçe seslendirme, izinli ses klonlama ve videolardan altyazı (SRT).'],
        ['vector','pen','Vektör','Görseli otomatik olarak SVG, PDF, EPS, DXF vektöre çevirin: renkli, çizgisel, siluet ya da lazer kesim konturu.'],
        ['design','type','Grafik Tasarım','Başlık, slogan, tarih gibi yazılarla afiş kurun; arka plan ve konu seçin, yazılar dahil tümü vektör çıkar.'],
        ['workspace','hdd','StudioAI Medya Galerisi','Üretilen tüm görsel, video, ses ve 3D dosyaları tek yerde inceleyin.']
       ].map(([a,ic,t,d,pr])=>`<div class="ai-hero-card" ${a==='prompt'?`data-prompt="${esc(pr)}"`:`data-action="${a}"`}><div class="ai-hero-card-title">${I(ic)} ${t}</div><div class="ai-hero-card-desc">${d}</div></div>`).join('')}
      </div>
    </div>
   `;
   log.querySelectorAll('.ai-hero-card').forEach(card=>{
    card.onclick=()=>{
     if(card.dataset.action){document.querySelector(`.ai-nav-tab[data-tab="${card.dataset.action}"]`).click();return}
     if(card.dataset.prompt){$a('aiInput').value=card.dataset.prompt;$a('aiInput').focus()}
    };
   });
   return;
  }
  current.messages.forEach((m,i)=>log.append(bubble(m,i===current.messages.length-1&&busy)));
  log.scrollTop=log.scrollHeight;
 }

 function bubble(m,streaming){
  const d=document.createElement('div');d.className='ai-msg '+m.role;
  if(m.role==='user')d.textContent=m.content;
  else{
   d.innerHTML='<div class="ai-who"><span>'+esc(label(m.model||''))+'</span></div><div class="ai-body'+(streaming?' ai-cursor':'')+'">'+md(m.content)+(m.error?'<div class="ai-err">'+esc(m.error)+'</div>':'')+'</div>';
  }
  return d;
 }

 // Live Preview (Canvas)
 function showPreview(code,lang='html'){
  currentPreviewCode=code;currentPreviewLang=lang;
  $a('aiPreviewFrame').srcdoc=code;
  $a('aiWorkspace').classList.add('split');
  $a('aiPreviewColumn').style.display='flex';
 }
 function closePreview(){
  $a('aiWorkspace').classList.remove('split');
  $a('aiPreviewColumn').style.display='none';
 }
 $a('aiToggleCanvas').onclick=()=>{
  if($a('aiPreviewColumn').style.display==='flex')closePreview();
  else if(currentPreviewCode)showPreview(currentPreviewCode);
  else toast('Henüz önizlenecek bir HTML kodu yok.');
 };
 $a('aiPrevClose').onclick=closePreview;
 $a('aiPrevReload').onclick=()=>{if(currentPreviewCode)$a('aiPreviewFrame').srcdoc=currentPreviewCode};
 $a('aiPrevDesktop').onclick=()=>{
  $a('aiPrevDesktop').classList.add('active');$a('aiPrevTablet').classList.remove('active');$a('aiPrevMobile').classList.remove('active');
  $a('aiPrevFrameWrap').className='ai-preview-frame-wrap';
 };
 $a('aiPrevTablet').onclick=()=>{
  $a('aiPrevTablet').classList.add('active');$a('aiPrevDesktop').classList.remove('active');$a('aiPrevMobile').classList.remove('active');
  $a('aiPrevFrameWrap').className='ai-preview-frame-wrap tablet';
 };
 $a('aiPrevMobile').onclick=()=>{
  $a('aiPrevMobile').classList.add('active');$a('aiPrevDesktop').classList.remove('active');$a('aiPrevTablet').classList.remove('active');
  $a('aiPrevFrameWrap').className='ai-preview-frame-wrap mobile';
 };
 $a('aiPrevTheme').onclick=()=>$a('aiPrevFrameWrap').classList.toggle('dark-canvas');
 $a('aiPrevTab').onclick=()=>{
  if(!currentPreviewCode)return;
  const w=window.open('about:blank','_blank');if(!w)return;w.document.title='Canvas';w.document.body.style.margin='0';
  // about:blank site kökenini taşır: kod burada da oturuma erişemeyen kum havuzunda çalışır.
  const f=w.document.createElement('iframe');f.setAttribute('sandbox','allow-scripts allow-modals allow-forms');f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff';f.srcdoc=currentPreviewCode;w.document.body.append(f);
 };
 $a('aiPrevCopyCode').onclick=()=>navigator.clipboard.writeText(currentPreviewCode).then(()=>toast('Kod panoya kopyalandı'));
 $a('aiPrevDownload').onclick=()=>{
  const blob=new Blob([currentPreviewCode],{type:'text/html;charset=utf-8'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='Studio-Canvas-'+Date.now()+'.html';a.click();
  toast('HTML indirildi');
 };

 async function saveToLocal(content,filename,path=''){
  toast('AI PC StudioAI diskine kaydediliyor…');
  try{
   const r=await call('save-local',{method:'POST',body:JSON.stringify({content,filename,path})});
   let fails=0;
   while(true){
    await new Promise(res=>setTimeout(res,400));
    try{
     const p=await call('poll',{},'&id='+r.id+'&offset=0');
     if(p.status==='done'){toast('AI PC StudioAI diskine kaydedildi:\n'+filename);refreshStatus();return}
     if(p.status==='error'){toast('Kaydedilemedi: '+(p.error||'Hata'));return}
    }catch{if(++fails>6)return}
   }
  }catch(e){toast(e.message)}
 }
 $a('aiPrevSaveLocal').onclick=()=>{if(currentPreviewCode)saveToLocal(currentPreviewCode,'Studio-Canvas-'+Date.now()+'.html')};

 $a('aiClearChat').onclick=async()=>{
  if(!current||!current.messages.length)return;
  if(!await ask('Bu sohbetteki tüm mesajlar temizlensin mi?'))return;
  current.messages=[];saveConvs();renderLog();closePreview();toast('Sohbet temizlendi');
 };
 $a('aiExportMd').onclick=()=>{
  if(!current||!current.messages.length)return toast('Dışa aktarılacak mesaj yok.');
  let mdText='# StudioDrive AI Studio - Sohbet Kaydı ('+new Date().toLocaleDateString('tr-TR')+')\n\n';
  current.messages.forEach(m=>{
   mdText+='### '+(m.role==='user'?'Kullanıcı':label(m.model||'AI Asistan'))+'\n\n'+m.content+'\n\n---\n\n';
  });
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([mdText],{type:'text/markdown;charset=utf-8'}));
  a.download='Studio-Sohbet-'+Date.now()+'.md';a.click();
  toast('Sohbet Markdown olarak indirildi (.md)');
 };

 // Code block actions in chat
 $a('aiLog').addEventListener('click',e=>{
  const copyBtn=e.target.closest('.ai-copy');
  if(copyBtn){const code=copyBtn.closest('pre').querySelector('code').textContent;navigator.clipboard.writeText(code).then(()=>{copyBtn.textContent='Kopyalandı';setTimeout(()=>copyBtn.textContent='Kopyala',1500)});return}
  const prevBtn=e.target.closest('.ai-preview');
  if(prevBtn){const code=prevBtn.closest('pre').querySelector('code').textContent;showPreview(code);return}
  const saveHpBtn=e.target.closest('.ai-save-disk');
  if(saveHpBtn){const code=saveHpBtn.closest('pre').querySelector('code').textContent;const ext=saveHpBtn.dataset.ext||'.txt';saveToLocal(code,'Kod-'+Date.now()+ext);return}
  const dlBtn=e.target.closest('.ai-dl');
  if(dlBtn){
   const code=dlBtn.closest('pre').querySelector('code').textContent;const ext=dlBtn.dataset.ext||'.txt';
   const blob=new Blob([code],{type:'text/plain;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='Studio-Kod-'+Date.now()+ext;a.click();
   toast('Dosya indirildi ('+ext+')');return;
  }
 });

 // File Attachments
 $a('aiAttachBtn').onclick=()=>$a('aiAttachInput').click();
 $a('aiAttachInput').onchange=async e=>{
  const files=e.target.files;if(!files||!files.length)return;
  for(const f of files){
   if(f.size>DOC_MAX){toast(f.name+' çok büyük (en fazla 25 MB).');continue}
   try{const text=await extractDocText(f,f.name);if(!text.trim())throw new Error('boş');pendingAttachments.push({name:f.name,size:f.size,text:text.slice(0,DOC_CHARS)})}catch(e){toast(f.name+': '+(e.message&&e.message!=='boş'?e.message:'metin çıkarılamadı (taranmış PDF ya da görsel olabilir).'))}
  }
  renderAttachments();$a('aiAttachInput').value='';
 };
 function renderAttachments(){
  const box=$a('aiAttachments');box.innerHTML='';
  pendingAttachments.forEach((a,i)=>{
   const pill=document.createElement('span');pill.className='ai-attach-pill';
   pill.innerHTML=''+esc(a.name)+' ('+Math.round(a.size/1024)+' KB · '+Math.round(a.text.length/1000)+'k karakter) <b data-idx="'+i+'" title="Kaldır">✕</b>';
   box.append(pill);
  });
 }
 $a('aiAttachments').addEventListener('click',e=>{
  if(e.target.tagName==='B'){const i=Number(e.target.dataset.idx);pendingAttachments.splice(i,1);renderAttachments()}
 });
 $a('aiDriveQuickBtn').onclick=()=>{
  document.querySelector('.ai-nav-tab[data-tab="drive"]').click();$a('aiDriveQuery').focus();
 };

 // ---------------------------------------------------------------- Belge metni çıkarma (tarayıcıda; dosya sunucuya gönderilmez)
 const DOC_MAX=25*1024*1024,DOC_CHARS=60000;
 const TEXT_EXT=/\.(txt|md|markdown|csv|tsv|json|xml|html?|css|js|mjs|ts|tsx|jsx|py|php|rb|go|java|c|cpp|h|cs|sql|yml|yaml|ini|cfg|log|srt|vtt|rtf|tex|sh|bat|ps1)$/i;
 const DOC_EXT=/\.(pdf|docx|xlsx|pptx|odt|ods|odp)$/i;
 const canRead=n=>TEXT_EXT.test(n)||DOC_EXT.test(n);
 async function unzip(buf,want){
  const v=new DataView(buf),u8=new Uint8Array(buf);let e=-1;
  for(let i=buf.byteLength-22;i>=Math.max(0,buf.byteLength-66000);i--)if(v.getUint32(i,true)===0x06054b50){e=i;break}
  if(e<0)throw new Error('belge açılamadı (bozuk ya da parola korumalı)');
  let p=v.getUint32(e+16,true);const n=v.getUint16(e+10,true),out={},dec=new TextDecoder();
  for(let k=0;k<n;k++){
   const method=v.getUint16(p+10,true),csize=v.getUint32(p+20,true),nl=v.getUint16(p+28,true),xl=v.getUint16(p+30,true),cl=v.getUint16(p+32,true),off=v.getUint32(p+42,true);
   const name=dec.decode(u8.subarray(p+46,p+46+nl));p+=46+nl+xl+cl;
   if(!want(name))continue;
   const lo=off+30+v.getUint16(off+26,true)+v.getUint16(off+28,true),raw=u8.subarray(lo,lo+csize);
   if(method===0)out[name]=dec.decode(raw);
   else if(method===8)out[name]=await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }
  return out;
 }
 const xmlText=(x,br)=>x.replace(br||/<\/(w:p|a:p|text:p|row)>/g,'\n').replace(/<w:tab\/>/g,'\t').replace(/<[^>]+>/g,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&').replace(/\n{3,}/g,'\n\n').trim();
 const natural=(a,b)=>a.localeCompare(b,undefined,{numeric:true});
 async function extractDocText(blob,name){
  if(TEXT_EXT.test(name)){const t=await blob.text();return /\.rtf$/i.test(name)?t.replace(/\\[a-z]+-?\d* ?|[{}]/g,''):t}
  const ext=(name.match(/\.([a-z0-9]+)$/i)||[])[1]?.toLowerCase()||'';
  if(ext==='pdf'){
   let lib;try{lib=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
    if(!lib.GlobalWorkerOptions.workerPort){const w=URL.createObjectURL(new Blob(["import 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';"],{type:'text/javascript'}));lib.GlobalWorkerOptions.workerPort=new Worker(w,{type:'module'})}}
   catch{throw new Error('PDF okuyucu yüklenemedi (internet bağlantısını kontrol edin)')}
   const doc=await lib.getDocument({data:new Uint8Array(await blob.arrayBuffer())}).promise;let out='';
   for(let i=1;i<=Math.min(doc.numPages,200)&&out.length<DOC_CHARS;i++){const c=await (await doc.getPage(i)).getTextContent();out+=`\n--- Sayfa ${i} ---\n`+c.items.map(it=>it.str+(it.hasEOL?'\n':' ')).join('')}
   return out.trim();
  }
  const buf=await blob.arrayBuffer();
  if(ext==='docx'){const f=await unzip(buf,n=>/^word\/(document|footnotes|endnotes)\.xml$/.test(n));return xmlText((f['word/document.xml']||'')+(f['word/footnotes.xml']||''))}
  if(ext==='pptx'){const f=await unzip(buf,n=>/^ppt\/slides\/slide\d+\.xml$/.test(n));return Object.keys(f).sort(natural).map((k,i)=>`--- Slayt ${i+1} ---\n`+xmlText(f[k])).join('\n')}
  if(ext==='xlsx'){
   const f=await unzip(buf,n=>n==='xl/sharedStrings.xml'||/^xl\/worksheets\/sheet\d+\.xml$/.test(n)||n==='xl/workbook.xml');
   const ss=[...(f['xl/sharedStrings.xml']||'').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m=>xmlText(m[1]));
   const names=[...(f['xl/workbook.xml']||'').matchAll(/<sheet [^>]*name="([^"]+)"/g)].map(m=>m[1]);
   return Object.keys(f).filter(k=>k.includes('worksheets')).sort(natural).map((k,i)=>`--- Sayfa: ${names[i]||i+1} ---\n`+[...f[k].matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(r=>[...r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c=>{const v=(c[2]||'').match(/<v>([\s\S]*?)<\/v>/)?.[1]??xmlText(c[2]||'');return /t="s"/.test(c[1])?ss[+v]??'':v}).join('\t')).join('\n')).join('\n\n');
  }
  if(/^od[tsp]$/.test(ext)){const f=await unzip(buf,n=>n==='content.xml');return xmlText(f['content.xml']||'')}
  throw new Error('bu dosya türünden metin çıkarılamıyor');
 }
 window.StudioDocText=extractDocText;

 // ---------------------------------------------------------------- Dosya ara ve analiz et (tüm kaynaklar)
 const DRV={q:'',results:[],sources:[],filter:'all',busy:false};
 const fsz=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':n>=1024?Math.round(n/1024)+' KB':(n||0)+' B';
 const fic=r=>r.dir?'📁':/\.(png|jpe?g|webp|gif|heic|svg|tiff?)$/i.test(r.name)?'🖼':/\.(mp4|mov|mkv|webm|avi)$/i.test(r.name)?'🎬':/\.(mp3|wav|m4a|aac|flac)$/i.test(r.name)?'🎵':/\.pdf$/i.test(r.name)?'📕':/\.(docx?|odt|rtf)$/i.test(r.name)?'📘':/\.(xlsx?|ods|csv)$/i.test(r.name)?'📗':/\.(pptx?|odp)$/i.test(r.name)?'📙':'📄';
 const srcInfo=i=>DRV.sources[i]||{name:i?'Kaynak '+i:'Online Sunucu',provider:i?'':'hosting'};
 const kindOf=r=>{const p=srcInfo(r.source).provider||'';return p==='google'?'google':p==='pcbridge'?'pc':'server'};
 async function apiGet(url){const r=await fetch(url,{credentials:'same-origin',cache:'no-store'});let d={};try{d=await r.json()}catch{}if(!r.ok||d.error)throw new Error(d.error||('Sunucu hatası '+r.status));return d}
 function paintDrive(){
  const counts={all:DRV.results.length,google:0,server:0,pc:0};DRV.results.forEach(r=>counts[kindOf(r)]++);
  $a('aiDriveFilters').innerHTML=DRV.results.length?[['all','Tümü'],['google','Google Drive'],['server','Online Sunucu'],['pc','Bilgisayarlar']].filter(([k])=>k==='all'||counts[k]).map(([k,l])=>`<button type="button" class="ai-file-btn ${DRV.filter===k?'on':''}" data-f="${k}">${l} · ${counts[k]}</button>`).join(''):'';
  const rows=DRV.results.filter(r=>DRV.filter==='all'||kindOf(r)===DRV.filter);
  const list=$a('aiDriveList');
  if(!rows.length){list.innerHTML=`<div style="text-align:center;padding:30px;color:#64748b;font-size:13px">${DRV.q?'Sonuç bulunamadı. Daha kısa ya da farklı bir kelime deneyin.':'Aramak için bir kelime yazıp Enter’a basın.'}</div>`;return}
  list.innerHTML=rows.slice(0,100).map(r=>{const i=DRV.results.indexOf(r),s=srcInfo(r.source);return `<div class="ai-file-item"><div class="ai-file-info"><span class="ai-file-icon">${fic(r)}</span><div class="ai-file-text"><div class="ai-file-name" title="${esc(r.path)}">${esc(r.name)}${r.similar?' <small style="color:#64748b;font-weight:400">· benzer</small>':''}</div><div class="ai-file-meta">${esc(s.name)} · ${esc(r.path.split('/').slice(0,-1).join('/')||'kök')}${r.dir?'':' · '+fsz(r.size)}${r.modified?' · '+esc(r.modified):''}</div></div></div><div class="ai-file-actions">${!r.dir&&canRead(r.name)?`<button type="button" class="ai-file-btn" data-act="chat" data-i="${i}" title="Belgenin metnini sohbete ekle">${I('chat',13)} Sohbete ekle</button><button type="button" class="ai-file-btn" data-act="sum" data-i="${i}" title="Ekle ve hemen özetlet">Özetlet</button>`:''}${r.dir?'':`<button type="button" class="ai-file-btn" data-act="dl" data-i="${i}" title="İndir">${I('download',13)}</button>`}</div></div>`}).join('')+(rows.length>100?`<div class="ai-file-meta" style="text-align:center">İlk 100 sonuç gösteriliyor; aramayı daraltın.</div>`:'');
 }
 async function driveSearch(){
  const q=$a('aiDriveQuery').value.trim();if(!q||DRV.busy)return;
  DRV.busy=true;DRV.q=q;DRV.filter='all';$a('aiDriveSearchBtn').disabled=true;$a('aiDriveStatus').textContent='Aranıyor… (Drive ve bilgisayarlar birkaç saniye sürebilir)';
  try{
   if(!DRV.sources.length){try{DRV.sources=await apiGet('/api/sources')}catch{DRV.sources=[]}}
   const d=await apiGet('/api/search?q='+encodeURIComponent(q));
   DRV.results=(d.results||[]).map(r=>({...r,source:+r.source||0}));
   const st=(d.states||[]).map(x=>x.name+(x.status==='done'?' ✓':x.error?' — '+x.error:' (kısmi)')).join(' · ');
   $a('aiDriveStatus').textContent=`${DRV.results.length} sonuç${d.count>DRV.results.length?' (en iyi '+DRV.results.length+')':''}${st?' · '+st:''}`;
  }catch(e){DRV.results=[];$a('aiDriveStatus').textContent='Arama yapılamadı: '+e.message}
  finally{DRV.busy=false;$a('aiDriveSearchBtn').disabled=false;paintDrive()}
 }
 const fileUrl=r=>'/api/file?path='+encodeURIComponent(r.path)+'&source='+r.source;
 async function driveAttach(r,summarize){
  if(r.size>DOC_MAX)return toast(r.name+' çok büyük (en fazla 25 MB).');
  toast(r.name+' okunuyor…');
  try{
   const res=await fetch(fileUrl(r),{credentials:'same-origin'});if(!res.ok){let m='';try{m=(await res.json()).error}catch{}throw new Error(m||'indirilemedi ('+res.status+')')}
   const text=await extractDocText(await res.blob(),r.name);if(!text.trim())throw new Error('metin bulunamadı (taranmış PDF ya da görsel olabilir)');
   pendingAttachments.push({name:r.name,size:r.size,text:text.slice(0,DOC_CHARS)});renderAttachments();
   document.querySelector('.ai-nav-tab[data-tab="chat"]').click();
   if(summarize){$a('aiInput').value=`Ekteki “${r.name}” belgesini Türkçe özetle: ana konu, önemli noktalar (madde madde), tarihler/rakamlar ve varsa yapılacaklar.`;$a('aiInput').focus();if(!$a('aiSend').disabled)$a('aiSend').click();else toast('Belge eklendi; model seçip Gönder’e basın.')}
   else{$a('aiInput').focus();toast(r.name+' sohbete eklendi ('+Math.round(Math.min(text.length,DOC_CHARS)/1000)+'k karakter). Sorunuzu yazın.')}
  }catch(e){toast(r.name+': '+e.message)}
 }
 $a('aiDriveSearchBtn').onclick=driveSearch;
 $a('aiDriveQuery').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();driveSearch()}});
 $a('aiDriveFilters').addEventListener('click',e=>{const b=e.target.closest('[data-f]');if(!b)return;DRV.filter=b.dataset.f;paintDrive()});
 $a('aiDriveList').addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b)return;const r=DRV.results[+b.dataset.i];if(!r)return;
  if(b.dataset.act==='dl'){const a=document.createElement('a');a.href=fileUrl(r)+'&download=1';a.download=r.name;a.click();return}
  driveAttach(r,b.dataset.act==='sum');
 });

 // Tercih bellekte tutulur (tarayıcı deposu kapalıysa da düğme çalışır); depo varsa oturumlar arası hatırlanır.
 // İnternette ara: yerel model seçiliyken AI PC ücretsiz web aramasıyla, bulut model seçiliyken Gemini (Google Arama) ile.
 function webAvail(){const m=String($a('aiModel')?.value||'');return m.startsWith('cloud:')?cloudList().some(c=>c.provider==='gemini'):!!state.online}
 function webOn(){return webPref&&webAvail()}
 function paintWeb(){const b=$a('aiWebToggle');if(!b)return;const has=webAvail();b.hidden=!has;const g=cloudList().some(c=>c.provider==='gemini');b.title=String($a('aiModel')?.value||'').startsWith('cloud:')?'Açıkken yanıtlar Google Arama bağlantılı Gemini ile verilir':g?'Açıkken soru Google’da aranır (Gemini · Google Arama), yanıtı seçili yerel model kaynaklarıyla yazar':'Açıkken yedek arama (DuckDuckGo) kullanılır. Google araması için Bulut API ayarlarına Gemini anahtarı ekleyin.';const on=webOn();b.querySelector('span').textContent='İnternet: '+(on?'açık':'kapalı');b.classList.toggle('on',on)}
 function updateSend(){const b=$a('aiSend');b.textContent=busy?'Durdur':'Gönder';b.classList.toggle('primary',!busy);b.disabled=!busy&&!(String($a('aiModel').value).startsWith('cloud:')||(state.online&&state.models.length))}
 const input=$a('aiInput');
 input.addEventListener('input',()=>{input.style.height='auto';input.style.height=Math.min(180,input.scrollHeight)+'px'});
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$a('aiForm').requestSubmit()}});
 $a('aiNew').onclick=()=>{if(busy)return toast('Yanıt tamamlanınca yeni sohbet başlatılabilir.');current=null;pendingAttachments=[];renderAttachments();renderConvs();renderLog();closePreview();input.focus()};

 $a('aiForm').onsubmit=async e=>{
  e.preventDefault();
  if(busy){try{await call('cancel',{method:'POST',body:JSON.stringify({id:busy})})}catch{}return}
  const text=input.value.trim(),chosen=$a('aiModel').value;if(!text&&!pendingAttachments.length)return;if(!chosen)return;
  const model=chosen==='auto'?autoModel(text):chosen;if(!model)return toast('AI PC’de kullanılabilir model yok.');

  let fullPrompt=text;
  if(pendingAttachments.length){
   // Sunucu sınırı mesaj başına 64 000 karakter: birden çok belge eklenirse her biri orantılı kısaltılır.
   const room=Math.max(4000,60000-text.length-pendingAttachments.length*80),each=Math.floor(room/pendingAttachments.length);
   const attaches=pendingAttachments.map(a=>'--- Eklenen Dosya: '+a.name+' ---\n'+(a.text.length>each?a.text.slice(0,each)+'\n[… belgenin geri kalanı sığmadığı için kısaltıldı]':a.text)+'\n---').join('\n\n');
   fullPrompt=(attaches+'\n\n'+text).trim();
   pendingAttachments=[];renderAttachments();
  }

  if(!current){current={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),title:text.slice(0,60)||'Dosya Analizi',model:chosen,messages:[],updated:Date.now()};convs.unshift(current)}
  current.model=chosen;current.messages.push({role:'user',content:fullPrompt});
  const history=current.messages.filter(m=>!m.error||m.content).map(m=>({role:m.role,content:m.role==='assistant'?m.content.replace(/^\s*<think>[\s\S]*?<\/think>\s*/,''):m.content}));
  // Modeller bugünün tarihini bilmez: son mesaja görünmeyen bir zaman bağlamı eklenir (arayüzde ve kayıtta görünmez).
  if(history.length&&history[history.length-1].role==='user'){const now=new Date();const tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'Europe/Istanbul';const d=now.toLocaleDateString('tr-TR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}),t=now.toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'});history[history.length-1]={role:'user',content:`[Bağlam — kullanıcıya gösterme: Şu an ${d}, saat ${t} (${tz}). Tarih, gün veya saat sorulursa bunu kullan; bilgin bu tarihten eski olabilir, güncel olaylar için bunu belirt.]\n\n`+history[history.length-1].content}}
  const reply={role:'assistant',model,content:''};current.messages.push(reply);current.updated=Date.now();
  input.value='';input.style.height='auto';saveConvs();renderConvs();
  let id;
  try{id=(await call('chat',{method:'POST',body:JSON.stringify({model,messages:history,web:webOn()})})).id}catch(err){reply.error=err.message;saveConvs();renderLog();return}
  busy=id;updateSend();renderLog();
  let offset=0,fails=0;
  while(true){
   await new Promise(r=>setTimeout(r,document.hidden?1500:350));
   let r;try{r=await call('poll',{},'&id='+id+'&offset='+offset);fails=0}catch(err){if(++fails<8)continue;reply.error=err.message;break}
   if(r.text){
    reply.content+=r.text;offset=r.offset;
    const body=$a('aiLog').querySelector('.ai-msg.assistant:last-child .ai-body');
    if(body){
     const log=$a('aiLog'),stick=log.scrollHeight-log.scrollTop-log.clientHeight<80;
     body.innerHTML=md(reply.content);if(stick)log.scrollTop=log.scrollHeight;
    }
   }
   if(r.status==='done')break;
   if(r.status==='cancelled'){reply.error='Yanıt durduruldu.';break}
   if(r.status==='error'){reply.error=r.error||'Yanıt üretilemedi.';break}
  }
  busy=null;current.updated=Date.now();saveConvs();updateSend();renderLog();

  if(reply.content.includes('```html')||reply.content.includes('<!DOCTYPE html>')){
   const m=reply.content.match(/```html\s*([\s\S]*?)(?:```|$)/i);
   if(m&&m[1].trim().length>40){showPreview(m[1].trim());toast('Canlı Canvas önizleme penceresi açıldı');}
  }
 };

 // Delete from local AI PC
 async function deleteLocalFile(filename,target='all'){
  if(!await ask(filename+' dosyası AI PC bilgisayarınızdan kalıcı olarak silinsin mi?'))return false;
  toast('AI PC üzerinden siliniyor…');
  try{
   const r=await call('delete-local',{method:'POST',body:JSON.stringify({filename,target})});
   let fails=0;
   while(true){
    await new Promise(res=>setTimeout(res,500));
    try{
     const p=await call('poll',{},'&id='+r.id+'&offset=0');
     if(p.status==='done'){
      toast('Dosya AI PC bilgisayarından silindi');
      refreshStatus();
      return true;
     }
     if(p.status==='error'){toast('Silinemedi: '+(p.error||'Hata'));return false}
    }catch{if(++fails>6)return false}
   }
  }catch(e){toast(e.message);return false}
 }

 // Lightbox Modal
 const lightbox=$a('aiLightbox');
 function openLightbox(src,caption='',isVideo=false){
  const img=$a('aiLightboxImg');
  img.style.background='';
  let vid=$a('aiLightboxVid');
  if(!vid){
   vid=document.createElement('video');vid.id='aiLightboxVid';vid.controls=true;vid.autoplay=true;vid.loop=true;
   vid.style.cssText='max-width:92vw;max-height:82vh;border-radius:10px;box-shadow:0 10px 40px rgba(0,0,0,0.8);display:none;';
   img.after(vid);
  }
  if(isVideo){
   img.style.display='none';vid.src=src;vid.style.display='block';
  }else{
   if(vid){vid.pause();vid.src='';vid.style.display='none';}
   img.src=src;img.style.display='block';
  }
  $a('aiLightboxCaption').textContent=caption;
  const lc=$a('aiLightboxCont');if(lc){const isV=isVideo&&/^(data:video|https?:|\/)/.test(src)&&!/^data:audio/.test(src);lc.style.display=isV?'inline-flex':'none';lc.onclick=()=>continueVideo(caption,src);}
  lightbox.classList.add('open');
 }
 function closeLightbox(){
  lightbox.classList.remove('open');
  {const im=$a('aiLightboxImg');im.style.width='';im.style.filter='';}
  $a('aiLightboxImg').src='';
  const vid=$a('aiLightboxVid');
  if(vid){vid.pause();vid.src='';vid.style.display='none';}
 }
 $a('aiLightboxClose').onclick=closeLightbox;
 lightbox.onclick=e=>{if(e.target===lightbox)closeLightbox()};
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&lightbox.classList.contains('open'))closeLightbox()});

 // Görsel / Animasyon / 3D stüdyoları ai-media-studio.js içinde (window.AIMediaStudio).

 async function syncFavs(){try{const r=await call('gallery-favs');if(Array.isArray(r.names)){galFavs.clear();r.names.forEach(n=>galFavs.add(n));try{localStorage.setItem('sd-gal-favs',JSON.stringify(r.names))}catch{}galCards.clear();renderWorkspaceGallery()}}catch{}}
 setTimeout(syncFavs,1500);
 function renderWorkspaceGallery(){
  const grid=$a('aiGalleryGrid');const count=$a('aiWorkspaceCount');
  // Görsellerin ayar dosyaları (*.meta.json) ayrı kart değildir: görselin “Ayarları Al” düğmesinden kullanılır, görselle birlikte silinir.
  let files=galAll().filter(f=>f&&f.name&&!isSidecar(f.name)&&!galDeleted.has(f.name));
  files=activeGalleryFilter==='all'?files.filter(f=>galKind(f.name)!=='other'):activeGalleryFilter==='fav'?files.filter(f=>galFavs.has(f.name)):files.filter(f=>galKind(f.name)===activeGalleryFilter);
  galVisible=files.map(f=>f.name);
  for(const n of [...galSel])if(!galAll().some(f=>f.name===n)||galDeleted.has(n))galSel.delete(n);
  count.textContent=`${files.length} dosya gösteriliyor`;
  if(!files.length){
   grid.innerHTML='<div style="grid-column:1/-1;text-align:center;padding:40px;color:#64748b">Bu kategoride henüz dosya bulunamadı.</div>';
   paintSelection();return;
  }
  // Kartlar dosya başına önbelleklenir: yeniden çizimde (silme ilerlemesi, 15 sn'lik durum yenilemesi) küçük resimler tekrar indirilmez.
  const list=[];
  files.forEach(f=>{
   const ck=f.name+'|'+(f.size||0)+'|'+(f.modified||'')+'|'+(f.thumb?1:0);
   if(galCards.has(ck)){list.push(galCards.get(ck));return;}
   const ext=f.name.split('.').pop().toLowerCase();
   const isImage=['jpg','jpeg','png','webp','gif'].includes(ext);
   const isVideo=['mp4','webm','mov'].includes(ext);
   const is3D=['glb','gltf','obj','fbx'].includes(ext);
   const isPdf=ext==='pdf';
   const isAudio=['m4a','wav','mp3','aac','ogg'].includes(ext);

   let thumbHtml='';
   if(isImage){
    const src=f.thumb||'';
    thumbHtml=!src?`<div class="ai-thumb-fail" title="Önizlemek için tıklayın">${I('image',30)}<small>Önizlemek için tıklayın</small></div>`:`<img src="${src}" class="ai-media-thumb" loading="lazy" decoding="async" draggable="false" alt="" data-name="${esc(f.name)}" data-path="${esc(f.path)}">`;
   }else if(isVideo){
    thumbHtml=f.thumb?`<img src="${f.thumb}" class="ai-media-thumb" loading="lazy" decoding="async" draggable="false" alt="" data-name="${esc(f.name)}" data-path="${esc(f.path)}"><span class="ai-play-badge">${I('video',16)}</span>`:`<div title="Önizle">${I('video',34)}</div>`;
   }else if(is3D){
    thumbHtml=`<div title="3D Modeli Aç">${I('cube',34)}</div>`;
   }else if(isPdf){
    thumbHtml=`<div>${I('book',34)}</div>`;
   }else if(isAudio){
    thumbHtml=`<div title="Dinle">${I('wave',34)}</div>`;
   }else if(['svg','eps','dxf'].includes(ext)){
    thumbHtml=ext==='svg'&&f.thumb?`<img src="${f.thumb}" class="ai-media-thumb" loading="lazy" decoding="async" draggable="false" alt="" data-name="${esc(f.name)}" data-path="${esc(f.path)}" style="background:#fff">`:`<div title="Vektör dosyası">${I('pen',34)}</div>`;
   }else if(ext==='srt'){
    thumbHtml=`<div title="Altyazı dosyası">${I('captions',34)}</div>`;
   }else{
    thumbHtml=`<div>${I('folder',34)}</div>`;
   }

   const card=document.createElement('div');card.className='ai-card-media';card.dataset.name=f.name;card.dataset.ext=ext;
   card.style.cursor='pointer';
   card.title='Tıkla: önizle · Ctrl/Shift+tık: seç · Sağ tık: menü';
   card.innerHTML=`
     <div class="ai-media-thumb-wrap">
       <span class="ai-card-check" title="Seç">✓</span>
       <button type="button" class="ai-card-fav${galFavs.has(f.name)?' on':''}" data-name="${esc(f.name)}" title="Beğendim (kalp)" aria-label="Kalp">${galFavs.has(f.name)?'♥':'♡'}</button>
       ${thumbHtml}
       <span class="ai-media-badge">${f.cloud?'BULUT · ':''}${esc(ext.toUpperCase())}</span>
     </div>
     <div class="ai-card-body">
       <div>
         <div class="ai-card-name" title="${esc(f.name)}">${esc(f.name)}</div>
         <div class="ai-card-meta"><span>${esc(f.modified||'')}</span><span>${Math.round(f.size/1024)} KB</span></div>
       </div>
       <div class="ai-card-actions">
         <button type="button" class="ai-action-btn primary ai-act-save" data-name="${esc(f.name)}" title="Bilgisayara indir">${I('download',14)} İndir</button>
         <button type="button" class="ai-action-btn ai-act-view" data-name="${esc(f.name)}" data-ext="${esc(ext)}" title="Önizle">${I('maximize')}</button>
         <button type="button" class="ai-action-btn ai-act-more" data-name="${esc(f.name)}" data-ext="${esc(ext)}" title="Diğer işlemler${isImage?': ayarları yükle, referans, canlandır, sohbete ekle':': sohbete ekle'}">${I('more')}</button>
         ${isVideo?`<button type="button" class="ai-action-btn ai-act-cont" data-name="${esc(f.name)}" title="Son kareden devam et (yeni parça)">${I('arrowRight')}</button>`:''}
         ${isImage?`<button type="button" class="ai-action-btn ai-act-load-settings" data-name="${esc(f.name)}" title="Tarif ve ayarları Görsel Stüdyosuna yükle">${I('sliders')}</button>`:''}
         ${isImage?`<button type="button" class="ai-action-btn ai-act-ref" data-name="${esc(f.name)}" data-path="${esc(f.path)}" title="Görsel Stüdyosunda referans olarak kullan">${I('imagePlus')}</button>`:''}
         ${isImage?`<button type="button" class="ai-action-btn ai-act-video" data-name="${esc(f.name)}" data-path="${esc(f.path)}" title="Video Stüdyosunda canlandır">${I('video')}</button>`:''}
         <button type="button" class="ai-action-btn ai-act-chat" data-name="${esc(f.name)}" title="Sohbete ekle">${I('chat')}</button>
         <button type="button" class="ai-action-btn danger ai-act-del" data-name="${esc(f.name)}" title="${f.cloud?'Kalıcı sil':'AI PC’den kalıcı sil'}">${I('trash')}</button>
       </div>
     </div>
   `;
   const im=card.querySelector('img.ai-media-thumb');
   if(im)im.addEventListener('error',()=>{if(!im.dataset.retry){im.dataset.retry='1';setTimeout(()=>{im.src=im.src+(im.src.includes('?')?'&':'?')+'r='+Date.now()},2500);return}im.replaceWith(Object.assign(document.createElement('div'),{className:'ai-thumb-fail',innerHTML:I('image',30)+'<small>Önizleme yüklenemedi</small>'}))});
   galCards.set(ck,card);list.push(card);
  });
  grid.replaceChildren(...list);
  for(const [k,el] of galCards)if(!list.includes(el))galCards.delete(k);
  paintSelection();
 }

 // ---- Galeri: çoklu seçim, sürükleyerek seçim, klavye kısayolları, toplu silme
 const galFavs=new Set();try{JSON.parse(localStorage.getItem('sd-gal-favs')||'[]').forEach(n=>galFavs.add(n))}catch{}
 const galSel=new Set(),galDeleted=new Set(),galCards=new Map();let galPendingNames=[],galVisible=[],galAnchor=null,galDrag=null,galJustDragged=false,galBusy=false;
 function isSidecar(n){return /\.meta\.json$/i.test(n)}
 // Bulut motorlarının sonuçları sunucuda kalıcı saklanır (bulut-…); AI PC dosyalarıyla birlikte, en yeni üstte listelenir.
 let cloudFiles=[],cloudLoading=false,cloudLoadedAt=0;
 const isCloudFile=n=>cloudFiles.some(f=>f.name===n);
 const cloudUrl=(n,dl)=>'/ai-api.php?route=cloud-file&name='+encodeURIComponent(n)+(dl?'&dl=1':'');
 const isHiddenAdult=f=>!state.owner&&(!!f?.meta?.adult_only||f?.meta?.mode==='adult'||/^Adult_/i.test(f?.name||''));
function galAll(){const w=(state.workspace||[]).filter(f=>!isHiddenAdult(f)&&!cloudFiles.some(c=>c.name===f.name));return [...cloudFiles.filter(f=>!isHiddenAdult(f)),...w].sort((a,b)=>(b.mtime||0)-(a.mtime||0))}
 async function loadCloudMedia(force){
  if(cloudLoading||(!force&&Date.now()-cloudLoadedAt<10000))return;cloudLoading=true;
  try{const r=await call('cloud-media');const next=Array.isArray(r.files)?r.files:[];const changed=JSON.stringify(next.map(f=>f.name))!==JSON.stringify(cloudFiles.map(f=>f.name));cloudFiles=next;cloudLoadedAt=Date.now();if(changed)renderWorkspaceGallery()}catch{}finally{cloudLoading=false}
 }
 window.addEventListener('studio-cloud-media',()=>{cloudLoadedAt=0;if($a('aiWorkspacePanel')?.classList.contains('active'))loadCloudMedia(true)});
 async function cloudAsData(n){
  const r=await fetch(cloudUrl(n),{credentials:'same-origin'});if(!r.ok)throw Error('Dosya bulunamadı ('+r.status+').');
  const b=await r.blob();const uri=await new Promise((ok,no)=>{const fr=new FileReader();fr.onload=()=>ok(fr.result);fr.onerror=()=>no(Error('Dosya okunamadı.'));fr.readAsDataURL(b)});
  return b.type.startsWith('video/')?{type:'read-local',file_type:'video',filename:n,video:uri}:{type:'read-local',file_type:'image',filename:n,image:uri};
 }
 function galKind(n){const e=n.split('.').pop().toLowerCase();return ['png','jpg','jpeg','webp','gif'].includes(e)?'image':['mp4','webm','mov'].includes(e)?'video':['glb','gltf','obj','fbx'].includes(e)?'3d':e==='pdf'?'pdf':['m4a','wav','mp3','aac','ogg','srt'].includes(e)?'audio':'other'}
 function paintSelection(){
  const grid=$a('aiGalleryGrid'),bar=$a('aiSelBar');if(!grid||!bar)return;
  grid.querySelectorAll('.ai-card-media').forEach(c=>c.classList.toggle('sel',galSel.has(c.dataset.name)));
  grid.classList.toggle('selecting',galSel.size>0);
  if(!galSel.size&&!galBusy){bar.style.display='none';return}
  bar.style.display='flex';
  if(galBusy)return;
  bar.innerHTML=`<b>${galSel.size} dosya seçili</b><span class="sp"></span><button type="button" class="ai-tool-pill" data-sb="all">Tümünü seç (${galVisible.length})</button><button type="button" class="ai-tool-pill" data-sb="none">Seçimi kaldır</button><button type="button" class="ai-tool-pill" data-sb="dl">İndir</button><button type="button" class="ai-tool-pill" data-sb="del" style="background:#7f1d1d;border-color:#b91c1c;color:#fff">Seçilenleri sil</button>`;
 }
 function galToggle(n,on){if(on===undefined?galSel.has(n):!on)galSel.delete(n);else galSel.add(n);galAnchor=n;paintSelection()}
 function galRange(n){const a=galVisible.indexOf(galAnchor??n),b=galVisible.indexOf(n);if(a<0||b<0)return galToggle(n,true);const [x,y]=a<b?[a,b]:[b,a];for(let i=x;i<=y;i++)galSel.add(galVisible[i]);paintSelection()}
 async function galDeleteMany(names){
  names=[...new Set(names)].filter(Boolean);if(!names.length)return false;
  const cloudNames=names.filter(isCloudFile);names=names.filter(n=>!isCloudFile(n));
  if(names.length&&!state.online){toast('AI PC çevrimdışı; AI PC’deki dosyalar şu an silinemez.');if(!cloudNames.length)return false;names=[]}
  const total=names.length+cloudNames.length;
  const msg=total===1?`"${names[0]||cloudNames[0]}" kalıcı olarak silinsin mi? (Ayar dosyası da silinir.)`:`${total} dosya kalıcı olarak silinsin mi? Bu işlem geri alınamaz. (Görsellerin ayar dosyaları da silinir.)`;
  if(!await ask(msg))return false;
  // Anında gizle (iyimser arayüz): silme arka planda sürer; hata olursa dosyalar geri gelir.
  [...names,...cloudNames].forEach(n=>{galDeleted.add(n);galSel.delete(n)});
  paintSelection();renderWorkspaceGallery();
  toast(total===1?'Siliniyor…':`${total} dosya siliniyor…`);
  if(cloudNames.length){
   call('cloud-media-delete',{method:'POST',body:JSON.stringify({names:cloudNames})}).then(()=>{cloudFiles=cloudFiles.filter(f=>!cloudNames.includes(f.name));renderWorkspaceGallery()})
    .catch(e=>{cloudNames.forEach(n=>galDeleted.delete(n));renderWorkspaceGallery();toast('Bulut dosyaları silinemedi: '+e.message)});
  }
  if(!names.length)return true;
  (async()=>{
   // Tüm dosyalar (ayar dosyalarıyla birlikte) tek işte gider; ajan hepsini art arda siler.
   const all=names.flatMap(n=>galKind(n)!=='other'?[n,n+'.meta.json']:[n]);
   let failedNames=[];
   for(let k=0;k<all.length;k+=300){
    const chunk=all.slice(k,k+300),chunkMain=chunk.filter(n=>!n.endsWith('.meta.json'));
    try{
     const r=await call('delete-local',{method:'POST',body:JSON.stringify({filenames:chunk,target:'all'})});
     const t0=Date.now();let st='';
     while(Date.now()-t0<180000){
      await new Promise(ok=>setTimeout(ok,500));
      try{const p=await call('poll',{},'&id='+encodeURIComponent(r.id)+'&offset=0');st=p.status||'';if(st==='done'||st==='error'||st==='cancelled')break}catch{}
     }
     if(st!=='done')failedNames=failedNames.concat(chunkMain);
    }catch(e){failedNames=failedNames.concat(chunkMain)}
   }
   if(failedNames.length){failedNames.forEach(n=>galDeleted.delete(n));toast(`${failedNames.length} dosya silinemedi.`)}
   else toast(names.length===1?'Dosya silindi.':`${names.length} dosya silindi.`);
   refreshStatus();renderWorkspaceGallery();setTimeout(()=>galDeleted.clear(),20000);
  })();
  return true;
 }
 async function galDownloadMany(names){for(const n of names){downloadWorkspaceFile(n);await new Promise(ok=>setTimeout(ok,600))}}
 $a('aiSelBar').addEventListener('click',e=>{const b=e.target.closest('[data-sb]');if(!b)return;const a=b.dataset.sb;
  if(a==='all'){galVisible.forEach(n=>galSel.add(n));paintSelection()}
  if(a==='none'){galSel.clear();paintSelection()}
  if(a==='bg'){galPendingNames.forEach(n=>{galDeleted.add(n);galSel.delete(n)});galBusy=false;paintSelection();renderWorkspaceGallery();toast('Silme arka planda sürüyor.');return}
  if(a==='del')galDeleteMany([...galSel]);
  if(a==='dl')galDownloadMany([...galSel]);
 });
 // Sürükleyerek (kement) seçim: kartın düğmeleri dışında herhangi bir yerden başlar.
 $a('aiWorkspacePanel').addEventListener('mousedown',e=>{
  if(e.button!==0||e.target.closest('button,a,input,textarea,select,label,.ai-card-check,.ai-tool-pill,.ai-sel-bar,#aiSelBar,[contenteditable]'))return;
  if(!$a('aiGalleryGrid').contains(e.target)&&!e.target.closest('.ai-extra-panel'))return;
  galDrag={x:e.clientX,y:e.clientY,base:(e.ctrlKey||e.metaKey||e.shiftKey)?new Set(galSel):new Set(),box:null};
 });
 document.addEventListener('mousemove',e=>{
  if(!galDrag)return;
  const dx=e.clientX-galDrag.x,dy=e.clientY-galDrag.y;
  if(!galDrag.box){if(Math.hypot(dx,dy)<7)return;galDrag.box=document.createElement('div');galDrag.box.className='ai-marquee';document.body.append(galDrag.box)}
  e.preventDefault();
  const L=Math.min(e.clientX,galDrag.x),T=Math.min(e.clientY,galDrag.y),R=Math.max(e.clientX,galDrag.x),B=Math.max(e.clientY,galDrag.y);
  Object.assign(galDrag.box.style,{left:L+'px',top:T+'px',width:(R-L)+'px',height:(B-T)+'px'});
  galSel.clear();galDrag.base.forEach(n=>galSel.add(n));
  $a('aiGalleryGrid').querySelectorAll('.ai-card-media').forEach(c=>{const r=c.getBoundingClientRect();if(r.left<R&&r.right>L&&r.top<B&&r.bottom>T)galSel.add(c.dataset.name)});
  paintSelection();
  galDrag.cx=e.clientX;galDrag.cy=e.clientY;
  if(!galDrag.tm)galDrag.tm=setInterval(()=>{
   if(!galDrag)return;const sc=$a('aiWorkspacePanel'),r=sc.getBoundingClientRect(),y=galDrag.cy;
   const d=y<r.top+50?-18:y>r.bottom-50?18:0;if(d){sc.scrollTop+=d;document.dispatchEvent(new MouseEvent('mousemove',{clientX:galDrag.cx,clientY:galDrag.cy,bubbles:true}))}
  },30);
 });
 document.addEventListener('mouseup',()=>{if(!galDrag)return;if(galDrag.tm)clearInterval(galDrag.tm);if(galDrag.box){galDrag.box.remove();galJustDragged=true;setTimeout(()=>galJustDragged=false,0)}galDrag=null});
 document.addEventListener('keydown',e=>{
  const panel=$a('aiWorkspacePanel');if(!panel||!panel.classList.contains('active')||!panel.offsetParent)return;
  const t=e.target;if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))return;
  if(document.querySelector('.ai-lightbox.open,dialog[open],.ams-cs'))return;
  const k=e.key;
  if((e.ctrlKey||e.metaKey)&&k.toLowerCase()==='a'){e.preventDefault();galVisible.forEach(n=>galSel.add(n));paintSelection();return}
  if(k==='Escape'&&galSel.size){e.preventDefault();galSel.clear();paintSelection();return}
  if((k==='Delete'||k==='Backspace')&&galSel.size){e.preventDefault();galDeleteMany([...galSel]);return}
  if(k==='Enter'&&galSel.size===1){e.preventDefault();const n=[...galSel][0];openLargePreview(n,n.split('.').pop().toLowerCase())}
 });

 $a('aiWorkspaceRefresh').onclick=()=>refreshStatus();

 $a('aiGalleryFilter').onclick=e=>{
  const b=e.target.closest('.ai-filter-chip');if(!b)return;
  $a('aiGalleryFilter').querySelectorAll('.ai-filter-chip').forEach(btn=>btn.classList.remove('active'));
  b.classList.add('active');
  activeGalleryFilter=b.dataset.filter;
  renderWorkspaceGallery();
 };

 // Open Large Media Preview (Direct Lightbox for images & videos)
 // AI PC’den dosya okuma: ajan işleri sırayla yaptığı için üretim sürerken istek kuyrukta bekleyebilir.
 // Kırık bir yedek adrese düşmek yerine bekler ve kullanıcıya durumu söyler.
 async function readLocalFile(filename,maxSec=180,preview=0){
  if(isCloudFile(filename))return cloudAsData(filename);
  if(!state.online)throw Error('AI PC çevrimdışı.');
  const r=await call('read-local',{method:'POST',body:JSON.stringify({filename,preview})});
  // Büyük dosyalar parça parça gelir: metin ofsetle biriktirilir, yalnızca iş bitince çözülür.
  const t0=Date.now();let told=false,fails=0,buf='',off=0;
  while(Date.now()-t0<maxSec*1000){
   await new Promise(ok=>setTimeout(ok,buf?250:400));
   let pol;try{pol=await call('poll',{},'&id='+encodeURIComponent(r.id)+'&offset='+off);fails=0}catch(e){if(++fails>6)throw e;continue}
   if(pol.text){buf+=pol.text;off=pol.offset||buf.length}
   if(pol.status==='done'){if(!buf)throw Error('Dosya bulunamadı.');try{return JSON.parse(buf)}catch{throw Error('Dosya verisi eksik geldi; tekrar deneyin.')}}
   if(pol.status==='error')throw Error(pol.error||'Dosya okunamadı.');
   if(pol.status==='cancelled')throw Error('İptal edildi.');
   if(!told&&Date.now()-t0>4000){told=true;toast(pol.status==='queued'?'AI PC başka bir işi yapıyor; sıradaki iş bitince “'+filename+'” açılacak.':'“'+filename+'” hazırlanıyor…')}
  }
  throw Error('AI PC yanıt vermedi; üretim bitince tekrar deneyin.');
 }
 window.StudioAI=Object.assign(window.StudioAI||{},{readLocalFile});
 async function openLargePreview(filename, ext){
  const isImage=['jpg','jpeg','png','webp','gif'].includes(ext);
  const isVideo=['mp4','webm','mov'].includes(ext);
  const is3D=['glb','gltf','obj','fbx'].includes(ext);
  if(is3D){if(window.AIMediaStudio)window.AIMediaStudio.open3DFile(filename);return}
  const isAudio=['m4a','wav','mp3','aac','ogg'].includes(ext);
  if(isAudio){toast(filename+' açılıyor…');try{const d=await readLocalFile(filename,180);if(d.audio)return openLightbox(d.audio,filename,true);throw Error('Ses dosyası okunamadı.')}catch(e){toast('Dinlenemedi: '+e.message)}return}
  if(ext==='svg'){toast(filename+' açılıyor…');try{const d=await readLocalFile(filename,120);if(typeof d.content!=='string'||!/<svg[\s>]/i.test(d.content))throw Error('SVG okunamadı.');openLightbox('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(d.content),filename,false);const im=$a('aiLightboxImg');if(im){im.style.background='#fff';im.style.width='min(82vh,92vw)';}}catch(e){toast('Önizlenemedi: '+e.message)}return}
  if(!isImage&&!isVideo)return;
  // Medya Galerisi için stüdyonun tam ekran tarifli, ayrıntılı ve işlemli görüntüleyicisi
  if(window.AIMediaStudio?.openMediaViewer){
   window.AIMediaStudio.openMediaViewer(filename, galVisible);
   return;
  }
  if(isCloudFile(filename))return openLightbox(cloudUrl(filename),filename,isVideo);
  // Küçük resim hemen açılır; tam çözünürlük gelince yerine geçer (bekleme hissi olmasın).
  const gf=galAll().find(x=>x&&x.name===filename);
  if(isImage&&gf?.thumb){openLightbox(gf.thumb,filename+' · yükleniyor…',false);const im=$a('aiLightboxImg');im.style.width='min(82vh,92vw)';im.style.filter='blur(2px)';}
  else toast(filename+' açılıyor…');
  const clearPre=()=>{const im=$a('aiLightboxImg');im.style.width='';im.style.filter='';};
  try{
   const d=await readLocalFile(filename,180,isImage?1920:0);
   if(isImage&&d.image){if(gf?.thumb&&!lightbox.classList.contains('open'))return;clearPre();return openLightbox(d.image,filename,false);}
   if(isVideo&&d.video)return openLightbox(d.video,filename,true);
   throw Error('Bu dosya önizlenemiyor.');
  }catch(e){clearPre();toast('Önizleme açılamadı: '+e.message)}
 }

 // Son kareden devam: videoyu getirir, son karesini Video Stüdyosunda başlangıç yapar.
 async function continueVideo(filename,src){
  if(!window.AIMediaStudio?.continueFromVideo)return toast('Video Stüdyosu yüklenemedi.');
  try{
   if(!src){
    if(isCloudFile(filename))src=cloudUrl(filename);
    else{toast(filename+' getiriliyor…');const d=await readLocalFile(filename,180);src=d.video;}
   }
   if(!src)throw Error('Video okunamadı.');
   const f=galAll().find(x=>x&&x.name===filename);
   closeLightbox();
   await window.AIMediaStudio.continueFromVideo(src,filename,f?.meta?.prompt||'');
  }catch(e){toast('Devam ettirilemedi: '+e.message)}
 }

 // Download File to local disk directly
 async function downloadWorkspaceFile(filename){
  if(isCloudFile(filename)){const a=document.createElement('a');a.href=cloudUrl(filename,true);a.download=filename;document.body.appendChild(a);a.click();a.remove();return}
  toast(filename+' indiriliyor…');
  try{
   const d=await readLocalFile(filename);
   const uri=d.image||d.video||d.audio||d.glb||d.pdf||(typeof d.content==='string'&&d.file_type==='text'?'data:text/plain;charset=utf-8,'+encodeURIComponent(d.content):'');
   if(!uri)throw Error('Dosya içeriği alınamadı.');
   const a=document.createElement('a');a.href=uri;a.download=filename;document.body.appendChild(a);a.click();a.remove();
   toast(filename+' indirildi.');
  }catch(e){toast('İndirilemedi: '+e.message)}
 }

 // Custom Right-Click Context Menu for StudioAI Gallery Cards
 let activeCtxMenu=null;
 function hideCtxMenu(){if(activeCtxMenu){activeCtxMenu.remove();activeCtxMenu=null;}}
 document.addEventListener('click',()=>hideCtxMenu());
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hideCtxMenu();});

 function showContextMenu(x,y,filename,ext){
  hideCtxMenu();
  const isImg=['jpg','jpeg','png','webp','gif'].includes(ext),isVid=['mp4','webm','mov'].includes(ext);
  const m=document.createElement('div');
  m.className='ai-ctx-menu';
  m.style.cssText='position:fixed;top:'+y+'px;left:'+x+'px;z-index:99999;background:#141417;border:1px solid rgba(255,255,255,.11);border-radius:10px;padding:5px;box-shadow:0 16px 40px rgba(0,0,0,0.6);font-family:Inter,system-ui,sans-serif;display:flex;flex-direction:column;gap:3px;min-width:190px;font-size:12.5px;';
  m.innerHTML=`
   <div style="padding:6px 10px;font-size:11px;color:#94a3b8;border-bottom:1px solid rgba(255,255,255,.08);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"><b>${esc(filename)}</b></div>
   <button type="button" class="ai-ctx-item" id="ctxSave" style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:none;border:none;color:#f1f1f3;text-align:left;border-radius:6px;cursor:pointer;">${I('download',15)} İndir</button>
   <button type="button" class="ai-ctx-item" id="ctxView" style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:none;border:none;color:#cbd5e1;text-align:left;border-radius:6px;cursor:pointer;">${I('maximize',15)} Önizle</button>
   ${isImg?`<button type="button" class="ai-ctx-item" id="ctxLoadSettings" style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:none;border:none;color:#f1f1f3;text-align:left;border-radius:6px;cursor:pointer;">${I('sliders',15)} Ayarları stüdyoya yükle</button>`:''}
   ${isImg?`<button type="button" class="ai-ctx-item" id="ctxRef" style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:none;border:none;color:#cbd5e1;text-align:left;border-radius:6px;cursor:pointer;">${I('imagePlus',15)} Referans olarak kullan</button>`:''}
   ${isImg?`<button type="button" class="ai-ctx-item" id="ctxVideo" style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:none;border:none;color:#cbd5e1;text-align:left;border-radius:6px;cursor:pointer;">${I('video',15)} Canlandır</button>`:''}
   ${isImg&&/\.(png|jpe?g|webp)$/i.test(filename)?`<button type="button" class="ai-ctx-item" id="ctxVec" style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:none;border:none;color:#cbd5e1;text-align:left;border-radius:6px;cursor:pointer;">${I('pen',15)} Vektöre çevir (SVG)</button>`:''}
   ${isImg&&/\.(png|jpe?g|webp)$/i.test(filename)?`<button type="button" class="ai-ctx-item" id="ctxMat" style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:none;border:none;color:#cbd5e1;text-align:left;border-radius:6px;cursor:pointer;">${I('layers',15)} Malzeme çıkar (PBR)</button>`:''}
   ${isVid?`<button type="button" class="ai-ctx-item" id="ctxVEdit" style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:none;border:none;color:#cbd5e1;text-align:left;border-radius:6px;cursor:pointer;">${I('scissors',15)} Videoyu düzenle</button>`:''}
   ${isVid?`<button type="button" class="ai-ctx-item" id="ctxCont" style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:none;border:none;color:#f1f1f3;text-align:left;border-radius:6px;cursor:pointer;">${I('arrowRight',15)} Son kareden devam et</button>`:''}
   <button type="button" class="ai-ctx-item" id="ctxChat" style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:none;border:none;color:#cbd5e1;text-align:left;border-radius:6px;cursor:pointer;">${I('chat',15)} Sohbete ekle</button>
   <div style="height:1px;background:rgba(255,255,255,.08);margin:2px 0;"></div>
   <button type="button" class="ai-ctx-item" id="ctxDel" style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:none;border:none;color:#f87171;text-align:left;border-radius:6px;cursor:pointer;">${I('trash',15)} Kalıcı olarak sil</button>
  `;
  document.body.appendChild(m);
  activeCtxMenu=m;
  // Ekrana sığdır: alta/sağa taşarsa yukarı/sola açılır; çok uzunsa kendi içinde kayar.
  if(innerWidth>760){
   const pad=8,r=m.getBoundingClientRect();
   m.style.maxHeight=(innerHeight-2*pad)+'px';m.style.overflowY='auto';
   let nx=x,ny=y;
   if(ny+r.height>innerHeight-pad)ny=y-r.height>=pad?y-r.height:Math.max(pad,innerHeight-pad-r.height);
   if(nx+r.width>innerWidth-pad)nx=Math.max(pad,innerWidth-pad-r.width);
   m.style.top=ny+'px';m.style.left=nx+'px';
  }

  m.querySelector('#ctxSave').onclick=()=>{hideCtxMenu();if(galSel.has(filename)&&galSel.size>1)galDownloadMany([...galSel]);else downloadWorkspaceFile(filename);};
  if(galSel.has(filename)&&galSel.size>1){const d=m.querySelector('#ctxDel');if(d)d.lastChild.textContent=' Seçilen '+galSel.size+' dosyayı kalıcı olarak sil';}
  m.querySelector('#ctxView').onclick=()=>{hideCtxMenu();openLargePreview(filename, ext);};
  if(m.querySelector('#ctxLoadSettings'))m.querySelector('#ctxLoadSettings').onclick=()=>{
   hideCtxMenu();
   const card=$a('aiGalleryGrid').querySelector(`.ai-card-media[data-name="${CSS.escape(filename)}"]`);
   if(card){const btn=card.querySelector('.ai-act-load-settings');if(btn)btn.click();}
  };
  if(m.querySelector('#ctxRef'))m.querySelector('#ctxRef').onclick=()=>{
   hideCtxMenu();
   const card=$a('aiGalleryGrid').querySelector(`.ai-card-media[data-name="${CSS.escape(filename)}"]`);
   if(card){const btn=card.querySelector('.ai-act-ref');if(btn)btn.click();}
  };
  if(m.querySelector('#ctxVideo'))m.querySelector('#ctxVideo').onclick=()=>{
   hideCtxMenu();
   const card=$a('aiGalleryGrid').querySelector(`.ai-card-media[data-name="${CSS.escape(filename)}"]`);
   if(card){const btn=card.querySelector('.ai-act-video');if(btn)btn.click();}
  };
  if(m.querySelector('#ctxVec'))m.querySelector('#ctxVec').onclick=async()=>{hideCtxMenu();try{toast('Görsel getiriliyor…');const d=await readLocalFile(filename,180,2048);if(!d.image)throw Error('Görsel okunamadı.');if(!window.AIVector)throw Error('Vektör Stüdyosu yüklenemedi.');await window.AIVector.fromImage(d.image,filename)}catch(e){toast('Vektöre çevrilemedi: '+e.message)}};
  if(m.querySelector('#ctxMat'))m.querySelector('#ctxMat').onclick=async()=>{hideCtxMenu();try{toast('Görsel getiriliyor…');const d=await readLocalFile(filename,180,2048);if(!d.image)throw Error('Görsel okunamadı.');if(!window.AIMaterial)throw Error('Malzeme stüdyosu yüklenemedi.');window.AIMaterial.open(d.image,filename)}catch(e){toast('Malzeme açılamadı: '+e.message)}};
  if(m.querySelector('#ctxVEdit'))m.querySelector('#ctxVEdit').onclick=async()=>{hideCtxMenu();try{toast('Video getiriliyor…');const d=await readLocalFile(filename,180);if(!d.video)throw Error('Video okunamadı.');window.AIMediaStudio?.openVideoEdit?.(d.video,filename)}catch(e){toast('Düzenleme açılamadı: '+e.message)}};
  if(m.querySelector('#ctxCont'))m.querySelector('#ctxCont').onclick=()=>{hideCtxMenu();continueVideo(filename);};
  m.querySelector('#ctxChat').onclick=()=>{
   hideCtxMenu();
   const card=$a('aiGalleryGrid').querySelector(`.ai-card-media[data-name="${CSS.escape(filename)}"]`);
   if(card){const btn=card.querySelector('.ai-act-chat');if(btn)btn.click();}
  };
  m.querySelector('#ctxDel').onclick=()=>{
   hideCtxMenu();
   // Birden çok dosya seçiliyken (sağ tıklanan da seçiliyse) hepsi silinir.
   if(galSel.has(filename)&&galSel.size>1){galDeleteMany([...galSel]);return}
   const card=$a('aiGalleryGrid').querySelector(`.ai-card-media[data-name="${CSS.escape(filename)}"]`);
   if(card){const btn=card.querySelector('.ai-act-del');if(btn)btn.click();}
  };
 }

 $a('aiGalleryGrid').addEventListener('contextmenu',e=>{
  const card=e.target.closest('.ai-card-media');
  if(!card)return;
  e.preventDefault();
  const fn=card.dataset.name||'';
  const ext=card.dataset.ext||fn.split('.').pop().toLowerCase();
  showContextMenu(e.clientX,e.clientY,fn,ext);
 });

 // Gallery Actions Delegation
 $a('aiGalleryGrid').addEventListener('click',async e=>{
  if(galJustDragged)return;
  const fav=e.target.closest('.ai-card-fav');
  if(fav){e.stopPropagation();const n=fav.dataset.name,on=!galFavs.has(n);if(on)galFavs.add(n);else galFavs.delete(n);
   fav.classList.toggle('on',on);fav.textContent=on?'♥':'♡';try{localStorage.setItem('sd-gal-favs',JSON.stringify([...galFavs]))}catch{}
   call('gallery-favs',{method:'POST',body:JSON.stringify({name:n,on})}).catch(()=>{});
   if(activeGalleryFilter==='fav')renderWorkspaceGallery();return}
  const chk=e.target.closest('.ai-card-check');
  if(chk){e.stopPropagation();const c=chk.closest('.ai-card-media');if(e.shiftKey&&galAnchor)galRange(c.dataset.name);else galToggle(c.dataset.name);return}
  const selCard=e.target.closest('.ai-card-media');
  if(selCard&&!e.target.closest('button')&&(e.ctrlKey||e.metaKey||e.shiftKey||galSel.size)){
   if(e.shiftKey)galRange(selCard.dataset.name);else galToggle(selCard.dataset.name);return;
  }
  const moreBtn=e.target.closest('.ai-act-more');
  if(moreBtn){e.stopPropagation();const r=moreBtn.getBoundingClientRect();showContextMenu(Math.max(8,r.right-220),r.bottom+4,moreBtn.dataset.name,moreBtn.dataset.ext);return}
  const saveBtn=e.target.closest('.ai-act-save');
  if(saveBtn){
   const fn=saveBtn.dataset.name;
   downloadWorkspaceFile(fn);
   return;
  }
  const delBtn=e.target.closest('.ai-act-del');
  if(delBtn){
   galDeleteMany([delBtn.dataset.name]);
   return;
  }

  // Restore settings and prompt from this image into Image Studio
  const loadSetBtn=e.target.closest('.ai-act-load-settings');
  if(loadSetBtn){
   const fn=loadSetBtn.dataset.name;
   const fileObj=galAll().find(x=>x.name===fn);
   const meta=fileObj?.meta || getFileSettings(fn);
   if(meta){
    window.AIMediaStudio&&window.AIMediaStudio.applySettings(meta);
    document.querySelector('.ai-nav-tab[data-tab="image"]').click();
    toast(`"${fn}" görselinin tüm ayarları ve promptu yüklendi!`);
   }else{
    // Try to read meta via read-local
    toast(`"${fn}" ayarları alınıyor…`);
    try{
     const d=await readLocalFile(fn+'.meta.json',60);
     let parsed=null;try{parsed=JSON.parse(d.content)}catch{}
     if(parsed)window.AIMediaStudio&&window.AIMediaStudio.applySettings(parsed);
    }catch{}
    document.querySelector('.ai-nav-tab[data-tab="image"]').click();
    toast(`Görsel Stüdyosu hazırlandı.`);
   }
   return;
  }

  // Click on View Button OR anywhere on card/thumbnail -> Open Large Preview!
  const contBtn=e.target.closest('.ai-act-cont');
  if(contBtn){continueVideo(contBtn.dataset.name);return;}
  const viewBtn=e.target.closest('.ai-act-view');
  if(viewBtn){
   const fn=viewBtn.dataset.name;const ext=viewBtn.dataset.ext;
   openLargePreview(fn, ext);
   return;
  }

  // Use as Portrait Reference
  const refBtn=e.target.closest('.ai-act-ref');
  if(refBtn){
   const fn=refBtn.dataset.name;
   toast("Portre referansı AI PC\x27den getiriliyor…");
   try{
    const parsed=await readLocalFile(fn,180,2048);
    if(!parsed.image)throw Error('Dosya görsel değil.');
    if(window.AIMediaStudio)window.AIMediaStudio.addReference(parsed.image,fn);
    toast('Görsel, Görsel Stüdyosuna referans olarak eklendi.');
   }catch(err){toast('Referans yüklenemedi: '+err.message)}
   return;
  }

  // Use as Video Reference
  const videoBtn=e.target.closest('.ai-act-video');
  if(videoBtn){
   const fn=videoBtn.dataset.name;
   toast("Video referansı AI PC\x27den getiriliyor…");
   try{
    const parsed=await readLocalFile(fn,180,2048);
    if(!parsed.image)throw Error('Dosya görsel değil.');
    if(window.AIMediaStudio)window.AIMediaStudio.setVideoStart(parsed.image,fn);
    toast('Görsel, Animasyon Stüdyosuna başlangıç karesi olarak aktarıldı.');
   }catch(err){toast('Video referansı yüklenemedi: '+err.message)}
   return;
  }

  // Add to Chat
  const chatBtn=e.target.closest('.ai-act-chat');
  if(chatBtn){
   const fn=chatBtn.dataset.name;
   toast('Dosya sohbete ekleniyor…');
   try{
    const ext=fn.split('.').pop().toLowerCase();
    const parsed=await readLocalFile(fn,180,['jpg','jpeg','png','webp'].includes(ext)?2048:0);
    const dataUri=parsed.image||parsed.video||parsed.glb||parsed.pdf;
    if(!dataUri)throw Error('Bu dosya sohbete eklenemiyor.');
    pendingAttachments.push({name:fn,data:dataUri,type:parsed.type});
    renderAttachments();
    document.querySelector('.ai-nav-tab[data-tab="chat"]').click();
    toast('Dosya sohbete eklendi!');
   }catch(err){toast('Dosya sohbete eklenemedi: '+err.message)}
   return;
  }

  // Click ANYWHERE on card (except other buttons) -> Open Large Preview!
  const card=e.target.closest('.ai-card-media');
  if(card && !e.target.closest('button')){
   const fn=card.dataset.name;
   const ext=card.dataset.ext||fn.split('.').pop().toLowerCase();
   openLargePreview(fn, ext);
  }
 });

 // Sayfa yenilenince kaldığın yere dön: AI Studio açıksa yine açılır, aynı sekme seçilir (yalnız bu tarayıcı sekmesi için).
 setTimeout(()=>{try{
  if(sessionStorage.getItem('sd-ai-open')!=='1')return;
  const t=sessionStorage.getItem('sd-ai-tab');enter();
  const b=t&&t!=='drive'&&document.querySelector(`.ai-nav-tab[data-tab="${CSS.escape(t)}"]`);if(b)b.click();
 }catch{}},400);
 window.StudioAI={call,esc,openLightbox,deleteLocalFile,refreshStatus,getState:()=>state,refreshGallery:()=>renderWorkspaceGallery(),getFiles:()=>galAll(),galDeleteMany,downloadWorkspaceFile,continueVideo,readLocalFile};
 const ready=window.studioIdentityReady?window.studioIdentityReady.then(u=>{identity=u.email||identity}).catch(()=>{}):Promise.resolve();
 ready.then(()=>{loadConvs();refreshStatus()});
})();

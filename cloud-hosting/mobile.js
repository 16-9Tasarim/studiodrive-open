// 2.13: Telefon düzeni (≤ 760 px). Masaüstü görünümüne dokunmaz.
//  • Sol menü → üst çubuktaki ☰ ile açılan çekmece (yana kayma yok)
//  • AI Studio: sohbet listesi / bulut / eşleştirme paneli “Sohbetler” düğmesiyle açılır; sekmeler üstte yapışık
//  • Sohbet: yazma kutusu tam genişlik, araçlar simge; stüdyolarda “Üret” ekranın altına sabit
//  • Dokunmatikte klavye ipuçları gizli; galeri iki sütun
(() => {
 'use strict';
 const MQ = window.matchMedia('(max-width: 760px)');
 const css = document.createElement('style');
 css.id = 'studio-mobile-css';
 css.textContent = `
@media (max-width:760px){
 html,body{overflow-x:hidden!important;max-width:100vw}
 body{padding-top:52px!important}
 /* --- üst çubuk + çekmece --- */
 #mTop{position:fixed;top:0;left:0;right:0;height:52px;z-index:900;display:flex;align-items:center;gap:8px;padding:0 10px calc(0px) 10px;padding-top:env(safe-area-inset-top);background:rgba(10,12,18,.94);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-bottom:1px solid rgba(255,255,255,.07)}
 #mTop button{background:none;border:1px solid rgba(255,255,255,.12);color:#e5e7eb;border-radius:10px;height:38px;min-width:40px;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:0 10px;font-family:inherit;font-weight:600;font-size:13px;line-height:1;cursor:pointer}
 #mTop .m-title{flex:1;min-width:0;font-family:inherit;font-weight:700;font-size:15px;line-height:1.1;color:#f1f5f9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 #mTop .m-title small{display:block;font-family:inherit;font-weight:500;font-size:11px;line-height:1.2;color:#94a3b8;margin-top:2px;overflow:hidden;text-overflow:ellipsis}
 #mTop button.on{background:#d4f84b;color:#0b0f0a;border-color:#d4f84b}
 aside{position:fixed!important;top:0!important;left:0!important;bottom:0!important;height:100dvh!important;width:min(86vw,330px)!important;max-width:330px!important;z-index:1000!important;overflow-y:auto!important;transform:translateX(-102%);transition:transform .22s ease;box-shadow:12px 0 40px rgba(0,0,0,.5);padding-top:calc(14px + env(safe-area-inset-top))!important;padding-bottom:calc(14px + env(safe-area-inset-bottom))!important}
 body.m-drawer aside{transform:none}
 #mBack{position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:999;opacity:0;pointer-events:none;transition:opacity .2s}
 body.m-drawer #mBack{opacity:1;pointer-events:auto}
 aside nav#sources{flex-direction:column!important;flex-wrap:nowrap!important;overflow:visible!important}
 aside nav#sources>button{width:100%!important;justify-content:flex-start!important}
 aside .aside-bottom{display:block!important}
 main{margin-left:0!important;width:100%!important;max-width:100vw!important;padding-left:12px!important;padding-right:12px!important;box-sizing:border-box}
 .toolbar{flex-wrap:wrap!important}
 .toolbar-end{flex-wrap:wrap!important;gap:6px!important}
 .keyboard-hint,.search-scope-note{display:none!important}
 /* --- AI Studio --- */
 #aiStudio{padding:0!important}
 #aiStudio .ai-side{display:none!important}
 #aiStudio.m-side .ai-side{display:block!important;margin-bottom:10px}
 #aiStudio .ai-main{width:100%!important;max-width:100%!important;min-width:0!important;border-radius:12px;height:auto!important;min-height:0!important;overflow:visible!important}
 #aiStudio .ai-nav-tabs{overflow-x:auto!important;flex-wrap:nowrap!important;scrollbar-width:none;-webkit-overflow-scrolling:touch;background:inherit;background-color:#0d1017;-webkit-mask-image:linear-gradient(90deg,#000 88%,transparent);mask-image:linear-gradient(90deg,#000 88%,transparent)}
 #aiStudio .ai-nav-tabs::-webkit-scrollbar{display:none}
 #aiStudio .ai-nav-tab{flex:0 0 auto!important;padding:0 12px!important;font-size:13px!important}
 #mAiBar{display:flex;gap:8px;align-items:center;margin:0 0 10px}
 #mAiBar button{flex:1;height:38px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#e5e7eb;font-family:inherit;font-weight:600;font-size:13px;display:inline-flex;align-items:center;justify-content:center;gap:6px}
 #mAiBar .ai-status{flex:0 0 auto}
 /* sohbet */
 #aiStudio .ai-workspace{display:block!important;height:auto!important;min-height:0!important}
 #aiStudio .ai-chat-column{height:calc(100dvh - 168px - env(safe-area-inset-bottom))!important;min-height:420px;display:flex!important;flex-direction:column}
 #aiStudio .ai-top{flex-wrap:wrap!important;gap:6px!important;padding:8px 10px!important}
 #aiStudio .ai-top #aiModel{flex:1 1 100%!important;width:100%!important;max-width:none!important;height:40px;font-size:14px}
 #aiStudio .ai-guide-tip{display:none!important}
 #aiStudio .ai-guide-badge{font-size:11px!important;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 #aiStudio .ai-top-actions{display:flex!important;gap:6px!important;width:100%;overflow-x:auto;scrollbar-width:none}
 #aiStudio .ai-top-actions::-webkit-scrollbar{display:none}
 #aiStudio .ai-tool-pill{flex:0 0 auto!important;font-size:12px!important;height:34px;padding:0 10px!important;white-space:nowrap}
 #aiStudio .ai-log{flex:1 1 auto;min-height:0;overflow-y:auto;padding:12px 10px!important}
 #aiStudio .ai-hero h3{font-size:19px!important}
 #aiStudio .ai-hero-grid{grid-template-columns:1fr 1fr!important;gap:8px!important}
 #aiStudio .ai-hero-card{padding:10px!important}
 #aiStudio .ai-hero-card-desc{display:none}
 #aiStudio .ai-hero-card-title{font-size:13px!important}
 #aiStudio .ai-compose{padding:8px 8px calc(8px + env(safe-area-inset-bottom))!important}
 #aiStudio .ai-compose-row{display:grid!important;grid-template-columns:40px 40px 1fr auto;grid-template-areas:"in in in in" "at dr . go";gap:6px!important;align-items:center}
 #aiStudio #aiInput{grid-area:in;width:100%!important;min-height:44px;font-size:16px!important;box-sizing:border-box}
 #aiStudio #aiAttachBtn{grid-area:at;height:40px;width:40px}
 #aiStudio #aiDriveQuickBtn{grid-area:dr;height:40px;width:40px;font-size:0!important;padding:0!important;justify-content:center}
 #aiStudio #aiSend{grid-area:go;height:40px;min-width:96px}
 #aiStudio .ai-preview-column.open,#aiStudio .ai-preview-column.active{position:fixed!important;inset:52px 0 0 0!important;z-index:800!important;display:flex!important}
 /* stüdyolar */
 .ams{padding:10px 2px 96px!important}
 .ams-head{gap:8px!important}
 .ams-h p{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12px!important}
 .ams-h h3{font-size:17px!important}
 .ams-caps{gap:4px!important}
 .ams-cap{font-size:10.5px!important;padding:3px 7px!important}
 .ams-modes{-webkit-mask-image:linear-gradient(90deg,#000 85%,transparent);mask-image:linear-gradient(90deg,#000 85%,transparent);-webkit-overflow-scrolling:touch}
 .ams-mode{flex:0 0 auto!important;white-space:nowrap}
 .ams-grid{grid-template-columns:1fr!important;gap:12px!important}
 .ams-card{padding:12px!important}
 .ams-styles{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:6px!important;max-height:300px!important}
 .ams-style span{font-size:10.5px!important}
 .ams-formats{grid-template-columns:repeat(5,1fr)!important}
 .ams-ta,.ams-in,.ams-sel,textarea,input[type=text],input[type=search],select{font-size:16px!important}
 .ams-go{position:fixed!important;left:10px!important;right:10px!important;bottom:calc(10px + env(safe-area-inset-bottom))!important;width:auto!important;z-index:700!important;box-shadow:0 10px 30px rgba(0,0,0,.55),0 0 0 1px rgba(0,0,0,.4)!important}
 .ai-extra-panel:not(.active) .ams-go{display:none!important}
 .ams-side-foot{position:static!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;transform:none!important;background:none!important;border:0!important;padding:0!important;margin:0!important;box-shadow:none!important}
 .ams-results{grid-template-columns:1fr!important}
 .ams-chips .ams-chip{font-size:12px!important}
 /* galeri */
 .ai-gallery-grid{grid-template-columns:1fr 1fr!important;gap:8px!important}
 .ai-card-name{font-size:12px!important}
 .ai-card-meta{font-size:10.5px!important}
 #aiStudio .ai-card-actions .ai-action-btn.primary{font-size:0!important;padding:0!important;flex:0 0 34px!important;width:34px!important;gap:0!important}
 #aiStudio .ai-card-actions .ai-action-btn:not(.primary){flex:0 0 30px!important;width:30px!important}
 .ai-card-actions .ai-action-btn.primary .ai-ic{width:16px;height:16px}
 .ai-card-actions{justify-content:space-between!important}
 #aiStudio .ai-search-bar{display:flex!important;gap:6px!important}
 #aiStudio .ai-search-bar input{flex:1 1 auto!important;min-width:0!important;width:auto!important}
 #aiStudio .ai-search-bar button{flex:0 0 auto!important;padding:0 12px!important}
 #aiStudio .ai-file-item{flex-wrap:wrap!important}
 #aiStudio .ai-file-actions{width:100%;justify-content:flex-end}
 /* ⋯ / sağ tık menüsü: alttan açılan panel */
 .ai-ctx-menu{position:fixed!important;left:8px!important;right:8px!important;top:auto!important;bottom:calc(8px + env(safe-area-inset-bottom))!important;width:auto!important;max-height:70dvh;overflow:auto;z-index:2000!important;border-radius:14px!important}
 .ai-ctx-menu .ai-ctx-item{padding:12px 12px!important;font-size:15px!important}
 /* diyaloglar */
 dialog{max-width:calc(100vw - 16px)!important;width:calc(100vw - 16px)!important;max-height:calc(100dvh - 24px)!important;overflow:auto}
}
@media (hover:none){
 .ai-gal-hint,.ams kbd,.ams-kbd,#aiStudio kbd{display:none!important}
}
`;
 document.head.append(css);

 let built = false;
 function build() {
  if (built || !MQ.matches) return;
  built = true;
  const aside = document.querySelector('aside');
  // Üst çubuk
  const top = document.createElement('div'); top.id = 'mTop';
  top.innerHTML = `<button type="button" id="mMenu" aria-label="Menü"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
   <div class="m-title">StudioDrive<small id="mWhere">Ana dizinler</small></div>
   <button type="button" id="mAi" aria-label="AI Studio"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2.8 20.5 7.5v9L12 21.2 3.5 16.5v-9z"/><path d="M3.8 7.6 12 12.2l8.2-4.6M12 12.2v8.8"/></svg>AI</button>`;
  document.body.prepend(top);
  const back = document.createElement('div'); back.id = 'mBack'; document.body.append(back);
  const close = () => document.body.classList.remove('m-drawer');
  top.querySelector('#mMenu').onclick = () => document.body.classList.toggle('m-drawer');
  back.onclick = close;
  top.querySelector('#mAi').onclick = () => { close(); document.getElementById('aiNav')?.click(); };
  // AI Studio açılınca masaüstü kodu mesaj kutusuna odaklanır; telefonda bu, sayfayı en alta (ve klavyeyi açarak) kaydırıyordu.
  const settle = () => setTimeout(() => { const a = document.activeElement; if (a && /^(TEXTAREA|INPUT)$/.test(a.tagName)) a.blur(); window.scrollTo(0, 0); document.documentElement.scrollLeft = 0; }, 80);
  document.getElementById('aiNav')?.addEventListener('click', settle);
  top.querySelector('#mAi').addEventListener('click', settle);
  // Çekmecede bir yere dokununca (gezinme düğmeleri) kapanır
  aside?.addEventListener('click', e => { if (e.target.closest('button,a') && !e.target.closest('.account-bar input')) setTimeout(close, 60); });
  // Kaydırarak kapatma
  let sx = null;
  aside?.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
  aside?.addEventListener('touchend', e => { if (sx != null && sx - e.changedTouches[0].clientX > 60) close(); sx = null; }, { passive: true });
  // Başlık: hangi bölümdeyiz
  const where = () => {
   const ai = document.getElementById('aiStudio');
   const aiOn = ai && ai.offsetParent !== null && getComputedStyle(ai).display !== 'none';
   const mb = top.querySelector('#mAi'); if (mb.classList.contains('on') !== !!aiOn) mb.classList.toggle('on', !!aiOn);
   let t = 'Ana dizinler';
   if (aiOn) { const tab = document.querySelector('.ai-nav-tab.active'); t = 'AI Studio' + (tab ? ' · ' + tab.textContent.trim() : ''); }
   else { const a = document.querySelector('aside nav#sources > button.active, aside .trash-nav.active'); const addr = document.querySelector('.explorer-address input, #address, .explorer-address'); t = (a ? a.textContent.trim() : '') || 'StudioDrive'; }
   const w = top.querySelector('#mWhere'); if (w.textContent !== t) w.textContent = t;
  };
  // Seyrek güncelleme: başka betiklerin gözlemcileriyle döngüye girmesin.
  let pending = 0;
  const schedule = () => { if (pending) return; pending = setTimeout(() => { pending = 0; where(); }, 250); };
  document.addEventListener('click', schedule, true);
  window.addEventListener('popstate', schedule);
  setInterval(where, 2000);
  where();
  setupAi();
 }
 function setupAi() {
  const ai = document.getElementById('aiStudio');
  const main = ai?.querySelector('.ai-main');
  if (!ai || !main) { setTimeout(setupAi, 500); return; }
  if (document.getElementById('mAiBar')) return;
  const bar = document.createElement('div'); bar.id = 'mAiBar';
  bar.innerHTML = `<button type="button" id="mAiSide"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20.5 11.5a8 8 0 0 1-11.7 7.1L3.5 20l1.4-4.6A8 8 0 1 1 20.5 11.5z"/></svg> Sohbetler ve ayarlar</button><button type="button" id="mAiNew">+ Yeni sohbet</button>`;
  ai.insertBefore(bar, ai.firstChild);
  const inp = document.getElementById('aiInput'); if (inp) inp.placeholder = 'Mesajını yaz…';
  bar.querySelector('#mAiSide').onclick = () => ai.classList.toggle('m-side');
  bar.querySelector('#mAiNew').onclick = () => { document.getElementById('aiNew')?.click(); ai.classList.remove('m-side'); document.querySelector('.ai-nav-tab[data-tab="chat"]')?.click(); };
  // Sohbet listesinden seçim yapılınca panel kapanır
  ai.querySelector('.ai-side')?.addEventListener('click', e => { if (e.target.closest('.ai-conv, [data-conv], .ai-conv-item')) ai.classList.remove('m-side'); });
  // Sekme değişince sayfa en üste (sekme çubuğu görünür kalsın)
  main.querySelector('.ai-nav-tabs')?.addEventListener('click', e => { const b = e.target.closest('.ai-nav-tab'); if (!b) return; b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); window.scrollTo({ top: Math.max(0, main.getBoundingClientRect().top + scrollY - 58) }); });
 }
 if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
 MQ.addEventListener?.('change', () => { if (MQ.matches) build(); });
})();

(() => {
 const cross='<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg>';
 const style=document.createElement('style');style.textContent=`
 .toolbar{display:flex!important;align-items:center!important;flex-wrap:wrap!important;gap:8px!important}
 .toolbar .nav-arrows,.toolbar .toolbar-end,.toolbar .toolbar-upload-actions,.toolbar .view-actions{display:flex!important;align-items:center!important;gap:8px!important;margin:0!important;min-width:0}
 .toolbar .toolbar-end{flex:0 1 auto!important;flex-wrap:wrap!important;justify-content:flex-end!important}
 .toolbar .nav-arrows,.toolbar .toolbar-upload-actions,.toolbar .view-actions{flex-shrink:0!important}
 .toolbar button,.toolbar select{box-sizing:border-box!important;height:32px!important;min-height:32px!important;max-height:32px!important;margin:0!important;vertical-align:middle!important;line-height:1.2!important;flex-shrink:0!important}
 .toolbar button{display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:5px!important;padding:5px 9px!important;font-size:11px!important}
 .toolbar button .ui-icon{display:block;width:16px!important;height:16px!important;flex:0 0 16px;margin:0!important}
 .toolbar .explorer-address{flex:1 1 180px!important;gap:8px!important}.toolbar .explorer-address input:focus,.toolbar .explorer-address input:focus-visible{outline:2px solid #abb9ca!important;outline-offset:-2px!important;box-shadow:none!important;border-color:#899bb1!important}.toolbar .explorer-address input{height:32px!important}
 .toolbar .explorer-address button{width:32px!important;flex-basis:32px!important}
 .toolbar .view-toggle{display:inline-flex!important;align-items:center!important;height:32px!important;flex-shrink:0!important;gap:0!important;margin:0!important}
 .toolbar .view-toggle button{border-radius:0!important}.toolbar .view-toggle button:first-child{border-radius:7px 0 0 7px!important}.toolbar .view-toggle button:last-child{border-radius:0 7px 7px 0!important}
 .toolbar #sortControl{width:120px;max-width:120px!important;padding:5px 8px!important}
 dialog .dialog-close-universal{position:sticky!important;top:0!important;float:right!important;z-index:12!important;display:flex!important;align-items:center!important;justify-content:center!important;width:30px!important;min-width:30px!important;height:30px!important;min-height:30px!important;padding:0!important;margin:0 0 8px 8px!important;border-radius:7px!important;background:#202a37!important;border:1px solid #566478!important;color:#ecf0f6!important;cursor:pointer!important;line-height:1!important;box-sizing:border-box!important}
 dialog .dialog-close-universal .ui-icon,.tools-more .popover-close .ui-icon{width:16px!important;height:16px!important;margin:0!important;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
 .tools-more[open]>div>.popover-close{grid-column:1/-1;justify-self:end;display:flex!important;align-items:center;justify-content:center;width:28px!important;height:28px!important;min-height:28px!important;margin:0!important;padding:0!important;border:1px solid #586578!important;border-radius:7px}
 @media(max-width:1200px){.toolbar .toolbar-end{flex:1 1 100%!important;justify-content:flex-start!important}}
 @media(max-width:600px){.toolbar .toolbar-end{gap:6px!important}.toolbar button{padding:5px 7px!important;font-size:10px!important}.toolbar .view-actions{flex-wrap:wrap;gap:6px!important}.toolbar .view-toggle button span{display:none}.toolbar .view-toggle button{width:34px!important}}
 aside #sources{flex:0 0 auto!important;max-height:none!important;height:auto!important;overflow:visible!important}aside>.account-bar{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:5px!important;padding-top:8px!important;margin-top:8px!important}aside>.account-bar>span,aside>.account-bar>small{grid-column:1/-1}aside>.account-bar button{display:flex!important;align-items:center!important;justify-content:center!important;width:100%!important;height:30px!important;min-height:30px!important;padding:5px!important}aside>.account-bar button .ui-icon{width:17px;height:17px;margin:0;fill:none;stroke:currentColor;stroke-width:1.8}aside .studio-brand{margin-bottom:14px!important}aside #sources button{padding-top:9px!important;padding-bottom:9px!important;margin:3px 0!important}aside .aside-bottom{padding:10px 0!important}
`;document.head.append(style);
 document.querySelector('.toolbar-end>div:last-child')?.classList.add('view-actions');
 function decorate(){
  for(const b of document.querySelectorAll('aside>.account-bar button')){
   const label=b.getAttribute('aria-label')||b.textContent.trim();if(!label)continue;b.title=label;b.setAttribute('aria-label',label);
   const key=label.includes('koruma')||label.includes('Koruma')?'shield':label.includes('Çıkış')?'logout':'users';
   if(b.dataset.compactIcon===key)continue;b.dataset.compactIcon=key;
   const paths={shield:'<path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6Z"/>',logout:'<path d="M9 4H4v16h5M10 12h11m-4-4 4 4-4 4"/>',users:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M17 5a3 3 0 0 1 0 6M21 21v-3a6 6 0 0 0-3-5"/>'};b.innerHTML='<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">'+paths[key]+'</svg>';
  }

  for(const dialog of document.querySelectorAll('dialog')){
   const existing=dialog.querySelector('.dialog-close-universal');if(existing){if(dialog.firstElementChild!==existing)dialog.prepend(existing);continue;}
   let button=[...dialog.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Kapat'||b.textContent.trim()==='Kapat'||/\.close\(\)\s*;?\s*$/.test(b.getAttribute('onclick')||''));
   if(!button){button=document.createElement('button');button.type='button';button.onclick=()=>dialog.close();dialog.prepend(button);}
   button.type='button';if(dialog.firstElementChild!==button)dialog.prepend(button);button.classList.add('dialog-close-universal');button.setAttribute('aria-label','Kapat');button.title='Kapat · Esc';button.innerHTML=cross;
  }
  const tools=document.querySelector('.tools-more'),popup=tools?.querySelector(':scope>div');
  if(popup&&!popup.querySelector('.popover-close')){const close=document.createElement('button');close.type='button';close.className='popover-close';close.setAttribute('aria-label','Araçları kapat');close.innerHTML=cross;close.onclick=()=>{tools.open=false;tools.querySelector('summary')?.focus();};popup.prepend(close);}
 }
 decorate();new MutationObserver(decorate).observe(document.body,{childList:true,subtree:true});
 document.addEventListener('pointerdown',event=>{const menu=document.querySelector('.tools-more[open]');if(menu&&!menu.contains(event.target))menu.open=false;});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'){const menu=document.querySelector('.tools-more[open]');if(menu)menu.open=false;}});
})();

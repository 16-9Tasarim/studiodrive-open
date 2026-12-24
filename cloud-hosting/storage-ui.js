(() => {
 const panel=document.createElement('section');panel.id='driveStorage';panel.hidden=true;
 const heading=document.createElement('div');heading.className='storage-heading';
 const title=document.createElement('strong');title.textContent='Google Drive alanı';
 const refresh=document.createElement('button');refresh.type='button';refresh.title='Depolama bilgisini yenile';refresh.setAttribute('aria-label','Depolama bilgisini yenile');refresh.innerHTML=svgIcon('refresh');heading.append(title,refresh);
 const summary=document.createElement('p');summary.setAttribute('role','status');
 const progress=document.createElement('progress');progress.max=100;progress.setAttribute('aria-label','Google hesabı depolama doluluğu');
 const details=document.createElement('p');details.className='storage-detail';
 panel.append(heading,summary,progress,details);
 panel.title='Kullanılan ve kalan alan Google hesabının toplam kotasıdır; Gmail ve Google Fotoğraflar kullanımını da kapsayabilir. Drive dosyaları ayrıca gösterilir. Paylaşılan dosyalar dosya sahibinin kotasını kullanabilir.';
 document.querySelector('.aside-bottom').prepend(panel);
 const style=document.createElement('style');style.textContent='#driveStorage[hidden]{display:none!important}#driveStorage{margin:0 0 12px;padding:0 0 10px;border-bottom:1px solid #ffffff15;font-size:11px;line-height:1.5;min-width:0}#driveStorage .storage-heading{display:flex;align-items:center;justify-content:space-between;gap:6px}#driveStorage strong{font-size:11px;color:#d7dfe9}#driveStorage button{display:inline-flex;align-items:center;justify-content:center;padding:4px;min-height:24px;width:24px;margin:0;background:transparent;border:0}#driveStorage button .ui-icon{width:13px;height:13px;margin:0}#driveStorage p{margin:4px 0;overflow-wrap:anywhere;white-space:pre-line;color:#c0ccd9}#driveStorage .storage-detail{font-size:10px;color:#8f9db1}#driveStorage progress{display:block;width:100%;height:5px;border:0;border-radius:3px;overflow:hidden;background:#303b49;accent-color:#63baa0}#driveStorage progress::-webkit-progress-bar{background:#303b49}#driveStorage progress::-webkit-progress-value{background:#63baa0}#driveStorage.nearly-full progress::-webkit-progress-value{background:#dbb15f}#driveStorage.full progress::-webkit-progress-value{background:#e27c7c}#driveStorage progress[hidden]{display:none}';document.head.append(style);
 const memo=new Map(),pending=new Map();let generation=0;
 const bytes=n=>{if(n==null)return 'Bilinmiyor';const units=['B','KB','MB','GB','TB','PB'];let i=0;while(n>=1024&&i<units.length-1){n/=1024;i++}return n.toLocaleString('tr-TR',{maximumFractionDigits:i>0?2:0})+' '+units[i];};
 async function show(force=false){
  const seq=++generation,source=selected,s=src[source],key=s?.path;
  const visible=!window.isHomeView&&s?.provider==='google';panel.hidden=!visible;if(!visible)return;
  const cached=memo.get(key);if(!cached){summary.textContent='Depolama okunuyor…';details.textContent='';progress.hidden=true;}
  function paint(d){if(seq!==generation||selected!==source||src[selected]?.path!==key)return;
   summary.textContent='Kullanılan: '+bytes(d.used)+' / '+(d.limit===null?'Limit belirtilmemiş':bytes(d.limit))+'\nKalan: '+bytes(d.free);
   details.textContent='Drive dosyaları: '+bytes(d.driveUsed)+' · Google çöp kutusu: '+bytes(d.driveTrash)+'\nHesap toplamı · '+new Date(d.checked*1000).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'});
   progress.hidden=d.percent===null;progress.value=d.percent??0;progress.setAttribute('aria-valuetext',(d.percent??0).toLocaleString('tr-TR',{maximumFractionDigits:1})+'% dolu');panel.classList.toggle('nearly-full',d.percent>=90);panel.classList.toggle('full',d.percent>=98);
  }
  if(cached)paint(cached);
  if(!force&&cached&&Date.now()-cached.received<300000)return;
  refresh.disabled=true;
  try{
   if(!pending.has(key))pending.set(key,api('/api/storage?source='+source+(force?'&refresh=1':'')));
   const d=await pending.get(key);memo.set(key,{...d,received:Date.now()});paint(d);
  }catch(e){if(seq!==generation)return;summary.textContent=cached?'Son bilinen bilgi gösteriliyor.':'Depolama bilgisi alınamadı.';details.textContent=e.message+' · Yenile düğmesini kullanın.';}
  finally{pending.delete(key);refresh.disabled=false;}
 }
 refresh.onclick=()=>show(true);
 const previousLoad=load;load=async function(...args){void show();return previousLoad.apply(this,args);};
 const previousUpload=uploadFiles;uploadFiles=async function(...args){try{return await previousUpload.apply(this,args);}finally{memo.clear();void show(true);}};
 document.addEventListener('studio-files-changed',()=>{memo.clear();void show(true);});
 void show();setInterval(()=>{if(!document.hidden&&!panel.hidden)void show();},60000);
})();

// Application dialogs replace browser confirm/prompt without blocking the page.
(() => {
 let queue = Promise.resolve();
 function ask(message, value, inputMode) {
  const next = queue.then(() => new Promise(resolve => {
   const previous = document.activeElement;
   const dialog = document.createElement('dialog'); dialog.className = 'studio-question';
   dialog.setAttribute('aria-labelledby','studioQuestionTitle');
   const title = document.createElement('h2'); title.id = 'studioQuestionTitle'; title.textContent = inputMode ? 'StudioDrive · Bilgi girin' : 'StudioDrive · İşlemi onayla';
   const form = document.createElement('form');
   const label = document.createElement('label'); label.textContent = message;
   const input = document.createElement('input'); input.type = 'text'; input.value = value || ''; input.autocomplete = 'off';
   if (inputMode) label.append(input);
   const actions = document.createElement('div'); actions.className = 'studio-question-actions';
   const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Vazgeç';
   const ok = document.createElement('button'); ok.type = 'submit'; ok.textContent = inputMode ? 'Tamam' : 'Onayla';
   ok.className = 'studio-question-ok'; actions.append(cancel,ok); form.append(label,actions); dialog.append(title,form);
   let result = inputMode ? null : false;
   cancel.onclick = () => dialog.close();
   form.onsubmit = event => {event.preventDefault(); result = inputMode ? input.value : true; dialog.close();};
   dialog.addEventListener('close', () => {dialog.remove(); if (previous?.isConnected) previous.focus(); resolve(result);},{once:true});
   document.body.append(dialog); dialog.showModal();
   if (inputMode) {input.focus(); input.select();} else cancel.focus();
  }));
  queue = next.then(() => undefined, () => undefined); return next;
 }
 window.studioConfirm = message => ask(message, '', false);
 window.studioPrompt = (message, value = '') => ask(message, value, true);
 const style = document.createElement('style'); style.textContent = '.studio-question{width:min(480px,calc(100vw - 28px));max-height:80vh;overflow:auto;padding:24px;background:#171e28;color:#e4e9f1;border:1px solid #465263;border-radius:14px;box-shadow:0 18px 80px #0008;font:13px/1.6 system-ui}.studio-question::backdrop{background:#070a10b8;backdrop-filter:blur(3px)}.studio-question h2{font-size:17px;margin:0 0 16px}.studio-question label{display:block;white-space:pre-wrap;overflow-wrap:anywhere}.studio-question input{display:block;width:100%;box-sizing:border-box;padding:10px;margin:12px 0 0;background:#0e141c;color:#e4e9f1;border:1px solid #536174;border-radius:8px;font:inherit}.studio-question-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:22px}.studio-question button{width:auto;min-width:84px;padding:8px 14px;margin:0;background:#252f3d;color:#eef2f7;border:1px solid #596779;border-radius:8px;cursor:pointer;font:inherit}.studio-question .studio-question-ok{background:#46566a}.studio-question button:focus-visible{outline:2px solid #b5c8df;outline-offset:3px}';
 document.head.append(style);
})();

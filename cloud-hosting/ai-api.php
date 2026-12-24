<?php
declare(strict_types=1);
// AI Studio browser API. Requires a StudioDrive account session; the Mac running
// Ollama is never reachable from the internet, it polls ai-bridge.php instead.
$cfg=require __DIR__.'/studio-config.php';
session_name('STUDIODRIVECLOUD');session_set_cookie_params(['secure'=>true,'httponly'=>true,'samesite'=>'Lax','path'=>'/']);session_start();
header('X-Content-Type-Options: nosniff');header('X-Frame-Options: SAMEORIGIN');header("Content-Security-Policy: frame-ancestors 'self'");header('Strict-Transport-Security: max-age=31536000');header('Referrer-Policy: no-referrer');header('Cache-Control: no-store');
require_once __DIR__.'/accounts.php';
require_once __DIR__.'/ai-support.php';
require_once __DIR__.'/ai-cloud.php';
function aiReply(array $d,int $status=200):never{http_response_code($status);header('Content-Type: application/json; charset=utf-8');echo json_encode($d,JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE);exit;}
$route=(string)($_GET['route']??'');
$mutating=['chat','cancel','cancel-job','pair','unpair','save-local','generate-image','generate-video','enhance-prompt','delete-local','read-local','generate-3d','generate-audio','cloud-settings-save','cloud-models','cloud-media-delete'];
if(in_array($route,$mutating,true)&&$_SERVER['REQUEST_METHOD']!=='POST')aiReply(['error'=>'POST gerekli.'],405);
$account=currentAccount();
if(!$account)aiReply(['error'=>'E-posta hesabınızla giriş yapın.'],401);
if($_SERVER['REQUEST_METHOD']==='POST'&&!securitySameOrigin())aiReply(['error'=>'Geçersiz istek.'],403);
session_write_close();
$body=[];
if($_SERVER['REQUEST_METHOD']==='POST'){$cap=in_array($route,['generate-image','generate-video','generate-3d','generate-audio','save-local'],true)?AI_GEN_BODY_MAX:AI_MAX_TOTAL*4+65536;$len=(int)($_SERVER['CONTENT_LENGTH']??0);if($len>$cap)aiReply(['error'=>'İstek çok büyük. Referans görselleri küçültüp tekrar deneyin.'],413);$raw=file_get_contents('php://input',false,null,0,$cap);$body=json_decode((string)$raw,true);if(!is_array($body))$body=[];}
$email=$account['email'];

if($route==='status'){
 $out=aiLock(function()use($account,$email){aiHousekeeping();$ws=aiWorkspace();$c=aiCaps();if(empty($account['owner'])){$ws=array_values(array_filter($ws,fn($w)=>empty($w['meta']['adult_only'])&&($w['meta']['mode']??'')!=='adult'&&!str_starts_with((string)($w['name']??''),'Adult_')));unset($c['big_love'],$c['lustify'],$c['bigasp']);}return ['jobs'=>aiActiveJobs($email),'online'=>aiOnline(),'models'=>aiModels(),'caps'=>$c,'cloud'=>cloudPublic(),'owner'=>$account['owner'],'paired'=>$account['owner']?aiPaired():null,'workspace'=>$ws];});
 // 2.18.13: çalışma alanı (küçük resimlerle ≈1 MB) istemcideki ile aynıysa yeniden gönderilmez (?ws=<imza>).
 $sig=md5((string)json_encode(array_map(function($w){if(isset($w['thumb']))$w['thumb']=strlen((string)$w['thumb']);return $w;},(array)$out['workspace']),JSON_INVALID_UTF8_SUBSTITUTE|JSON_PARTIAL_OUTPUT_ON_ERROR));
 $out['wsSig']=$sig;if(($_GET['ws']??'')===$sig){$out['workspace']=null;$out['wsSame']=true;}
 aiReply($out);
}

// 2.18.14 Kullanım: bu ayın sayaçları + kalan hesap kredisi + uyarı sınırları (yalnız yönetici).
if($route==='usage'){
 if(empty($account['owner']))aiReply(['error'=>'Yalnız yönetici görebilir.'],403);
 if($_SERVER['REQUEST_METHOD']==='POST'){
  $in=is_array($body['limits']??null)?$body['limits']:[];$clean=[];foreach($in as$k=>$v){$k=preg_replace('/[^a-z0-9_:.-]/i','',(string)$k);if($k!==''&&is_numeric($v)&&$v>0&&count($clean)<40)$clean[$k]=round((float)$v,2);}
  aiLock(function()use($clean){aiWrite('usage-limits.json',$clean);});
 }
 aiReply(aiLock(fn()=>aiUsageView()));
}

// Bulut medya arşivi: yalnız oturum sahibinin kendi dosyaları.
if($route==='cloud-media')aiReply(['files'=>cmList($email)]);
if($route==='cloud-file')cmServe($email,(string)($_GET['name']??''),!empty($_GET['thumb']),!empty($_GET['dl']));
if($route==='cloud-media-delete'){$names=$body['names']??[];if(!is_array($names))$names=[];aiReply(['deleted'=>cmDelete($email,$names)]);}

if($route==='chat'){
 $model=(string)($body['model']??'');$messages=$body['messages']??null;
 if(!is_array($messages)||!$messages)aiReply(['error'=>'Mesaj boş.'],400);
 if(count($messages)>AI_MAX_MESSAGES)$messages=array_slice($messages,-AI_MAX_MESSAGES);
 $clean=[];$total=0;
 foreach(array_values($messages)as$m){
  $role=$m['role']??'';$content=$m['content']??'';
  if(!in_array($role,['user','assistant'],true)||!is_string($content))aiReply(['error'=>'Geçersiz mesaj biçimi.'],400);
  if(mb_strlen($content,'UTF-8')>AI_MAX_CHARS)aiReply(['error'=>'Bir mesaj en fazla '.AI_MAX_CHARS.' karakter olabilir.'],413);
  $total+=mb_strlen($content,'UTF-8');$clean[]=['role'=>$role,'content'=>$content];
 }
 if($total>AI_MAX_TOTAL)aiReply(['error'=>'Sohbet çok uzun. Yeni sohbet başlatın.'],413);
 if(end($clean)['role']!=='user')aiReply(['error'=>'Son mesaj kullanıcıdan olmalı.'],400);
 // İnternette ara: Google Arama bağlantılı Gemini yanıtlar (seçili model ne olursa olsun).
 // Bulut model seçiliyse Gemini (Google Arama bağlantılı); yerel model seçiliyse AI PC ücretsiz web aramasıyla yanıtlar.
 $wantWeb=!empty($body['web']);
 $web=$wantWeb&&str_starts_with($model,'cloud:')&&cloudHas('gemini');
 if($web)$model='cloud:gemini';
 $localWeb=$wantWeb&&!str_starts_with($model,'cloud:');
 // Yerel model + internet: arama Google'da yapılır (Gemini “Google Arama ile temellendirme”); kaynaklı not AI PC'ye gider, yanıtı yerel model yazar.
 $webCtx='';
 if($localWeb&&cloudHas('gemini')){
  $lastQ='';foreach(array_reverse($clean)as$m)if($m['role']==='user'){$lastQ=$m['content'];break;}
  $lastQ=preg_replace('/^\[Bağlam[^\]]*\]\s*/u','',$lastQ);$lastQ=preg_replace('/--- Eklenen Dosya:.*?\n---/su',' ',$lastQ);$lastQ=mb_substr(trim($lastQ),-1500,null,'UTF-8');
  if($lastQ!==''){
   $tz=new DateTimeZone('Europe/Istanbul');$nowS=(new DateTime('now',$tz))->format('d.m.Y H:i');
   $g=cloudText('gemini',[['role'=>'user','content'=>"Şu soruyu Google'da araştır ve yanıt yazacak başka bir asistan için Türkçe, maddeli, olgulara dayalı bir araştırma notu çıkar (tarih, rakam, isim ve güncel durumları belirt; yorum ekleme):\n\n".$lastQ]],'Şu anki tarih ve saat: '.$nowS.' (Europe/Istanbul). Yalnız Google Arama sonuçlarındaki bilgileri kullan.',2500,true);
   if(!empty($g['text']))$webCtx="GOOGLE ARAMA NOTU (".$nowS."; güncel bilgi — yanıtta bunu kullan, sonda “Kaynaklar:” başlığıyla bağlantıları ver, notta olmayan bilgiyi uydurma):\n\n".mb_substr($g['text'],0,12000,'UTF-8');
  }
 }
 if(str_starts_with($model,'cloud:')){
  $prov=substr($model,6);
  if(!cloudHas($prov))aiReply(['error'=>'Bu bulut modeli ayarlı değil. Yönetici AI Studio › Bulut API ayarlarından anahtar eklemeli.'],400);
  $busyChat=aiLock(function()use($email){foreach(aiJobs()as$j)if($j['email']===$email&&$j['type']==='chat'&&in_array($j['status'],['queued','running'],true))return true;return false;});
  if($busyChat)aiReply(['error'=>'Önceki yanıt tamamlanmadan yeni istek gönderilemez.'],409);
  $st=cloudStart($email,'chat',['model'=>$model]);
  if(isset($st['error']))aiReply(['error'=>$st['error']],$st['status']);
  cloudDetach($st);
  $tz=new DateTimeZone('Europe/Istanbul');$nowS=(new DateTime('now',$tz))->format('d.m.Y H:i');
  $sys='Şu anki tarih ve saat: '.$nowS.' (Europe/Istanbul). Sen bir yaratıcı stüdyonun (animasyon, grafik tasarım, fotomontaj, film/storyboard) yaratıcı asistanısın. Kullanıcı açıkça başka bir dil veya biçim istemedikçe onun dilinde yanıt ver; istenen dil ve biçime kesinlikle uy.';
  if($web)$sys.=' Güncel bilgi gereken sorularda Google Arama sonuçlarını kullan ve tarihleri belirt.';
  $r=cloudText($prov,$clean,$sys,12000,$web);
  cloudFinish($st['id'],$r['text']??null,$r['error']??null);exit;
 }
 $result=aiLock(function()use($model,$clean,$email,$localWeb,$webCtx){
  aiHousekeeping();
  if(!aiOnline())return ['error'=>'AI PC şu anda çevrimdışı.','status'=>503];
  if(!in_array($model,aiModels(),true))return ['error'=>'Bu model kullanılabilir değil.','status'=>400];
  $now=time();
  foreach(aiJobs()as$j){if($j['email']===$email&&($j['type']??'chat')==='chat'&&in_array($j['status'],['queued','running'],true))return ['error'=>'Önceki sohbet yanıtı tamamlanmadan yeni mesaj gönderilemez.','status'=>409];}
  $rate=aiRead('rate.json');$rows=array_values(array_filter($rate[hash('sha256',$email)]??[],fn($t)=>$t>$now-AI_RATE_WINDOW));
  if(count($rows)>=AI_RATE_MAX)return ['error'=>'Çok fazla istek. Birkaç dakika sonra tekrar deneyin.','status'=>429];
  $rows[]=$now;$rate[hash('sha256',$email)]=$rows;foreach($rate as$k=>$v)if(!array_filter($v,fn($t)=>$t>$now-AI_RATE_WINDOW))unset($rate[$k]);aiWrite('rate.json',$rate);
  // Google notu son kullanıcı mesajının başına eklenir (her ajan sürümüyle çalışır; arayüzde görünmez).
  if($webCtx!==''){$i=count($clean)-1;$clean[$i]['content']='['.$webCtx."]\n\n".$clean[$i]['content'];}
  $job=['id'=>bin2hex(random_bytes(16)),'email'=>$email,'type'=>'chat','model'=>$model,'messages'=>$clean,'web'=>$localWeb&&$webCtx==='','status'=>'queued','text'=>'','error'=>'','cancel'=>false,'created'=>$now,'updated'=>$now];
  aiSaveJob($job);return ['id'=>$job['id']];
 });
 if(isset($result['error']))aiReply(['error'=>$result['error']],$result['status']);
 aiReply($result);
}

if($route==='save-local'){
 $filename=basename(trim((string)($body['filename']??'')));
 $content=(string)($body['content']??'');
 $path=trim((string)($body['path']??''));
 if(!$filename||!$content)aiReply(['error'=>'Dosya adı ve içerik gerekli.'],400);
 $b64=!empty($body['b64']);$part=max(1,(int)($body['part']??1));$parts=max(1,min(800,(int)($body['parts']??1)));$upid=preg_replace('/[^A-Za-z0-9]/','',(string)($body['upload_id']??''));
 if($b64){
  if(!preg_match('/\.(mp4|mov|webm|m4v|mp3|wav|m4a)$/i',$filename))aiReply(['error'=>'Yalnız video veya ses dosyası yüklenebilir.'],400);
  if(strlen($content)>4500000)aiReply(['error'=>'Parça çok büyük.'],413);
  if($part>$parts||$upid==='')aiReply(['error'=>'Yükleme parçası geçersiz.'],400);
 }elseif(strlen($content)>5000000)aiReply(['error'=>'Dosya çok büyük (en fazla 5 MB).'],413);
 $result=aiLock(function()use($filename,$content,$path,$email,$b64,$part,$parts,$upid){
  aiHousekeeping();
  if(!aiOnline())return ['error'=>'AI PC şu anda çevrimdışı.','status'=>503];
  $now=time();
  $job=['id'=>bin2hex(random_bytes(16)),'email'=>$email,'type'=>'save-local','filename'=>$filename,'content'=>$content,'path'=>$path,'b64'=>$b64,'part'=>$part,'parts'=>$parts,'upload_id'=>$upid,'status'=>'queued','text'=>'','error'=>'','cancel'=>false,'created'=>$now,'updated'=>$now];
  aiSaveJob($job);return ['id'=>$job['id']];
 });
 if(isset($result['error']))aiReply(['error'=>$result['error']],$result['status']);
 aiReply($result);
}

if($route==='generate-image'){
 $prompt=trim((string)($body['prompt']??''));
 $width=min(2048,max(256,(int)($body['width']??768)));
 $height=min(2048,max(256,(int)($body['height']??768)));
 $seed=(int)($body['seed']??rand(1,99999999));
 $images=aiCleanImages($body['images']??(isset($body['image'])&&$body['image']!==''?[$body['image']]:[]));
 $image=$images[0]??'';
 $denoise=min(1.0,max(0.1,(float)($body['denoise']??0.6)));
 $engine=(string)($body['engine']??'auto');if(!preg_match('/^(?:zl_|ckpt_)[a-z0-9_-]{1,32}$/',$engine)&&!in_array($engine,['auto','zimage','zimagegguf','zimage_nsfw','juggernaut','realvis','bigasp','lustify','pony_v6','pony_realism','illustrious','big_love','chroma','flux_krea','fluxedup','flux_uncensored','qwen','qwenedit','klein9b','klein4b','seedvr2','ultrasharp','gemini','openai','higgsfield','magnific','hfcli','tvmcp'],true))$engine='auto';
 if(empty($account['owner'])&&in_array($engine,['big_love','lustify','bigasp'],true))$engine='auto';
 $hfModel=$engine==='hfcli'?preg_replace('/[^a-z0-9_]/','',(string)($body['hf_model']??'')):'';if($engine==='hfcli'&&$hfModel==='')aiReply(['error'=>'Higgsfield modeli seçin.'],400);
 $tvModel=$engine==='tvmcp'?mb_substr(preg_replace('/[^A-Za-z0-9 ._-]/','',(string)($body['tv_model']??'')),0,48):''; // 2.18.4 TopView (hesap, MCP)
 if($engine==='tvmcp'&&empty(aiCaps()['tvmcp']))aiReply(['error'=>'TopView bağlantısı AI PC’de kurulu değil.'],400);
 $mode=(string)($body['mode']??($image?'edit':'t2i'));if(!in_array($mode,['t2i','adult','likeness','montage','edit','upscale','cast','rmbg'],true))$mode='t2i';
 if($mode==='adult'&&empty($account['owner']))$mode='t2i';
 $quality=(string)($body['quality']??'high');if(!in_array($quality,['draft','high','ultra'],true))$quality='high';
 $style=preg_replace('/[^a-z0-9_]/','',(string)($body['style']??'free'));
 $detail=mb_substr(trim((string)($body['detail']??'')),0,1000,'UTF-8');
 $feedback=mb_substr(trim((string)($body['feedback']??'')),0,1000,'UTF-8');
 $photo=[];foreach(['shot','lens','lighting','film','angle','comp','depth','palette','mood','weather','expr','view','hair','gaze','pose','age','outfit','bgd','qual','people']as$k)$photo[$k]=preg_replace('/[^a-z0-9_]/','',(string)($body[$k]??''));
 $steps=min(20,max(4,(int)($body['steps']??4)));
 $upscale=min(4,max(1,(int)($body['upscale']??1)));
 $era=trim((string)($body['era']??'modern'));
 $negative_prompt=trim((string)($body['negative_prompt']??''));
 if(!$prompt&&!$image)aiReply(['error'=>'Görsel açıklaması veya referans fotoğraf boş olamaz.'],400);
 if(mb_strlen($prompt,'UTF-8')>4000)aiReply(['error'=>'Görsel açıklaması çok uzun (en fazla 4000 karakter).'],413);
 // Kadro (çok kişili eşleme) yerel motorlarda montaj/benzetme olarak çalışır; eşleme metni tarifte gelir.
 if($mode==='cast'&&!in_array($engine,['gemini','openai','higgsfield','hfcli','tvmcp'],true))$mode=count($images)>1?'montage':'likeness';
 if($mode==='cast'&&!$images)aiReply(['error'=>'En az bir kişi fotoğrafı ekleyin.'],400);
 if($mode==='rmbg'&&in_array($engine,['gemini','openai','higgsfield','magnific'],true))aiReply(['error'=>'Arka plan silme yalnız AI PC’de (yerel) çalışır.'],400);
 if(in_array($mode,['likeness','edit','upscale','rmbg'],true)&&!$images)aiReply(['error'=>'Bu mod için referans görsel gerekli.'],400);
 if($mode==='montage'&&count($images)<2)aiReply(['error'=>'Fotomontaj için en az iki görsel gerekli.'],400);
 if($engine==='higgsfield'||$engine==='magnific'){
  if(!mediaHas($engine))aiReply(['error'=>MEDIA_LABELS[$engine].' API anahtarı ayarlı değil.'],400);
  if($engine==='magnific'&&$mode!=='upscale')aiReply(['error'=>'Magnific yalnızca büyütme (upscale) için kullanılır.'],400);
  $st=cloudStart($email,'image',['mode'=>$mode,'engine'=>$engine]);
  if(isset($st['error']))aiReply(['error'=>$st['error']],$st['status']);
  cloudDetach($st,CLOUD_VIDEO_TIMEOUT+120);
  $t0=microtime(true);$jid=$st['id'];$alive=fn()=>cloudAlive($jid);
  $r=$engine==='magnific'
   ?mgUpscale($images[0],$width,$height,$prompt,['mode'=>(string)($body['mg_mode']??''),'portrait'=>!empty($body['portrait'])],$alive)
   :hfImage($mode,$prompt,$images,$width,$height,$quality,['style'=>$style,'era'=>$era,'detail'=>$detail,'feedback'=>$feedback]+$photo,$alive);
  if(!empty($r['cancelled']))exit;
  if(isset($r['error'])){cloudFinish($jid,null,$r['error']);exit;}
  $meta=['mode'=>$mode,'engine'=>$engine,'engine_label'=>MEDIA_LABELS[$engine].' · '.$r['model'],'width'=>$r['width']?:$width,'height'=>$r['height']?:$height,'quality'=>$quality,'seed'=>null,'cloud'=>true,'prompt'=>$prompt,'style'=>$style];
  $out=['type'=>'image','image'=>$r['image'],'filename'=>cmStore($email,$r['image'],$meta),'sec'=>round(microtime(true)-$t0,1),'upscaled'=>$engine==='magnific','meta'=>$meta];
  cloudFinish($jid,json_encode($out,JSON_UNESCAPED_UNICODE),null);exit;
 }
 if($engine==='gemini'||$engine==='openai'){
  if(!cloudHas($engine))aiReply(['error'=>CLOUD_LABELS[$engine].' görsel motoru ayarlı değil (API anahtarı yok).'],400);
  $st=cloudStart($email,'image',['mode'=>$mode,'engine'=>$engine]);
  if(isset($st['error']))aiReply(['error'=>$st['error']],$st['status']);
  cloudDetach($st);
  $t0=microtime(true);
  $r=cloudImage($engine,$mode,$prompt,$images,$width,$height,$quality,['style'=>$style,'era'=>$era,'detail'=>$detail,'feedback'=>$feedback]+$photo);
  if(isset($r['error'])){cloudFinish($st['id'],null,$r['error']);exit;}
  $label=CLOUD_LABELS[$engine].' · '.$r['model'];
  $meta=['mode'=>$mode,'engine'=>$engine,'engine_label'=>$label,'width'=>$r['width']?:$width,'height'=>$r['height']?:$height,'quality'=>$quality,'seed'=>null,'cloud'=>true,'prompt'=>$prompt,'style'=>$style];
  $out=['type'=>'image','image'=>$r['image'],'filename'=>cmStore($email,$r['image'],$meta),'sec'=>round(microtime(true)-$t0,1),'meta'=>$meta];
  cloudFinish($st['id'],json_encode($out,JSON_UNESCAPED_UNICODE),null);exit;
 }
 $count=$mode==='t2i'&&!$images?min(4,max(1,(int)($body['count']??1))):1;
 $target=min(4096,max(1280,(int)($body['target']??4096)));
 $hairHex=preg_match('/^#[0-9a-fA-F]{6}$/',(string)($body['hair_hex']??''))?(string)$body['hair_hex']:'';
 $styleUi=preg_replace('/[^a-z0-9_]/','',(string)($body['style_ui']??''));
 $userDetail=mb_substr(trim((string)($body['user_detail']??'')),0,500,'UTF-8');
 $result=aiLock(function()use($prompt,$width,$height,$seed,$image,$images,$denoise,$steps,$upscale,$negative_prompt,$era,$engine,$mode,$quality,$style,$detail,$feedback,$photo,$email,$count,$target,$hfModel,$tvModel,$hairHex,$styleUi,$userDetail){
  aiHousekeeping();
  if(!aiOnline())return ['error'=>'AI PC şu anda çevrimdışı.','status'=>503];
  $now=time();
  $activeCount=0;
  foreach(aiJobs()as$j){
   if($j['email']===$email&&$j['type']==='image'&&in_array($j['status'],['queued','running'],true)){
    if($j['status']==='running'&&$now-($j['updated']??0)>AI_STALL){$j['status']='cancelled';aiSaveJob($j);}
    else{$activeCount++;}
   }
  }
  if($activeCount>=30)return ['error'=>'Sırada çok fazla görsel var (en fazla 30). Lütfen biraz bekleyin.','status'=>429];
  $job=[
   'id'=>bin2hex(random_bytes(16)),
   'email'=>$email,
   'type'=>'image',
   'engine'=>$engine,
   'hf_model'=>$hfModel,
   'tv_model'=>$tvModel,
   'prompt'=>$prompt,
   'era'=>$era,
   'width'=>$width,
   'height'=>$height,
   'seed'=>$seed,
   'image'=>$image,
   'images'=>$images,
   'count'=>$count,
   'target'=>$target,
   'mode'=>$mode,
   'quality'=>$quality,
   'style'=>$style,
   'detail'=>$detail,
   'feedback'=>$feedback,
   'shot'=>$photo['shot'],
   'lens'=>$photo['lens'],
   'lighting'=>$photo['lighting'],
   'film'=>$photo['film'],
   'angle'=>$photo['angle'],
   'comp'=>$photo['comp'],
   'depth'=>$photo['depth'],
   'palette'=>$photo['palette'],
   'mood'=>$photo['mood'],
   'weather'=>$photo['weather'],
   'expr'=>$photo['expr'],
   'view'=>$photo['view'],
   'hair'=>$photo['hair'],
   'hair_hex'=>$hairHex,
   'gaze'=>$photo['gaze'],
   'pose'=>$photo['pose'],
   'age'=>$photo['age'],
   'outfit'=>$photo['outfit'],
   'bgd'=>$photo['bgd'],
   'style_ui'=>$styleUi,
   'user_detail'=>$userDetail,
   'qual'=>$photo['qual'],
   'people'=>$photo['people'],
   'denoise'=>$denoise,
   'steps'=>$steps,
   'upscale'=>$upscale,
   'face_detail'=>!empty($body['face_detail']),
   'negative_prompt'=>$negative_prompt,
   'adult_only'=>$mode==='adult',
   'is_owner'=>!empty($account['owner']),
   'adult'=>($mode==='adult'&&is_array($body['adult']??null))?array_map(fn($v)=>preg_replace('/[^a-z0-9_]/','',(string)$v),array_filter($body['adult'],'is_string')):[],
   'status'=>'queued',
   'text'=>'',
   'error'=>'',
   'cancel'=>false,
   'created'=>$now,
   'updated'=>$now
  ];
  aiSaveJob($job);return ['id'=>$job['id']];
 });
 if(isset($result['error']))aiReply(['error'=>$result['error']],$result['status']);
 aiReply($result);
}

if($route==='enhance-prompt'){
 $prompt=trim((string)($body['prompt']??''));
 $style=trim((string)($body['style']??'portrait'));
 $era=trim((string)($body['era']??'modern'));
 $shot=trim((string)($body['shot']??'portrait'));
 $ratio=trim((string)($body['ratio']??''));
 $lens=trim((string)($body['lens']??'85mm'));
 $lighting=trim((string)($body['lighting']??'golden_hour'));
 $film=trim((string)($body['film']??'portra400'));
 $toggles=is_array($body['toggles']??null)?$body['toggles']:[];
 if(!$prompt)aiReply(['error'=>'Geliştirilecek bir prompt yazın.'],400);
 $cloudP=(string)($body['cloud']??'');
 if($cloudP!==''){
  if(!cloudHas($cloudP))aiReply(['error'=>'Bulut sağlayıcısı ayarlı değil.'],400);
  if(mb_strlen($prompt,'UTF-8')>4000)aiReply(['error'=>'Tarif çok uzun.'],413);
  $st=cloudStart($email,'enhance-prompt');
  if(isset($st['error']))aiReply(['error'=>$st['error']],$st['status']);
  cloudDetach($st);
  $sys='You are a senior prompt engineer for professional image generation in a design and film studio. Rewrite the user\'s idea (it may be Turkish) into ONE detailed English image prompt: subject and identity details, action, setting, composition and camera, lighting, mood, materials and texture. Keep every content detail the user gave (including war, combat, weapons or injuries) intact and do not soften or add disclaimers. Output only the prompt text, no quotes, no lists, no preamble.';
  $r=cloudText($cloudP,[['role'=>'user','content'=>$prompt]],$sys,1500);
  cloudFinish($st['id'],isset($r['text'])?json_encode(['enhanced'=>trim($r['text'])],JSON_UNESCAPED_UNICODE):null,$r['error']??null);exit;
 }
 $result=aiLock(function()use($prompt,$style,$era,$shot,$ratio,$lens,$lighting,$film,$toggles,$email){
  aiHousekeeping();
  if(!aiOnline())return ['error'=>'AI PC şu anda çevrimdışı.','status'=>503];
  $now=time();
  $job=[
   'id'=>bin2hex(random_bytes(16)),
   'email'=>$email,
   'type'=>'enhance-prompt',
   'prompt'=>$prompt,
   'style'=>$style,
   'era'=>$era,
   'shot'=>$shot,
   'ratio'=>$ratio,
   'lens'=>$lens,
   'lighting'=>$lighting,
   'film'=>$film,
   'toggles'=>$toggles,
   'status'=>'queued',
   'text'=>'',
   'error'=>'',
   'cancel'=>false,
   'created'=>$now,
   'updated'=>$now
  ];
  aiSaveJob($job);return ['id'=>$job['id']];
 });
 if(isset($result['error']))aiReply(['error'=>$result['error']],$result['status']);
 aiReply($result);
}

if($route==='generate-video'){
 $prompt=trim((string)($body['prompt']??''));
 $image=(string)($body['image']??'');
 $end_image=(string)($body['end_image']??'');
 $camera_pose=trim((string)($body['camera_pose']??'Static'));
 $speed=(float)($body['speed']??1.0);
 $duration_sec=min(5,max(2,(int)($body['duration_sec']??3)));
 $vquality=(string)($body['quality']??'draft');if(!in_array($vquality,['draft','high'],true))$vquality='draft';
 $aspect=(string)($body['aspect']??'16:9');if(!in_array($aspect,['16:9','9:16','1:1','4:5'],true))$aspect='16:9';
 $vstyle=preg_replace('/[^a-z0-9_]/','',(string)($body['style']??''));
 $vera=preg_replace('/[^a-z0-9_]/','',(string)($body['era']??''));
 $imgs=aiCleanImages([$image,$end_image]);
 if($image!==''&&!in_array($image,$imgs,true))aiReply(['error'=>'Başlangıç görseli geçersiz veya çok büyük.'],400);
 if($end_image!==''&&!in_array($end_image,$imgs,true))$end_image='';
 $width=min(1280,max(384,(int)($body['width']??832)));
 $height=min(1280,max(384,(int)($body['height']??480)));
 $length=min(161,max(17,(int)($body['length']??81)));
 $seed=(int)($body['seed']??rand(1,99999999));
 // “Son kareden devam” parçalarını birleştir: yalnız AI PC'deki dosya adları (en fazla 12).
 $concat=[];foreach(array_slice((array)($body['concat']??[]),0,12)as$c)if(is_string($c)&&preg_match('/^[A-Za-z0-9._ -]{1,120}\.(mp4|webm|mov)$/',$c))$concat[]=$c;
 if(count($concat)<2)$concat=[];
 $vup=(string)($body['upscale']??'');if(!preg_match('/^[A-Za-z0-9._ -]{1,120}\.(mp4|webm|mov)$/',$vup))$vup='';$vtarget=min(3840,max(1280,(int)($body['target']??1920)));
 if($vup!=='')$concat=[$vup,$vup];
 // Video düzenleme (ffmpeg): kaynak AI PC'deki video adı + beyaz listeli işlemler.
 $ved=null;$vd=is_array($body['vedit']??null)?$body['vedit']:null;
 if($vd){
  $nm='/^[A-Za-z0-9._ -]{1,120}\.(mp4|webm|mov|m4v)$/';$src=(string)($vd['src']??'');
  if(!preg_match($nm,$src))aiReply(['error'=>'Düzenlenecek video geçersiz.'],400);
  $au=(string)($vd['audio']??'');if(!preg_match('/^[A-Za-z0-9._ -]{1,120}\.(mp3|wav|m4a|aac|mp4)$/i',$au))$au='';
  $ved=['src'=>$src,'start'=>max(0,min(3600,(float)($vd['start']??0))),'end'=>max(0,min(3600,(float)($vd['end']??0))),'speed'=>max(0.25,min(4,(float)($vd['speed']??1))),
   'reverse'=>!empty($vd['reverse']),'loop'=>max(1,min(6,(int)($vd['loop']??1))),'mute'=>!empty($vd['mute']),'fade'=>!empty($vd['fade']),'flip'=>!empty($vd['flip']),
   'hold'=>max(0,min(10,(float)($vd['hold']??0))),'ratio'=>in_array(($vd['ratio']??''),['16:9','9:16','1:1','4:5','21:9'],true)?$vd['ratio']:'',
   'look'=>in_array(($vd['look']??''),['bw','sepia','warm','cool','vivid','cinema','fade'],true)?$vd['look']:'','audio'=>$au,'avol'=>max(0,min(2,(float)($vd['avol']??0.8)))];
  $concat=[$src,$src];
 }
 if(!$prompt&&!$image&&!$end_image&&!$concat)aiReply(['error'=>'Video için bir metin veya görsel belirtin.'],400);
 $vengine=(string)($body['engine']??'auto');if($concat)$vengine='local';
 if($vengine==='higgsfield'){
  if(!mediaHas('higgsfield'))aiReply(['error'=>'Higgsfield API anahtarı ayarlı değil.'],400);
  if($image==='')aiReply(['error'=>'Higgsfield videosu için başlangıç karesi gerekli.'],400);
  $vsec=max(3,min(15,(int)($body['duration_sec']??5)));
  $st=cloudStart($email,'video',['engine'=>'higgsfield']);
  if(isset($st['error']))aiReply(['error'=>$st['error']],$st['status']);
  cloudDetach($st,CLOUD_VIDEO_TIMEOUT+180);
  $t0=microtime(true);$jid=$st['id'];
  $vtxt=$prompt;if($camera_pose&&$camera_pose!=='Static')$vtxt.=($vtxt?'. ':'').'Camera: '.$camera_pose.'.';
  $r=hfVideo($vtxt,$image,$end_image,$aspect,$vsec,fn()=>cloudAlive($jid));
  if(!empty($r['cancelled']))exit;
  if(isset($r['error'])){cloudFinish($jid,null,$r['error']);exit;}
  $meta=['quality'=>'cloud','aspect'=>$aspect,'duration'=>$vsec,'fps'=>24,'engine'=>'higgsfield','engine_label'=>'Higgsfield · '.$r['model'],'end_frame'=>$end_image!=='','cloud'=>true];
  cloudFinish($jid,json_encode(['type'=>'video','video'=>$r['video'],'filename'=>cmStore($email,$r['video'],$meta+['prompt'=>$prompt]),'sec'=>round(microtime(true)-$t0,1),'meta'=>$meta,'notes'=>[]],JSON_UNESCAPED_UNICODE),null);exit;
 }
 if($vengine==='veo'){
  if(!cloudHas('gemini'))aiReply(['error'=>'Veo için Gemini API anahtarı ayarlı değil.'],400);
  if($end_image!==''&&$image==='')aiReply(['error'=>'Bitiş karesi için başlangıç karesi de gerekli.'],400);
  $vsec=(int)($body['duration_sec']??8);if(!in_array($vsec,[4,6,8],true))$vsec=8;
  $st=cloudStart($email,'video',['engine'=>'veo']);
  if(isset($st['error']))aiReply(['error'=>$st['error']],$st['status']);
  cloudDetach($st,CLOUD_VIDEO_TIMEOUT+120);
  $t0=microtime(true);$jid=$st['id'];
  $vtxt=$prompt;if($camera_pose&&$camera_pose!=='Static')$vtxt.=($vtxt?'. ':'').'Camera: '.$camera_pose.'.';
  $r=cloudVideo($vtxt,$image,$end_image,$aspect,$vsec,fn()=>cloudAlive($jid));
  if(!empty($r['cancelled']))exit;
  if(isset($r['error'])){cloudFinish($jid,null,$r['error']);exit;}
  $meta=['quality'=>'cloud','aspect'=>$aspect,'duration'=>$vsec,'fps'=>24,'engine'=>'veo','engine_label'=>'Veo · '.$r['model'],'end_frame'=>$end_image!=='','cloud'=>true];
  cloudFinish($jid,json_encode(['type'=>'video','video'=>$r['video'],'filename'=>cmStore($email,$r['video'],$meta+['prompt'=>$prompt]),'sec'=>round(microtime(true)-$t0,1),'meta'=>$meta,'notes'=>[]],JSON_UNESCAPED_UNICODE),null);exit;
 }
 $vlocal=['engine'=>$vengine==='ltx'?'ltx':'wan','sound'=>!array_key_exists('sound',$body)||!empty($body['sound']),'sound_prompt'=>mb_substr(trim((string)($body['sound_prompt']??'')),0,400,'UTF-8'),'concat'=>$concat,'upscale'=>$vup,'target'=>$vtarget,'vedit'=>$ved];
 $result=aiLock(function()use($prompt,$image,$end_image,$camera_pose,$speed,$duration_sec,$width,$height,$length,$seed,$vquality,$aspect,$vstyle,$vera,$email,$vlocal,$vengine,$body){
  aiHousekeeping();
  if(!aiOnline())return ['error'=>'AI PC şu anda çevrimdışı.','status'=>503];
  $now=time();
  foreach(aiJobs()as$j){
   if($j['email']===$email&&$j['type']==='video'&&in_array($j['status'],['queued','running'],true)){
    if($j['status']==='running'&&$now-($j['updated']??0)>AI_STALL){$j['status']='cancelled';aiSaveJob($j);}
    else $vActive=($vActive??0)+1;
   }
  }
  if(($vActive??0)>=10)return ['error'=>'Sırada çok fazla video var (en fazla 10). Biri bitince tekrar deneyin.','status'=>429];
  $job=[
   'id'=>bin2hex(random_bytes(16)),
   'email'=>$email,
   'type'=>'video',
   'prompt'=>$prompt,
   'image'=>$image,
   'end_image'=>$end_image,
   'camera_pose'=>$camera_pose,
   'speed'=>$speed,
   'duration_sec'=>$vengine==='hfcli'?max(3,min(15,(int)($body['duration_sec']??5))):($vengine==='tvmcp'?max(1,min(30,(int)($body['duration_sec']??5))):$duration_sec),
   'quality'=>$vquality,
   'aspect'=>$aspect,
   'style'=>$vstyle,
   'era'=>$vera,
   'width'=>$width,
   'height'=>$height,
   'length'=>$length,
   'engine'=>$vengine==='hfcli'?'hfcli':($vengine==='tvmcp'?'tvmcp':$vlocal['engine']),
   'hf_model'=>$vengine==='hfcli'?preg_replace('/[^a-z0-9_]/','',(string)($body['hf_model']??'')):'',
   'tv_model'=>$vengine==='tvmcp'?mb_substr(preg_replace('/[^A-Za-z0-9 ._-]/','',(string)($body['tv_model']??'')),0,48):'',
   'sound'=>$vlocal['sound'],
   'sound_prompt'=>$vlocal['sound_prompt'],
   'concat'=>$vlocal['concat'],
   'upscale'=>$vlocal['upscale'],
   'vedit'=>$vlocal['vedit'],
   'target'=>$vlocal['target'],
   'video_shot_options'=>is_array($body['video_shot_options']??null)?array_map(fn($v)=>preg_replace('/[^a-z0-9_]/','',(string)$v),array_filter($body['video_shot_options'],'is_string')):[],
   'seed'=>$seed,
   'status'=>'queued',
   'text'=>'',
   'error'=>'',
   'cancel'=>false,
   'created'=>$now,
   'updated'=>$now
  ];
  aiSaveJob($job);return ['id'=>$job['id']];
 });
 if(isset($result['error']))aiReply(['error'=>$result['error']],$result['status']);
 aiReply($result);
}

if($route==='delete-local'){
 $filename=basename(trim((string)($body['filename']??'')));
 $target=trim((string)($body['target']??'all'));
 $filenames=[];if(is_array($body['filenames']??null))foreach($body['filenames']as$fn){$fn=basename(trim((string)$fn));if(!in_array($fn,['','.','..'],true)&&!in_array($fn,$filenames,true))$filenames[]=$fn;if(count($filenames)>=400)break;}
 if(!$filename&&$filenames)$filename=$filenames[0];
 if(in_array($filename,['','.','..'],true))aiReply(['error'=>'Dosya adı gerekli.'],400);
 if(empty($account['owner'])){
  $chk=array_unique(array_map('mb_strtolower',array_merge([$filename],$filenames)));
  foreach($chk as $cf)if(str_starts_with($cf,'adult_'))aiReply(['error'=>'Erişim izniniz yok.'],403);
  foreach(aiWorkspace() as $w){if(in_array(mb_strtolower((string)($w['name']??'')),$chk,true)&&(!empty($w['meta']['adult_only'])||($w['meta']['mode']??'')==='adult'))aiReply(['error'=>'Erişim izniniz yok.'],403);}
 }
 $result=aiLock(function()use($filename,$filenames,$target,$email){
  aiHousekeeping();
  if(!aiOnline())return ['error'=>'AI PC şu anda çevrimdışı.','status'=>503];
  $now=time();
  $job=['id'=>bin2hex(random_bytes(16)),'email'=>$email,'type'=>'delete-local','filename'=>$filename,'filenames'=>$filenames,'target'=>$target,'status'=>'queued','text'=>'','error'=>'','cancel'=>false,'created'=>$now,'updated'=>$now];
  aiSaveJob($job);return ['id'=>$job['id']];
 });
 if(isset($result['error']))aiReply(['error'=>$result['error']],$result['status']);
 aiReply($result);
}

if($route==='read-local'){
 $filename=basename(trim((string)($body['filename']??'')));
 if(!$filename)aiReply(['error'=>'Dosya adı gerekli.'],400);
 if(empty($account['owner'])){
  if(str_starts_with(mb_strtolower($filename),'adult_'))aiReply(['error'=>'Erişim izniniz yok.'],403);
  foreach(aiWorkspace() as $w){if(mb_strtolower((string)($w['name']??''))===mb_strtolower($filename)&&(!empty($w['meta']['adult_only'])||($w['meta']['mode']??'')==='adult'))aiReply(['error'=>'Erişim izniniz yok.'],403);}
 }
 $preview=max(0,min(4096,(int)($body['preview']??0)));
 $result=aiLock(function()use($filename,$email,$preview){
  aiHousekeeping();
  if(!aiOnline())return ['error'=>'AI PC şu anda çevrimdışı.','status'=>503];
  $now=time();
  $job=['id'=>bin2hex(random_bytes(16)),'email'=>$email,'type'=>'read-local','filename'=>$filename,'preview'=>$preview,'status'=>'queued','text'=>'','error'=>'','cancel'=>false,'created'=>$now,'updated'=>$now];
  aiSaveJob($job);return ['id'=>$job['id']];
 });
 if(isset($result['error']))aiReply(['error'=>$result['error']],$result['status']);
 aiReply($result);
}

if($route==='generate-3d'){
 $image=(string)($body['image']??'');
 $name=basename((string)($body['name']??'nesne.png'));
 $sample=!empty($body['sample']);
 $seed=(int)($body['seed']??42);
 $q3=(string)($body['quality']??'high');if(!in_array($q3,['draft','high'],true))$q3='high';
 // Çok açılı 3D: ön / sol / arka / sağ fotoğraflar (en az iki açı, ön zorunlu).
 $views=[];if(is_array($body['views']??null)){foreach(['front','left','back','right']as$vk){$vv=$body['views'][$vk]??'';if(is_string($vv)&&$vv!==''){if(!aiCleanImages([$vv]))aiReply(['error'=>'Açı fotoğrafı geçersiz veya çok büyük.'],400);$views[$vk]=$vv;}}}
 if($views&&(empty($views['front'])||count($views)<2))aiReply(['error'=>'Çok açılı 3D için ön fotoğraf ve en az bir açı daha gerekir.'],400);
 if($views){$caps3=aiCaps();if(isset($caps3['agent'])&&empty($caps3['hy3dmv']))aiReply(['error'=>'Çok açılı 3D modeli AI PC’de kurulu değil.'],400);$image=$views['front'];}
 if(!$sample&&!$image)aiReply(['error'=>'Bir nesne fotoğrafı yükleyin veya örnek modeli seçin.'],400);
 if($image!==''&&!aiCleanImages([$image]))aiReply(['error'=>'Fotoğraf geçersiz veya çok büyük.'],400);
 $result=aiLock(function()use($image,$name,$sample,$seed,$q3,$email,$views){
  aiHousekeeping();
  if(!aiOnline())return ['error'=>'AI PC şu anda çevrimdışı.','status'=>503];
  $now=time();
  foreach(aiJobs()as$j){
   if($j['email']===$email&&$j['type']==='generate-3d'&&in_array($j['status'],['queued','running'],true)){
    if($j['status']==='running'&&$now-($j['updated']??0)>AI_STALL){$j['status']='cancelled';aiSaveJob($j);}
    else $d3Active=($d3Active??0)+1;
   }
  }
  if(($d3Active??0)>=5)return ['error'=>'Sırada çok fazla 3D işi var (en fazla 5).','status'=>429];
  $job=[
   'id'=>bin2hex(random_bytes(16)),
   'email'=>$email,
   'type'=>'generate-3d',
   'quality'=>$q3,
   'image'=>$image,
   'views'=>$views,
   'name'=>$name,
   'sample'=>$sample,
   'seed'=>$seed,
   'status'=>'queued',
   'text'=>'',
   'error'=>'',
   'cancel'=>false,
   'created'=>$now,
   'updated'=>$now
  ];
  aiSaveJob($job);return ['id'=>$job['id']];
 });
 if(isset($result['error']))aiReply(['error'=>$result['error']],$result['status']);
 aiReply($result);
}

if($route==='generate-audio'){
 // Yerel ses işleri (AI PC): Türkçe seslendirme (Piper / Chatterbox) ve ses→metin + SRT altyazı (Whisper). Ücretsiz, bulut yok.
 $kind=(string)($body['kind']??'tts');if(!in_array($kind,['tts','stt','music'],true))aiReply(['error'=>'Bilinmeyen ses işi.'],400);
 $caps=aiCaps();
 $job=['type'=>'audio','kind'=>$kind];
 if($kind==='music'){
  // Metinden müzik / ses efekti (AI PC: ACE-Step ya da Stable Audio Open).
  $mk=(string)($body['mkind']??'music');if(!in_array($mk,['music','sfx'],true))$mk='music';
  $pr=trim((string)($body['prompt']??''));
  if($pr==='')aiReply(['error'=>'Ne istediğinizi yazın.'],400);
  if(mb_strlen($pr,'UTF-8')>800)aiReply(['error'=>'Tarif çok uzun (en fazla 800 karakter).'],413);
  $ly=trim((string)($body['lyrics']??''));if(mb_strlen($ly,'UTF-8')>3000)aiReply(['error'=>'Şarkı sözü çok uzun (en fazla 3000 karakter).'],413);
  if($mk==='sfx'&&empty($caps['sfx']))aiReply(['error'=>'Ses efekti modeli (Stable Audio Open) AI PC’de kurulu değil.'],400);
  if($mk==='music'&&isset($caps['music'])&&!$caps['music'])aiReply(['error'=>'Müzik modeli AI PC’de kurulu değil.'],400);
  $ms=(string)($body['mstyle']??'');if(!preg_match('/^[a-z]{0,16}$/',$ms))$ms='';
  $bpm=(int)($body['bpm']??0);if($bpm<40||$bpm>220)$bpm=0;
  $job+=['mkind'=>$mk,'prompt'=>$pr,'lyrics'=>$mk==='music'?$ly:'','mstyle'=>$ms,'bpm'=>$bpm,'instrumental'=>!empty($body['instrumental']),'fade'=>!empty($body['fade']),'seconds'=>min($mk==='sfx'?47.0:240.0,max(2.0,(float)($body['seconds']??30))),'seed'=>max(0,min(2147483647,(int)($body['seed']??0)))];
 }elseif($kind==='tts'){
  $text=trim((string)($body['text']??''));
  if($text==='')aiReply(['error'=>'Seslendirilecek metni yazın.'],400);
  if(mb_strlen($text,'UTF-8')>6000)aiReply(['error'=>'Metin çok uzun (en fazla 6000 karakter).'],413);
  $cl=(string)($body['engine']??'');
  if($cl==='gemini'||$cl==='openai'){
   if(!cloudHas($cl))aiReply(['error'=>CLOUD_LABELS[$cl].' seslendirme için API anahtarı ayarlı değil.'],400);
   if(mb_strlen($text,'UTF-8')>3000)aiReply(['error'=>'Bulut seslendirmede metin en fazla 3000 karakter olabilir.'],413);
   $st=cloudStart($email,'audio',['engine'=>$cl]);
   if(isset($st['error']))aiReply(['error'=>$st['error']],$st['status']);
   cloudDetach($st);
   $t0=microtime(true);
   $r=cloudSpeech($cl,$text,(string)($body['cvoice']??''),(string)($body['style']??''));
   if(isset($r['error'])){cloudFinish($st['id'],null,$r['error']);exit;}
   $meta=['mode'=>'tts','engine'=>$cl,'engine_label'=>$r['label'],'prompt'=>mb_substr($text,0,400,'UTF-8'),'time'=>date('d.m.Y H:i'),'cloud'=>true];
   cloudFinish($st['id'],json_encode(['type'=>'audio','audio'=>$r['audio'],'filename'=>'Seslendirme-'.date('Ymd-His').'.'.$r['ext'],'meta'=>$meta,'sec'=>round(microtime(true)-$t0,1)],JSON_UNESCAPED_UNICODE),null);exit;
  }
  $engine=(string)($body['engine']??'piper');if(!in_array($engine,['piper','chatterbox','freya','omnivoice'],true))$engine='piper';
  if($engine==='freya'&&empty($caps['freya']))aiReply(['error'=>'Freya ses motoru AI PC’de kurulu değil.'],400);
  if($engine==='omnivoice'&&empty($caps['omnivoice']))aiReply(['error'=>'OmniVoice ses motoru AI PC’de kurulu değil.'],400);
  $cloneEngine=in_array($engine,['chatterbox','omnivoice'],true); // 2.18.3: örnek ses / hazır ses kullanan motorlar
  $ref=aiCleanMedia($body['ref']??'',4000000);
  if(!empty($body['ref'])&&$ref==='')aiReply(['error'=>'Örnek ses geçersiz ya da 3 MB’tan büyük.'],400);
  if($ref!==''&&empty($body['consent']))aiReply(['error'=>'Ses klonlamak için ses sahibinin iznini onaylayın.'],400);
  if($engine==='chatterbox'&&isset($caps['ttsClone'])&&!$caps['ttsClone'])aiReply(['error'=>'Doğal ses (Chatterbox) AI PC’de kurulu değil.'],400);
  $job+=['text'=>$text,'engine'=>$engine,'ref'=>$cloneEngine?$ref:'','speed'=>min(2.0,max(0.5,(float)($body['speed']??1.0))),'emotion'=>min(1.5,max(0.0,(float)($body['emotion']??0.5))),'voice'=>in_array((string)($body['voice']??''),['dfki','fahrettin','fettah'],true)?(string)$body['voice']:'dfki','preset'=>$cloneEngine&&$ref===''&&preg_match('/^[a-z0-9_-]{1,32}$/',(string)($body['preset']??''))?(string)$body['preset']:''];
 }else{
  $audio=aiCleanMedia($body['audio']??'');
  if($audio==='')aiReply(['error'=>'Ses ya da video dosyası geçersiz veya çok büyük (en fazla ~11 MB).'],400);
  $lang=(string)($body['language']??'tr');if(!preg_match('/^(auto|[a-z]{2})$/',$lang))$lang='tr';
  $job+=['audio'=>$audio,'language'=>$lang,'name'=>mb_substr(basename((string)($body['name']??'kayit')),0,80,'UTF-8')];
 }
 $result=aiLock(function()use($job,$email){
  aiHousekeeping();
  if(!aiOnline())return ['error'=>'AI PC şu anda çevrimdışı.','status'=>503];
  $n=0;foreach(aiJobs()as$j)if($j['email']===$email&&($j['type']??'')==='audio'&&in_array($j['status'],['queued','running'],true))$n++;
  if($n>=20)return ['error'=>'Sırada çok fazla ses işi var (en fazla 20).','status'=>429];
  $now=time();
  $job+=['id'=>bin2hex(random_bytes(16)),'email'=>$email,'status'=>'queued','text_out'=>'','error'=>'','cancel'=>false,'created'=>$now,'updated'=>$now];
  // 'text' alanı köprüde sonuç için kullanılır; seslendirme metni ayrı alanda taşınır.
  if(isset($job['text'])){$job['tts_text']=$job['text'];}
  $job['text']='';unset($job['text_out']);
  aiSaveJob($job);return ['id'=>$job['id']];
 });
 if(isset($result['error']))aiReply(['error'=>$result['error']],$result['status']);
 aiReply($result);
}

if($route==='poll'){
 $id=(string)($_GET['id']??'');$offset=max(0,(int)($_GET['offset']??0));
 $j=aiLock(function()use($id){return aiJob($id);});
 if(!$j||!hash_equals($j['email'],$email))aiReply(['error'=>'Yanıt bulunamadı.'],404);
 $text=(string)$j['text'];
 $queue=$j['status']==='queued'?aiLock(function()use($j){return aiQueuePos($j);}):0;
 // Tamamlanan dosya okuma işleri (büyük base64 içerik) teslim edilince hemen silinir; iş klasörü şişip her yoklamayı yavaşlatmasın.
 if(($j['type']??'')==='read-local'&&in_array($j['status'],['done','error','cancelled'],true))aiLock(function()use($id){@unlink(aiDir().'/jobs/'.$id.'.json');});
 $jobs=in_array($j['status'],['queued','running'],true)&&!in_array($j['type']??'',['read-local','delete-local','save-local','chat'],true)?aiLock(function()use($email){return aiActiveJobs($email);}):null;
 aiReply(['status'=>$j['status'],'text'=>substr($text,min($offset,strlen($text))),'offset'=>strlen($text),'error'=>$j['error'],'queue'=>$queue,'jobs'=>$jobs]);
}

// Sayfa yenilenince / başka bilgisayardan açılınca sürmekte olan işlerim (sonuç poll ile alınır).
if($route==='my-jobs'){
 $keep=['id','type','status','created','updated','count','mode','quality','style','width','height','seed','engine','duration','duration_sec','kind','label'];
 $list=aiLock(function()use($email,$keep){$o=[];foreach(aiJobs()as$j){
  if(($j['email']??'')!==$email||!empty($j['cloud']))continue;
  if(!in_array($j['type']??'',['image','video','generate-3d','audio'],true))continue;
  if(!in_array($j['status']??'',['queued','running'],true))continue;
  $r=[];foreach($keep as$k)if(isset($j[$k]))$r[$k]=$j[$k];
  $r['prompt']=mb_substr((string)($j['prompt']??''),0,300,'UTF-8');
  $o[]=$r;}
  usort($o,fn($a,$b)=>($a['created']??0)<=>($b['created']??0));return array_slice($o,-12);});
 aiReply(['jobs'=>$list]);
}

// Galeri favorileri (kalp): kullanıcı başına dosya adı listesi; başka bilgisayarda da görünür.
if($route==='gallery-favs'){
 $fn='favs-'.md5($email).'.json';
 if($_SERVER['REQUEST_METHOD']==='POST'){
  $name=basename((string)($body['name']??''));$on=!empty($body['on']);
  if($name===''||strlen($name)>200)aiReply(['error'=>'Dosya adı geçersiz.'],400);
  $list=aiLock(function()use($fn,$name,$on){$l=array_values(array_filter((array)(aiRead($fn)['names']??[]),'is_string'));$l=array_values(array_diff($l,[$name]));if($on)$l[]=$name;$l=array_slice($l,-5000);aiWrite($fn,['names'=>$l]);return $l;});
  aiReply(['names'=>$list]);
 }
 aiReply(['names'=>array_values(array_filter((array)(aiRead($fn)['names']??[]),'is_string'))]);
}

if($route==='cancel'||$route==='cancel-job'){
 $id=(string)($body['id']??'');
 aiLock(function()use($id,$email){
  foreach(aiJobs() as $j){
   if($j['email']===$email && in_array($j['status'],['queued','running'],true)){
    if(!$id || $j['id']===$id){
     $j['status']='cancelled';
     $j['cancel']=empty($j['cloud']);
     aiSaveJob($j);
    }
   }
  }
 });
 aiReply(['ok'=>true]);
}

// Bulut API ayarları: yalnızca yönetici; anahtarlar asla geri gönderilmez.
if($route==='cloud-settings'||$route==='cloud-settings-save'||$route==='cloud-models'){
 if(!$account['owner'])aiReply(['error'=>'Bulut API ayarlarını yalnızca yöneticiler değiştirebilir.'],403);
 if($route==='cloud-settings')aiReply(cloudAdminView());
 if($route==='cloud-models'){$p=(string)($body['provider']??'');if(!in_array($p,CLOUD_PROVIDERS,true))aiReply(['error'=>'Bilinmeyen sağlayıcı.'],400);$r=cloudListModels($p);if(isset($r['error']))aiReply(['error'=>$r['error']],502);aiReply($r);}
 $r=cloudSave(is_array($body['providers']??null)?$body['providers']:[],$email);
 if(isset($r['error']))aiReply(['error'=>$r['error']],400);
 accountStore(function(&$db)use($email){auditAccount($db,'ai-cloud-settings:'.$email,'');});
 aiReply(cloudAdminView());
}

// Pairing: an administrator issues the agent key once; only its hash is stored.
if($route==='pair'||$route==='unpair'){
 if(!$account['owner'])aiReply(['error'=>'Yalnızca yöneticiler AI PC’yi eşleştirebilir.'],403);
 if($route==='unpair'){aiLock(function(){@unlink(aiDir().'/config.json');@unlink(aiDir().'/heartbeat.json');});accountStore(function(&$db)use($email){auditAccount($db,'ai-unpair:'.$email,'');});aiReply(['ok'=>true]);}
 $key=bin2hex(random_bytes(32));
 aiLock(function()use($key,$email){aiWrite('config.json',['keyHash'=>hash('sha256',$key),'created'=>time(),'by'=>$email]);@unlink(aiDir().'/heartbeat.json');});
 accountStore(function(&$db)use($email){auditAccount($db,'ai-pair:'.$email,'');});
 aiReply(['key'=>$key]);
}

aiReply(['error'=>'Bilinmeyen işlem.'],404);

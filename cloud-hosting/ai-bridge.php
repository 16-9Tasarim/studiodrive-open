<?php
declare(strict_types=1);
// Endpoint for the Mac AI agent. The agent makes outbound HTTPS requests only,
// authenticated by a dedicated key that is separate from the NAS bridge key.
header('Cache-Control: no-store');header('Content-Type: application/json; charset=utf-8');header('X-Content-Type-Options: nosniff');
if($_SERVER['REQUEST_METHOD']!=='POST'){http_response_code(405);exit;}
require_once __DIR__.'/accounts.php';
require_once __DIR__.'/ai-support.php';
securityLoginCheck();
$config=aiRead('config.json');
$expected=is_string($config['keyHash']??null)?$config['keyHash']:'';
$supplied=(string)($_SERVER['HTTP_X_STUDIO_AI_AGENT']??'');
if($expected===''||$supplied===''||!hash_equals($expected,hash('sha256',$supplied))){securityFailure('ai-bridge',false);http_response_code(401);echo '{"error":"unauthorized"}';exit;}
$raw=file_get_contents('php://input',false,null,0,15728640);
if($raw===false||strlen($raw)>15728640){http_response_code(413);exit;}
$d=json_decode($raw,true);if(!is_array($d)){http_response_code(400);exit;}
$action=(string)($d['action']??'');
$GLOBALS['aiPerfAction']=$action.(isset($d['id'])?'-'.substr((string)$d['id'],0,6):'');$aiT0=microtime(true);$aiRawLen=strlen($raw);register_shutdown_function(function()use($aiT0,$aiRawLen,$d){$dt=microtime(true)-$aiT0;if($dt>9.5||$aiRawLen>1500000||(($d['action']??'')==='chunk'&&(!empty($d['done'])||$dt>1)))aiPerf(sprintf('req total=%.2f body=%d done=%d rt=%.2f',$dt,$aiRawLen,empty($d['done'])?0:1,microtime(true)-(float)($_SERVER['REQUEST_TIME_FLOAT']??$aiT0)));});

if($action==='poll'){
 $models=[];foreach(array_slice((array)($d['models']??[]),0,32)as$m)if(is_string($m)&&preg_match('/^[A-Za-z0-9._:\/-]{1,80}$/',$m))$models[]=$m;
 // Görsellerin ayar dosyaları (*.meta.json) galeride ayrı dosya olarak gösterilmez; yer kaplamasın.
 $workspace=array_slice(array_values(array_filter((array)($d['workspace']??[]),fn($f)=>is_array($f)&&!preg_match('/\.meta\.json$/i',(string)($f['name']??'')))),0,60);
 $caps=aiCleanCaps($d['caps']??null);
 $busy=!empty($d['busy']);$fresh=!empty($d['fresh']);
 // 2.18.9: ajan çalışma alanı değişmediyse göndermez (ws_same); 8 sn'lik bekleme döngüsünde kalp atışı dosyası (≈1 MB)
 // ve iş temizliği yalnız ilk turda yazılır/çalışır — eskiden 400 ms'de bir yeniden yazılıyordu.
 $wsSame=!empty($d['ws_same']);$first=true;
 // 2.18.10: ajan meşgulken bekleme 2 sn — iş biter bitmez yeni yoklama 'boşta' bilgisiyle gelir, sıradaki iş 8 sn'ye kadar beklemez.
 $deadline=microtime(true)+($busy?2:8);
 do{
  $out=aiLock(function()use($models,&$workspace,$caps,$busy,$fresh,$wsSame,$first){
   if($first){
   // Eski bir ajan kopyası küçük resim / yetenek bilgisi göndermese de galeri görüntüsü bozulmasın:
   // aynı dosyanın (ad + boyut + tarih) önceki küçük resmi ve son 2 dk içindeki yetenek raporu korunur.
   $prev=aiHeartbeat();if($wsSame&&is_array($prev['workspace']??null)&&$prev['workspace'])$workspace=$prev['workspace'];$old=[];foreach((array)($prev['workspace']??[])as$f)if(is_array($f)&&!empty($f['thumb']))$old[($f['name']??'').'|'.($f['size']??'').'|'.($f['mtime']??'')]=$f['thumb'];
   foreach($workspace as&$f){if(empty($f['thumb'])){$k=($f['name']??'').'|'.($f['size']??'').'|'.($f['mtime']??'');if(isset($old[$k]))$f['thumb']=$old[$k];}}unset($f);
   if(!$caps&&!empty($prev['caps'])&&($prev['time']??0)>time()-120)$caps=$prev['caps'];
   $sigNew=md5((string)json_encode([$models,$workspace,$caps],JSON_INVALID_UTF8_SUBSTITUTE|JSON_PARTIAL_OUTPUT_ON_ERROR));$sigOld=md5((string)json_encode([$prev["models"]??[],$prev["workspace"]??[],$prev["caps"]??[]],JSON_INVALID_UTF8_SUBSTITUTE|JSON_PARTIAL_OUTPUT_ON_ERROR));
   if($sigNew!==$sigOld)aiWrite('heartbeat.json',['time'=>time(),'models'=>$models,'workspace'=>$workspace,'caps'=>$caps]);
   aiBeat();aiHousekeeping();
   }
   // Yarıda kalan işler: ajan yeniden başladıysa (fresh) ya da boştayken hâlâ “çalışıyor” görünen iş varsa o iş kaybolmuştur;
   // site dakikalarca boşuna ilerleme göstermesin diye hemen hata ile kapatılır.
   if($fresh||!$busy){$now=time();foreach(aiJobs()as$oj){if(($oj['status']??'')!=='running'||!empty($oj['cloud'])||in_array($oj['type']??'',['read-local','delete-local','save-local'],true))continue;if($fresh||($oj['updated']??0)<$now-25){$oj['status']='error';$oj['error']='AI PC’de iş yarıda kesildi (ajan yeniden başladı). Lütfen tekrar deneyin.';aiSaveJob($oj);}}}
   $cancel=[];$job=null;
   // Hızlı dosya işleri (önizleme/indirme/silme) öne alınır; ajan üretimle meşgulken yalnızca onlar verilir.
   $quick=['read-local','delete-local','save-local'];$pick=null;
   foreach(aiJobs()as$j){
    if($j['status']==='running'&&!empty($j['cancel']))$cancel[]=$j['id'];
    if($j['status']!=='queued'||!empty($j['cloud']))continue;
    $isQuick=in_array($j['type']??'',$quick,true);
    if($isQuick&&(!$pick||!in_array($pick['type']??'',$quick,true)))$pick=$j;
    // 2.18.4: hesap motorları (Higgsfield / TopView) işi buluta gönderir; yerel üretim sürerken de ajana verilir.
    elseif(!$pick&&(!$busy||(in_array($j['engine']??'',['hfcli','tvmcp'],true)&&in_array($j['type']??'',['image','video'],true))))$pick=$j;
   }
   if($pick){$pick['status']='running';aiSaveJob($pick);$job=$pick;unset($job['text'],$job['error'],$job['cancel']);}
   return ['job'=>$job,'cancel'=>$cancel];
  });
  if($out['job']||$out['cancel'])break;
  $first=false;usleep(400000);
 }while(microtime(true)<$deadline&&!connection_aborted());
 echo json_encode($out,JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE);exit;
}

if($action==='chunk'){
 $id=(string)($d['id']??'');if(!aiValidId($id)){http_response_code(400);exit;}
 $text=is_string($d['text']??null)?$d['text']:'';$done=!empty($d['done']);$append=!empty($d['append']);$error=is_string($d['error']??null)?mb_substr($d['error'],0,300,'UTF-8'):'';
 $out=aiLock(function()use($id,$text,$done,$append,$error){
  aiBeat();
  $j=aiJob($id);if(!$j||$j['status']!=='running')return ['cancel'=>true];
  if(strlen($j['text'])+strlen($text)>AI_MAX_OUTPUT){$j['status']='error';$j['error']='Yanıt uzunluk sınırını aştı.';aiSaveJob($j);return ['cancel'=>true];}
  // append: büyük dosyalar parça parça gelir; parçalar her zaman sona eklenir.
  if(!$append&&str_starts_with(trim($text),'{')&&($done||empty($j['text']))){$j['text']=$text;}
  else{$j['text'].=$text;}
  if($error!==''){$j['status']='error';$j['error']=$error;}
  elseif($done)$j['status']=!empty($j['cancel'])?'cancelled':'done';
  // Kullanım defteri: hesap motorları (Higgsfield / TopView) iş bitince sayılır; TopView sonucu harcanan krediyi bildirir.
  if($j['status']==='done'&&in_array($j['engine']??'',['hfcli','tvmcp'],true)){$cr=0.0;if(($j['engine']??'')==='tvmcp'&&preg_match('/"credits":\s*([0-9.]+)/',substr($j['text'],0,4000).substr($j['text'],-4000),$m))$cr=(float)$m[1];aiUsageRaw($j['engine'],$cr);}
  if($j['status']!=='running'){$j['messages']=[];$j['content']='';}
  aiSaveJob($j);return ['cancel'=>!empty($j['cancel'])];
 });
 echo json_encode($out);exit;
}

http_response_code(400);

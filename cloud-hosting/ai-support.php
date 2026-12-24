<?php
declare(strict_types=1);
// AI Studio shared state. Chat content lives on the hosting only while a job is
// active and is purged after AI_JOB_TTL seconds; history stays in the browser.
const AI_JOB_TTL=1800;          // seconds a finished job is kept for polling
const AI_AGENT_ONLINE=25;       // heartbeat freshness in seconds
const AI_STALL=900;             // running job without progress is failed (long model loads)
const AI_MAX_MESSAGES=40;
const AI_MAX_CHARS=64000;       // per message (eklenen belge metni dahil)
const AI_MAX_TOTAL=160000;      // whole conversation
const AI_MAX_OUTPUT=45000000;   // safety cap for generated text (allows base64 3D GLB models & PNG images)
const AI_RATE_WINDOW=600;
const AI_RATE_MAX=150;          // jobs per account per window
const AI_QUEUE_MAX_WAIT=14400;  // a queued job may wait up to 4 h while the agent is online and busy
const AI_GEN_BODY_MAX=16000000; // request body cap for generation routes (base64 reference images)
const AI_REF_MAX=6000000;       // one reference image (data URI) at most

function aiDir():string{$d=__DIR__.'/.studio-state/ai';if(!is_dir($d.'/jobs'))mkdir($d.'/jobs',0700,true);return $d;}
function aiLock(callable $fn):mixed{$t0=microtime(true);$l=fopen(aiDir().'/ai.lock','c+');flock($l,LOCK_EX);$t1=microtime(true);try{return $fn();}finally{flock($l,LOCK_UN);fclose($l);$t2=microtime(true);if($t1-$t0>0.4||$t2-$t1>0.4)aiPerf(sprintf('lock wait=%.2f hold=%.2f',$t1-$t0,$t2-$t1));}}
// Geçici tanı (2.18.8): yavaş kilit / istekleri .studio-state/ai/perf.log dosyasına yazar (en çok ~400 KB).
// 2.18.14 Kullanım defteri: ücretli / hesap kredili motorların aylık sayacı (.studio-state/ai/usage-YYYY-AA.json).
// aiUsageRaw kilit İÇİNDEN, aiUsageAdd kilit DIŞINDAN çağrılır (iç içe flock aynı süreçte kilitlenir).
function aiUsageRaw(string $key,float $credits=0,int $in=0,int $out=0,bool $job=true):void{$key=preg_replace('/[^a-z0-9_:.-]/i','',$key);if($key==='')return;$f='usage-'.date('Y-m').'.json';$u=aiRead($f);$e=$u[$key]??['jobs'=>0,'credits'=>0,'in'=>0,'out'=>0];if($job)$e['jobs']++;$e['credits']=round($e['credits']+$credits,3);$e['in']+=$in;$e['out']+=$out;$u[$key]=$e;aiWrite($f,$u);}
function aiUsageAdd(string $key,float $credits=0,int $in=0,int $out=0,bool $job=true):void{aiLock(function()use($key,$credits,$in,$out,$job){aiUsageRaw($key,$credits,$in,$out,$job);});}
function aiUsageView():array{$lim=aiRead('usage-limits.json');$bal=[];foreach(explode('|',(string)(aiCaps()['bal']??''))as$kv){$x=explode('=',$kv);if(count($x)===2&&is_numeric($x[1]))$bal[$x[0]]=(float)$x[1];}return ['month'=>date('Y-m'),'usage'=>aiRead('usage-'.date('Y-m').'.json'),'limits'=>$lim,'balance'=>$bal];}
function aiPerf(string $msg):void{$p=aiDir().'/perf.log';if(@filesize($p)>400000)@rename($p,$p.'.1');$who=basename((string)($_SERVER['SCRIPT_NAME']??'')).' '.preg_replace('/[^a-z0-9_-]/i','',(string)($_GET['route']??($GLOBALS['aiPerfAction']??'')));@file_put_contents($p,date('H:i:s').' '.$who.' '.$msg."\n",FILE_APPEND);}
function aiRead(string $name,array $default=[]):array{$p=aiDir().'/'.$name;if(!is_file($p))return $default;$d=json_decode((string)file_get_contents($p),true);return is_array($d)?$d:$default;}
function aiWrite(string $name,array $value):void{$p=aiDir().'/'.$name;$t=$p.'.tmp';file_put_contents($t,json_encode($value,JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE|JSON_THROW_ON_ERROR));chmod($t,0600);rename($t,$p);}
function aiValidId(string $id):bool{return (bool)preg_match('/^[a-f0-9]{32}$/',$id);}
function aiJob(string $id):?array{if(!aiValidId($id))return null;$j=aiRead('jobs/'.$id.'.json');return $j?:null;}
function aiSaveJob(array $j):void{$j['updated']=time();aiWrite('jobs/'.$j['id'].'.json',$j);}
function aiJobs():array{$out=[];foreach(glob(aiDir().'/jobs/*.json')?:[]as$p){$j=json_decode((string)file_get_contents($p),true);if(is_array($j)&&aiValidId($j['id']??''))$out[]=$j;}usort($out,fn($a,$b)=>$a['created']<=>$b['created']);return $out;}
// 2.18.11: kalp atışı zamanı küçük ayrı dosyada (beat.json); 1 MB'lık heartbeat.json yalnız içerik değişince yazılır (disk yıpranmasın).
function aiHeartbeat():array{$h=aiRead('heartbeat.json',['time'=>0,'models'=>[]]);$b=aiRead('beat.json');if((int)($b['time']??0)>(int)($h['time']??0))$h['time']=(int)$b['time'];return $h;}
function aiBeat():void{aiWrite('beat.json',['time'=>time()]);}
function aiCaps():array{$h=aiHeartbeat();return aiOnline()&&is_array($h['caps']??null)?$h['caps']:[];}
// Agent capability report: only known keys, booleans or short strings.
function aiCleanCaps(mixed $c):array{$out=[];if(!is_array($c))return $out;foreach(['agent','comfy','zimage','zimagegguf','zimage_nsfw','klein9b','klein4b','qwen','qwenedit','upscaler','facedetail','wan5b','wan14flf','mp4','hy3d','hy3dFull','llm','seedvr2','tts','ttsClone','stt','rmbg','ltx','hy3dmv','voiceF','hfcli','zloras','updates','voices','music','sfx','freya','omnivoice','tvmcp','hfmodels','tvmodels','juggernaut','realvis','bigasp','lustify','pony_v6','pony_realism','illustrious','big_love','chroma','flux_krea','fluxedup','flux_uncensored','custom_ckpts','health','bal']as$k){if(!array_key_exists($k,$c))continue;$v=$c[$k];if(is_bool($v))$out[$k]=$v;elseif($k==='bal'&&is_string($v)&&preg_match('/^[a-z0-9=|.]{0,80}$/',$v))$out[$k]=$v;elseif($k==='health'&&is_string($v)&&preg_match('/^[a-z0-9=|.-]{0,120}$/',$v))$out[$k]=$v;elseif($k==='updates'&&is_string($v)&&preg_match('/^[A-Za-z0-9._:| -]{0,600}$/',$v))$out[$k]=$v;elseif(($k==='hfmodels'||$k==='tvmodels')&&is_string($v)){if(preg_match('/^[A-Za-z0-9 ._()+~|-]{0,4000}$/',$v))$out[$k]=$v;}elseif($k==='voices'&&is_string($v)&&preg_match('/^[\\p{L}0-9 ._:|()+-]{0,900}$/u',$v))$out[$k]=$v;elseif(is_string($v)&&preg_match('/^[A-Za-z0-9._:\/-]{0,250}$/',$v))$out[$k]=$v;}return $out;}
// Clean data:image URIs for reference images (max 3).
function aiCleanImages(mixed $list):array{$out=[];if(!is_array($list))return $out;$b64='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';foreach($list as $i){if(count($out)>=10)break;if(!is_string($i)||strlen($i)>AI_REF_MAX||!preg_match('#^data:image/(png|jpe?g|webp);base64,#',$i,$m))continue;$body=substr($i,strlen($m[0]));if($body!==''&&strspn($body,$b64)===strlen($body))$out[]=$i;}return $out;}
// Ses / video girdisi (seslendirme klonu ya da altyazı için): yalnız bilinen MIME türleri, temiz base64, boyut sınırı.
function aiCleanMedia(mixed $uri,int $max=AI_GEN_BODY_MAX):string{if(!is_string($uri)||$uri===''||strlen($uri)>$max)return '';if(!preg_match('#^data:(audio/(mpeg|mp3|wav|x-wav|wave|mp4|x-m4a|aac|ogg|webm|flac)|video/(mp4|quicktime|webm));base64,#',$uri,$m))return '';$body=substr($uri,strlen($m[0]));return ($body!==''&&strspn($body,'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=')===strlen($body))?$uri:'';}
// Position of a queued job (0 = running or next).
function aiQueuePos(array $job):int{if(($job['status']??'')!=='queued')return 0;$n=0;foreach(aiJobs()as$j){if(empty($j['cloud'])&&in_array($j['status'],['queued','running'],true)&&$j['created']<=$job['created']&&$j['id']!==$job['id'])$n++;}return $n;}
// AI PC'de sırada / üretimde olan tüm işler (her kullanıcı): tür, durum, kim, kaç saniyedir. Hızlı dosya işleri sayılmaz.
function aiActiveJobs(string $me):array{$out=[];$now=time();foreach(aiJobs()as$j){if(!empty($j['cloud'])||!in_array($j['status']??'',['queued','running'],true)||in_array($j['type']??'',['read-local','delete-local','save-local'],true))continue;$who=(string)($j['email']??'');$out[]=['type'=>(string)($j['type']??''),'status'=>$j['status'],'mine'=>hash_equals($who,$me),'who'=>mb_substr(explode('@',$who)[0],0,24,'UTF-8'),'sec'=>max(0,$now-(int)($j['created']??$now)),'created'=>(int)($j['created']??0),'count'=>(int)($j['count']??1)];}usort($out,fn($a,$b)=>($a['status']==='running'?0:1)<=>($b['status']==='running'?0:1)?:$a['created']<=>$b['created']);return array_slice($out,0,20);}
function aiOnline():bool{return aiHeartbeat()['time']>time()-AI_AGENT_ONLINE;}
function aiModels():array{$h=aiHeartbeat();return aiOnline()&&is_array($h['models']??null)?$h['models']:[];}
function aiWorkspace():array{$h=aiHeartbeat();return aiOnline()&&is_array($h['workspace']??null)?$h['workspace']:[];}
function aiPaired():bool{$c=aiRead('config.json');return is_string($c['keyHash']??null)&&$c['keyHash']!=='';}
// Called inside aiLock: fails stalled jobs and removes expired ones.
function aiHousekeeping():void{
 $now=time();
 foreach(glob(aiDir().'/jobs/*.json')?:[] as $p){
  $mtime=(int)@filemtime($p);
  if($mtime&&$mtime<$now-AI_JOB_TTL){@unlink($p);continue;}
  $c=(string)@file_get_contents($p);
  $j=json_decode($c,true);
  if(!is_array($j)||empty($j['id']))continue;
  $active=in_array($j['status']??'',['queued','running'],true);
  $stall_limit=AI_STALL;
  if($active&&$j['status']==='running'&&($j['updated']??0)<$now-$stall_limit){
   $j['status']='error';$j['error']='AI PC’den yanıt kesildi.';aiSaveJob($j);
  }elseif($active&&$j['status']==='queued'&&(($j['created']??0)<$now-AI_QUEUE_MAX_WAIT||(!aiOnline()&&($j['created']??0)<$now-300))){
   $j['status']='error';$j['error']='AI PC isteği almadı. Bilgisayarın açık olduğundan emin olun.';aiSaveJob($j);
  }elseif(!$active&&($j['updated']??0)<$now-(in_array($j['type']??'',['image','video','generate-3d','audio'],true)&&empty($j['cloud'])?1500:300)){
   @unlink($p);
  }
 }
}

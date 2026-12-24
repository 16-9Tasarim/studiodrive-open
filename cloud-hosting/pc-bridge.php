<?php
declare(strict_types=1);
// Bilgisayar paylaşım ajanlarının (pc_share_agent.py) tek giriş noktası. Her bilgisayar kendi anahtarıyla gelir;
// sunucu yalnız anahtarın SHA-256 özetini saklar. Ajan yalnız dışarı doğru HTTPS isteği yapar, port açmaz.
header('Cache-Control: no-store');header('Content-Type: application/json; charset=utf-8');header('X-Content-Type-Options: nosniff');
if($_SERVER['REQUEST_METHOD']!=='POST'){http_response_code(405);exit;}
require_once __DIR__.'/accounts.php';
securityLoginCheck();
$dir=__DIR__.'/.studio-state/pc';
$devices=is_file($dir.'/devices.json')?json_decode((string)file_get_contents($dir.'/devices.json'),true):[];
$supplied=(string)($_SERVER['HTTP_X_STUDIO_AGENT']??'');$id=null;
if(is_array($devices)&&preg_match('/^[a-f0-9]{64}$/',$supplied)){$h=hash('sha256',$supplied);foreach($devices as$k=>$d)if(is_string($d['keyHash']??null)&&hash_equals($d['keyHash'],$h)){$id=(string)$k;break;}}
if($id===null||!preg_match('/^[a-f0-9]{16}$/',$id)){securityFailure('pc-bridge',false);http_response_code(401);exit;}
$base=$dir.'/'.$id;if(!is_dir($base))mkdir($base,0700,true);
$raw=file_get_contents('php://input',false,null,0,12582913);
if($raw===false||strlen($raw)>12582912){http_response_code(413);exit;}
$d=json_decode($raw,true);if(!is_array($d)){http_response_code(400);exit;}
$action=(string)($d['action']??'');
if($action==='poll'){
 // Paylaşım listesi + disk doluluğu her yoklamada gelir (yalnız bilinen alanlar, kısa metinler).
 $shares=[];foreach(array_slice((array)($d['shares']??[]),0,64)as$s){if(!is_array($s))continue;$name=trim(preg_replace('~[/\\\\\x00-\x1f]+~u','',(string)($s['name']??'')));if($name===''||str_starts_with($name,'.'))continue;
  $num=fn($v)=>is_numeric($v)&&$v>=0?(int)$v:null;$shares[]=['name'=>mb_substr($name,0,80,'UTF-8'),'kind'=>($s['kind']??'')==='disk'?'disk':'folder','online'=>!empty($s['online']),'readonly'=>!empty($s['readonly']),'total'=>$num($s['total']??null),'used'=>$num($s['used']??null),'free'=>$num($s['free']??null),'mtime'=>$num($s['mtime']??null)];}
 $hb=['time'=>time(),'shares'=>$shares,'os'=>mb_substr(preg_replace('/[^\w .()-]/u','',(string)($d['os']??'')),0,40,'UTF-8'),'agent'=>mb_substr(preg_replace('/[^\w.-]/','',(string)($d['agent']??'')),0,20)];
 file_put_contents($base.'/heartbeat.json.tmp',json_encode($hb,JSON_UNESCAPED_UNICODE),LOCK_EX);rename($base.'/heartbeat.json.tmp',$base.'/heartbeat.json');
 // Eski (60 sn'den uzun bekleyen) istekler temizlenir; en çok 6 istek birden verilir.
 $jobs=[];foreach(glob($base.'/*.request')?:[]as$p){$j=json_decode((string)file_get_contents($p),true);if(!is_array($j)||($j['created']??0)<time()-60){@unlink($p);continue;}$jobs[]=$j;if(count($jobs)>=6)break;}
 echo json_encode(['requests'=>$jobs],JSON_UNESCAPED_UNICODE);exit;
}
if($action==='result'){
 $rid=(string)($d['id']??'');if(!preg_match('/^[a-f0-9]{32}$/',$rid)){http_response_code(400);exit;}
 if(is_file($base.'/'.$rid.'.request')){$tmp=$base.'/'.$rid.'.tmp';file_put_contents($tmp,json_encode(['result'=>$d['result']??null,'error'=>is_string($d['error']??null)?mb_substr($d['error'],0,300,'UTF-8'):''],JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE));rename($tmp,$base.'/'.$rid.'.result');@unlink($base.'/'.$rid.'.request');}
 echo '{"ok":true}';exit;
}
http_response_code(400);

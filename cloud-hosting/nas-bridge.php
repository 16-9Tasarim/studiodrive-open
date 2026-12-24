<?php
declare(strict_types=1);
header('Cache-Control: no-store');header('Content-Type: application/json; charset=utf-8');header('X-Content-Type-Options: nosniff');
if($_SERVER['REQUEST_METHOD']!=='POST'){http_response_code(405);exit;}
require_once __DIR__.'/accounts.php';
securityLoginCheck('nas-bridge');
$base=__DIR__.'/.studio-state/bridge';if(!is_dir($base))mkdir($base,0700,true);
$cfgFile=__DIR__.'/.studio-state/bridge-config.json';
$config=is_file($cfgFile)?json_decode((string)file_get_contents($cfgFile),true):null;
$expected=is_array($config)&&is_string($config['keyHash']??null)?$config['keyHash']:'';
$supplied=(string)($_SERVER['HTTP_X_STUDIO_AGENT']??'');
if($expected===''||$supplied===''||!hash_equals($expected,hash('sha256',$supplied))){securityFailure('nas-bridge');http_response_code(401);exit;}
$raw=file_get_contents('php://input',false,null,0,8388609);
if($raw===false||strlen($raw)>8388608){http_response_code(413);exit;}
$d=json_decode($raw,true)??[];
file_put_contents($base.'/heartbeat',(string)time(),LOCK_EX);
if(($d['action']??'')==='poll'){
 $jobs=[];foreach(glob($base.'/*.request')?:[]as$p){$jobs[]=json_decode((string)file_get_contents($p),true);if(count($jobs)>=4)break;}
 echo json_encode(['requests'=>$jobs]);exit;
}
if(($d['action']??'')==='result'){$id=$d['id']??'';if(!preg_match('/^[a-f0-9]{32}$/',$id)){http_response_code(400);exit;}
 if(is_file($base.'/'.$id.'.request')){$tmp=$base.'/'.$id.'.tmp';file_put_contents($tmp,json_encode($d,JSON_INVALID_UTF8_SUBSTITUTE));rename($tmp,$base.'/'.$id.'.result');unlink($base.'/'.$id.'.request');}
 echo '{"ok":true}';exit;
}
http_response_code(400);

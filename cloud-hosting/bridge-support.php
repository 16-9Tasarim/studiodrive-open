<?php
function bridgeOnline():bool{$p=__DIR__.'/.studio-state/bridge/heartbeat';return is_file($p)&&(int)file_get_contents($p)>time()-25;}
// 2.10.1: NAS kaynağı kaldırıldı; köprü hiçbir kaynakta kullanılmaz.
function bridgeSource(int $source):bool {return false;}
function bridgeCall(string $action,array $args=[]):array {
 if(!bridgeOnline())throw new Exception('NAS köprü bilgisayarı çevrimdışı. Bilgisayar ve StudioDrive açık olmalı.');
 $base=__DIR__.'/.studio-state/bridge';$id=bin2hex(random_bytes(16));$request=['id'=>$id,'action'=>$action,'args'=>$args,'created'=>time()];$p=$base.'/'.$id;
 file_put_contents($p.'.tmp',json_encode($request,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR));rename($p.'.tmp',$p.'.request');
 $deadline=microtime(true)+23;while(microtime(true)<$deadline){clearstatcache();if(is_file($p.'.result')){$d=json_decode(file_get_contents($p.'.result'),true);unlink($p.'.result');if(!empty($d['error']))throw new Exception($d['error']);return $d['result'];}usleep(150000);}
 @unlink($p.'.request');throw new Exception('NAS yanıtı zaman aşımına uğradı. Yenilemeyi deneyin.');
}
function bridgeHandle(string $route,string $rel,array $body):never {
 global $account;$args=['path'=>$rel];
 if($route==='list')reply(bridgeCall('list',$args));
 if($route==='mkdir'){bridgeCall('mkdir',$args);reply(['ok'=>true]);}
 if(in_array($route,['file','video-stream'],true)){
  if($route==='video-stream'&&!isVideoPath($rel))throw new Exception('Yalnızca bilinen video uzantıları oynatılabilir.');
  $stat=bridgeCall('stat',$args);$size=$stat['size'];$start=0;$end=$size-1;
  if(isset($_SERVER['HTTP_RANGE'])){if(!preg_match('/^bytes=(\d*)-(\d*)$/',$_SERVER['HTTP_RANGE'],$m))fail('Geçersiz aralık.',416);if($m[1]==='')$start=max(0,$size-(int)$m[2]);else{$start=(int)$m[1];if($m[2]!=='')$end=min($end,(int)$m[2]);}if($start>$end||$start>=$size)fail('Geçersiz aralık.',416);http_response_code(206);header("Content-Range: bytes $start-$end/$size");}
  header('Content-Type: '.($route==='video-stream'?videoContentType($rel):($stat['mime']??'application/octet-stream')));header('X-Content-Type-Options: nosniff');header('Accept-Ranges: bytes');header("Content-Disposition: ".($route==='file'?'attachment':'inline')."; filename*=UTF-8''".rawurlencode(basename($rel)));
  set_time_limit(0);if($_SERVER['REQUEST_METHOD']!=='HEAD')for($offset=$start;$offset<=$end&&!connection_aborted();){$d=bridgeCall('read',['path'=>$rel,'offset'=>$offset,'count'=>min(1048576,$end-$offset+1)]);$b=base64_decode($d['data'],true);if($b===false||$b==='')break;echo $b;$offset+=strlen($b);flush();}exit;
 }
 if($route==='thumb'){$d=bridgeCall('thumb',$args);header('Content-Type: '.$d['mime']);echo base64_decode($d['data']);exit;}
 if($route==='upload-chunk'){$id=$_GET['id']??'';if(!preg_match('/^[a-f0-9]{32}$/',$id))fail('Geçersiz aktarım.');$data=file_get_contents('php://input',false,null,0,4194305);if(strlen($data)>4194304)fail('Parça sınırı 4 MB.');if(($_GET['final']??'')==='1'){global $lock;flock($lock,LOCK_EX);try{uploadReplacement($source=(int)($_GET['source']??0),$rel);}finally{flock($lock,LOCK_UN);}}bridgeCall('upload',['path'=>$rel,'id'=>$id,'offset'=>(int)($_GET['offset']??0),'final'=>($_GET['final']??'')==='1','data'=>base64_encode($data)]);reply(['ok'=>true]);}
 if($route==='file-operation'){
  foreach($body['items']??[]as$i){$from=clean($i['path']);if(!$from)throw new Exception('NAS kökünde işlem yapılamaz.');$op=$body['operation']??'';
   if($op==='trash'){$id=bin2hex(random_bytes(16));$target='.StudioDrive-Trash/'.$id.'/'.basename($from);bridgeCall('trash',['path'=>$from,'trash'=>$target]);$rows=saved('trash');$rows[]=['id'=>$id,'source'=>(int)$i['source'],'bridge'=>true,'path'=>$from,'trash'=>$target,'dir'=>(bool)$i['dir'],'time'=>time(),'actor'=>$account['email']];save('trash',$rows);}
   elseif(in_array($op,['copy','move','rename'],true)){$to=$op==='rename'?clean((str_contains($from,'/')?dirname($from).'/':'').$body['name']):clean(($body['path']??'').'/'.basename($from));if(isset($body['source'])&&(int)$body['source']!==(int)$i['source'])throw new Exception('NAS için aynı depolamada hedef seçin.');bridgeCall($op,['path'=>$from,'target'=>$to]);}
   else throw new Exception('NAS işlemi desteklenmiyor.');
  }reply(job('NAS dosya işlemi'));
 }
 if($route==='search'){$d=bridgeCall('search',['path'=>clean($_GET['root']??''),'q'=>$_GET['q']??'']);foreach($d['results']as&$r)$r['source']=(int)($_GET['source']??0);reply($d);}
 throw new Exception('Bu özellik NAS köprüsünde henüz kullanılabilir değil.');
}

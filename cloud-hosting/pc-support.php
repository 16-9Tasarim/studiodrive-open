<?php
// 2.11: "Bilgisayarlar" kaynağı. Eşleştirilmiş her bilgisayar (AI PC, ofis PC'leri) seçtiği disk ve klasörleri
// yerinde, canlı paylaşır; bilgisayar kapalıyken listede görünmez. Ofisten daha önce KOPYALANARAK paylaşılanlar
// (Windows sağ tık eklentisi kayıtları) “Kopyalanan paylaşımlar” altında bilgisayar adına göre her zaman listelenir.
const PC_COPIES='Kopyalanan paylaşımlar';
const PC_ONLINE=25;
function pcDir():string{$d=__DIR__.'/.studio-state/pc';if(!is_dir($d))mkdir($d,0700,true);return $d;}
function pcDevices():array{$p=pcDir().'/devices.json';$d=is_file($p)?json_decode((string)file_get_contents($p),true):[];return is_array($d)?$d:[];}
function pcSaveDevices(array $d):void{$p=pcDir().'/devices.json';file_put_contents($p.'.tmp',json_encode($d,JSON_UNESCAPED_UNICODE),LOCK_EX);rename($p.'.tmp',$p);}
function pcHeartbeat(string $id):array{$p=pcDir().'/'.$id.'/heartbeat.json';$h=is_file($p)?json_decode((string)file_get_contents($p),true):[];return is_array($h)?$h:[];}
function pcIsOnline(string $id):bool{return (int)(pcHeartbeat($id)['time']??0)>time()-PC_ONLINE;}
function pcOnlineDevices():array{$out=[];foreach(pcDevices()as$id=>$d)if(pcIsOnline($id))$out[$id]=$d+['heartbeat'=>pcHeartbeat($id)];uasort($out,fn($a,$b)=>strcasecmp($a['name'],$b['name']));return $out;}
function pcSourceIndex():int{return 1+count(saved('google-connections'));}
function pcSource(int $source):bool{return $source>0&&$source===pcSourceIndex();}
function pcSourceRow():array{$n=count(pcOnlineDevices());return ['name'=>'Bilgisayarlar','type'=>'rclone','path'=>'pcbridge:','provider'=>'pcbridge','note'=>$n?$n.' bilgisayar açık; paylaşılan diskler ve klasörler canlı.':'Şu an açık bilgisayar yok. Kopyalanan paylaşımlar yine de görünür.'];}
function pcCall(string $id,string $action,array $args=[],float $wait=23):array{
 if(!pcIsOnline($id))throw new Exception('Bu bilgisayar şu an kapalı ya da çevrimdışı.');
 $base=pcDir().'/'.$id;$rid=bin2hex(random_bytes(16));$p=$base.'/'.$rid;
 file_put_contents($p.'.tmp',json_encode(['id'=>$rid,'action'=>$action,'args'=>$args,'created'=>time()],JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR));rename($p.'.tmp',$p.'.request');
 $deadline=microtime(true)+$wait;while(microtime(true)<$deadline){clearstatcache();if(is_file($p.'.result')){$d=json_decode((string)file_get_contents($p.'.result'),true);@unlink($p.'.result');if(!empty($d['error']))throw new Exception((string)$d['error']);return is_array($d['result']??null)?$d['result']:[];}usleep(120000);}
 @unlink($p.'.request');throw new Exception('Bilgisayar zamanında yanıt vermedi. Yenilemeyi deneyin.');
}
// "Bilgisayar adı/paylaşım/yol" → [cihaz kimliği, cihaz içi yol]
function pcResolve(string $rel):array{
 $parts=array_values(array_filter(explode('/',$rel),'strlen'));if(!$parts)throw new Exception('Bir bilgisayar seçin.');
 foreach(pcDevices()as$id=>$d)if(strcasecmp($d['name'],$parts[0])===0){if(!pcIsOnline($id))throw new Exception($d['name'].' şu an kapalı.');return [$id,implode('/',array_slice($parts,1)),$d['name']];}
 throw new Exception('Bilgisayar bulunamadı ya da kapalı.');
}
function pcItem(string $name,bool $dir,int $size=0,int $ts=0,array $extra=[]):array{return ['name'=>$name,'dir'=>$dir,'size'=>$size,'modified'=>$ts?date('d.m.Y H:i',$ts):'','modified_ts'=>$ts]+$extra;}
// ---- Kopyalanan paylaşımlar (Windows eklentisinin yükleme kayıtları)
function pcCopies():array{
 global $state;$labels=accountStore(function(&$db){$o=[];foreach($db['desktop_devices']??[]as$id=>$d)$o[$id]=$d['label']??'Bilgisayar';return $o;});
 $sources=googleSources();$out=[];
 foreach(glob($state.'/desktop-receipt-*.json')?:[]as$f){$r=json_decode((string)file_get_contents($f),true);if(!is_array($r)||($r['status']??'')!=='done')continue;
  if(($sources[$r['source']]['path']??null)!==($r['sourcePath']??''))continue;
  $label=preg_replace('~[/\\\\]~','-',(string)($labels[$r['device']]??'Eski bilgisayar'));$name=basename((string)$r['prefix']);$key=$label.'/'.$name;$n=2;while(isset($out[$key]))$key=$label.'/'.$name.' ('.$n++.')';
  $out[$key]=['label'=>$label,'name'=>basename($key),'source'=>(int)$r['source'],'prefix'=>(string)$r['prefix'],'dir'=>!empty($r['directory']),'time'=>(int)($r['created']??0),'from'=>$sources[$r['source']]['name']??''];}
 return $out;
}
function pcCopiesHandle(string $route,array $parts,array $body):never{
 $copies=pcCopies();
 if($route!=='list'&&$route!=='file'&&$route!=='thumb'&&$route!=='video-stream'&&$route!=='storage')throw new Exception('Kopyalanan paylaşımlar burada salt okunur; düzenlemek için kopyanın bulunduğu depolamayı açın.');
 if(count($parts)===1){$labels=[];foreach($copies as$c)$labels[$c['label']]=max($labels[$c['label']]??0,$c['time']);ksort($labels);reply(array_map(fn($l,$t)=>pcItem($l,true,0,$t),array_keys($labels),$labels));}
 if(count($parts)===2){$rows=[];foreach($copies as$c)if($c['label']===$parts[1])$rows[]=pcItem($c['name'],$c['dir'],0,$c['time'],['copyOf'=>$c['from']]);reply($rows);}
 $c=$copies[$parts[1].'/'.$parts[2]]??null;if(!$c)throw new Exception('Kopya kaydı bulunamadı.');
 $inner=clean($c['prefix'].(count($parts)>3?'/'.implode('/',array_slice($parts,3)):''));
 if($c['source']===0){if($route==='list')reply(listdir($inner));pcHostedFile($route,$inner);}
 googleHandle($route,$c['source'],$inner,$body);throw new Exception('Desteklenmeyen işlem.');
}
function pcHostedFile(string $route,string $rel):never{
 $p=pathfor($rel);if(!is_file($p))throw new Exception('Dosya bulunamadı.');
 if($route==='thumb'){$t=mediathumb($p);header('Content-Type: image/jpeg');readfile($t);exit;}
 $inline=$route==='video-stream'&&isVideoPath($p);header('Content-Type: '.($inline?videoContentType($p):'application/octet-stream'));header('X-Content-Type-Options: nosniff');header("Content-Security-Policy: default-src 'none'; sandbox");header("Content-Disposition: ".($inline?'inline':'attachment')."; filename*=UTF-8''".rawurlencode(basename($rel)));header('Content-Length: '.filesize($p));readfile($p);exit;
}
// ---- Canlı paylaşımlar
function pcStorage():array{$rows=[];foreach(pcOnlineDevices()as$id=>$d)foreach((array)($d['heartbeat']['shares']??[])as$s)$rows[]=['device'=>$d['name'],'os'=>$d['heartbeat']['os']??'','name'=>$s['name']??'','kind'=>$s['kind']??'folder','total'=>$s['total']??null,'used'=>$s['used']??null,'free'=>$s['free']??null,'readonly'=>!empty($s['readonly'])];return ['pc'=>true,'shares'=>$rows,'checked'=>time()];}
function pcSnapshot(string $rel):array{[$id,$p]=pcResolve($rel);$parent=str_contains($p,'/')?dirname($p):'';if($p==='')return ['exists'=>true,'dir'=>true];$rows=pcCall($id,'list',['path'=>$parent]);$m=array_values(array_filter($rows,fn($r)=>$r['name']===basename($p)));return $m?['exists'=>true,'dir'=>$m[0]['dir'],'entry'=>$m[0]]:['exists'=>false];}
function pcTrash(string $rel,bool $dir=false):void{
 global $account;[$id,$p]=pcResolve($rel);if(substr_count($p,'/')<1)throw new Exception('Paylaşılan disk ya da klasörün kendisi silinemez.');
 $share=explode('/',$p)[0];$tid=bin2hex(random_bytes(16));$target=$share.'/.StudioDrive-Trash/'.$tid.'/'.basename($p);pcCall($id,'trash',['path'=>$p,'trash'=>$target]);
 $rows=saved('trash');$rows[]=['id'=>$tid,'source'=>pcSourceIndex(),'pc'=>$id,'pcPath'=>$p,'pcTrash'=>$target,'path'=>$rel,'trash'=>$target,'dir'=>$dir,'time'=>time(),'actor'=>$account['email']];save('trash',$rows);
}
function pcRestore(array $r):void{pcCall((string)$r['pc'],'restore',['path'=>$r['pcPath'],'trash'=>$r['pcTrash'],'target'=>$r['pcPath']],60);}
function pcPurge(array $r):void{pcCall((string)$r['pc'],'purge',['path'=>$r['pcPath'],'trash'=>$r['pcTrash']],60);}
function pcHandle(string $route,string $rel,array $body):never{
 $parts=array_values(array_filter(explode('/',$rel),'strlen'));
 if($route==='storage')reply(pcStorage());
 if($route==='search'){$q=(string)($_GET['q']??'');$out=[];$states=[];foreach(pcOnlineDevices()as$id=>$d){try{$r=pcCall($id,'search',['path'=>'','q'=>$q]);foreach($r['results']??[]as$x){$x['path']=$d['name'].'/'.$x['path'];$x['source']=pcSourceIndex();$out[]=$x;}$states[]=['name'=>$d['name'],'status'=>'done','indexed'=>$r['states'][0]['indexed']??0];}catch(Throwable $e){$states[]=['name'=>$d['name'],'status'=>'partial','indexed'=>0,'error'=>$e->getMessage()];}}reply(['results'=>array_slice($out,0,100),'count'=>count($out),'states'=>$states]);}
 if($route==='file-operation'){
  $op=$body['operation']??'';
  foreach($body['items']??[]as$i){$from=clean((string)$i['path']);[$fid,$fp]=pcResolve($from);
   if(substr_count($fp,'/')<1)throw new Exception('Paylaşılan disk ya da klasörün kendisi değiştirilemez.');
   if($op==='trash'){pcTrash($from,!empty($i['dir']));continue;}
   if(!in_array($op,['copy','move','rename'],true))throw new Exception('Bu işlem bilgisayar paylaşımlarında desteklenmiyor.');
   if(isset($body['source'])&&(int)$body['source']!==pcSourceIndex())throw new Exception('Bilgisayar paylaşımından başka depolamaya aktarım için dosyayı indirip yükleyin.');
   if($op==='rename')$to=(str_contains($fp,'/')?dirname($fp).'/':'').basename(clean((string)($body['name']??'')));
   else{[$tid,$tp]=pcResolve(clean((string)($body['path']??'')));if($tid!==$fid)throw new Exception('Aynı bilgisayardaki bir hedef seçin.');if($tp==='')throw new Exception('Bir paylaşım klasörü seçin.');$to=$tp.'/'.basename($fp);}
   pcCall($fid,$op,['path'=>$fp,'target'=>$to],120);
  }reply(job('Bilgisayar dosya işlemi'));
 }
 if(!$parts){
  if($route!=='list')throw new Exception('Önce bir bilgisayar açın.');
  $rows=[];foreach(pcOnlineDevices()as$d)$rows[]=pcItem($d['name'],true,0,(int)$d['heartbeat']['time'],['pc'=>['os'=>$d['heartbeat']['os']??'','shares'=>count((array)($d['heartbeat']['shares']??[]))]]);
  if(pcCopies())$rows[]=pcItem(PC_COPIES,true,0,0,['copies'=>true]);reply($rows);
 }
 if($parts[0]===PC_COPIES)pcCopiesHandle($route,$parts,$body);
 [$id,$p,$devName]=pcResolve($rel);$call=fn(string $a,array $args=[],float $w=23)=>pcCall($id,$a,$args,$w);
 if($p===''){
  if($route!=='list')throw new Exception('Bilgisayarın kendisinde bu işlem yapılamaz.');
  $hb=pcHeartbeat($id);$rows=[];foreach((array)($hb['shares']??[])as$s)if(!empty($s['online']))$rows[]=pcItem((string)$s['name'],true,0,(int)($s['mtime']??0),['share'=>['kind'=>$s['kind']??'folder','total'=>$s['total']??null,'used'=>$s['used']??null,'free'=>$s['free']??null,'readonly'=>!empty($s['readonly'])]]);reply($rows);
 }
 if($route==='list')reply($call('list',['path'=>$p]));
 if($route==='mkdir'){$call('mkdir',['path'=>$p]);reply(['ok'=>true]);}
 if(in_array($route,['file','video-stream'],true)){
  if($route==='video-stream'&&!isVideoPath($p))throw new Exception('Yalnızca bilinen video uzantıları oynatılabilir.');
  $stat=$call('stat',['path'=>$p]);$size=(int)$stat['size'];$start=0;$end=$size-1;
  if(isset($_SERVER['HTTP_RANGE'])){if(!preg_match('/^bytes=(\d*)-(\d*)$/',$_SERVER['HTTP_RANGE'],$m))fail('Geçersiz aralık.',416);if($m[1]==='')$start=max(0,$size-(int)$m[2]);else{$start=(int)$m[1];if($m[2]!=='')$end=min($end,(int)$m[2]);}if($start>$end||$start>=$size)fail('Geçersiz aralık.',416);http_response_code(206);header("Content-Range: bytes $start-$end/$size");}
  header('Content-Type: '.($route==='video-stream'?videoContentType($p):($stat['mime']??'application/octet-stream')));header('X-Content-Type-Options: nosniff');header('Accept-Ranges: bytes');header('Content-Length: '.max(0,$end-$start+1));header("Content-Disposition: ".($route==='file'?'attachment':'inline')."; filename*=UTF-8''".rawurlencode(basename($p)));
  set_time_limit(0);if($_SERVER['REQUEST_METHOD']!=='HEAD')for($offset=$start;$offset<=$end&&!connection_aborted();){$d=$call('read',['path'=>$p,'offset'=>$offset,'count'=>min(2097152,$end-$offset+1)]);$b=base64_decode((string)$d['data'],true);if($b===false||$b==='')break;echo $b;$offset+=strlen($b);flush();}exit;
 }
 if($route==='thumb'){$d=$call('thumb',['path'=>$p]);$bytes=(string)base64_decode((string)$d['data']);$mime=safeImageMime($bytes);if($mime===''){http_response_code(415);exit;}header('Content-Type: '.$mime);header('X-Content-Type-Options: nosniff');header('Cache-Control: private, max-age=600');echo $bytes;exit;}
 if($route==='upload-chunk'){
  $uid=$_GET['id']??'';if(!preg_match('/^[a-f0-9]{32}$/',$uid))fail('Geçersiz aktarım.');$data=file_get_contents('php://input',false,null,0,4194305);if(strlen($data)>4194304)fail('Parça sınırı 4 MB.');
  if(($_GET['final']??'')==='1'){global $lock;flock($lock,LOCK_EX);try{uploadReplacement(pcSourceIndex(),$rel);}finally{flock($lock,LOCK_UN);}}
  $call('upload',['path'=>$p,'id'=>$uid,'offset'=>(int)($_GET['offset']??0),'final'=>($_GET['final']??'')==='1','data'=>base64_encode($data)],45);reply(['ok'=>true]);
 }
 throw new Exception('Bu özellik bilgisayar paylaşımlarında henüz kullanılamıyor.');
}
// ---- Yönetici: bilgisayar eşleştirme
function pcAdminRoute(string $route,array $body):never{
 global $account;if(!$account['owner'])fail('Bilgisayar bağlantılarını yalnızca yöneticiler yönetebilir.',403);
 if($route==='pc-devices'){$out=[];foreach(pcDevices()as$id=>$d){$h=pcHeartbeat($id);$out[]=['id'=>$id,'name'=>$d['name'],'created'=>$d['created']??0,'online'=>pcIsOnline($id),'os'=>$h['os']??'','agent'=>$h['agent']??'','shares'=>array_map(fn($s)=>['name'=>$s['name']??'','kind'=>$s['kind']??'','online'=>!empty($s['online']),'total'=>$s['total']??null,'used'=>$s['used']??null,'readonly'=>!empty($s['readonly'])],(array)($h['shares']??[])),'seen'=>(int)($h['time']??0)];}reply($out);}
 if($route==='pc-pair'){
  $name=trim(preg_replace('~[/\\\\:*?"<>|\x00-\x1f]+~u','',(string)($body['name']??'')));if($name===''||mb_strlen($name,'UTF-8')>40)fail('1–40 karakterlik bir bilgisayar adı yazın.');
  if($name===PC_COPIES)fail('Bu ad ayrılmış.');$devs=pcDevices();foreach($devs as$d)if(strcasecmp($d['name'],$name)===0)fail('Bu adla eşleştirilmiş bir bilgisayar var.');if(count($devs)>=20)fail('En fazla 20 bilgisayar.');
  $id=bin2hex(random_bytes(8));$key=bin2hex(random_bytes(32));$devs[$id]=['name'=>$name,'keyHash'=>hash('sha256',$key),'created'=>time(),'by'=>$account['email']];pcSaveDevices($devs);
  accountStore(function(&$db)use($account,$name){auditAccount($db,'pc-pair:'.$account['email'],$name);});reply(['id'=>$id,'name'=>$name,'key'=>$key]);
 }
 if($route==='pc-unpair'){$id=(string)($body['id']??'');$devs=pcDevices();if(!isset($devs[$id]))fail('Bilgisayar bulunamadı.',404);$name=$devs[$id]['name'];unset($devs[$id]);pcSaveDevices($devs);
  foreach(glob(pcDir().'/'.$id.'/*')?:[]as$f)@unlink($f);@rmdir(pcDir().'/'.$id);accountStore(function(&$db)use($account,$name){auditAccount($db,'pc-unpair:'.$account['email'],$name);});reply(['ok'=>true]);}
 fail('İşlem bulunamadı.',404);
}

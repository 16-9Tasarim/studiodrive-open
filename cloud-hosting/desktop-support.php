<?php
// Windows clients get revocable, account-bound, limited tokens, never browser cookies.
function desktopClaim():never{
 if($_SERVER['REQUEST_METHOD']!=='POST')fail('POST gerekli.',405);
 accountRate('desktop-claim',15);$d=json_decode(file_get_contents('php://input'),true)??[];$code=trim((string)($d['code']??''));
 if(!preg_match('/^[a-f0-9]{32}$/',$code))fail('Eşleştirme kodu geçersiz.');
 $token=bin2hex(random_bytes(32));$id=bin2hex(random_bytes(16));
 $ok=accountStore(function(&$db)use($code,$token,$id,$d){$key=hash('sha256',$code);$p=$db['desktop_codes'][$key]??null;unset($db['desktop_codes'][$key]);if(!$p||$p['expires']<time())return false;$email=$p['email'];$u=$db['users'][$email]??null;if(!$u||!empty($u['disabled'])||empty($u['verified'])||empty($u['approved']))return false;$db['desktop_devices'][$id]=['id'=>$id,'email'=>$email,'revision'=>$u['revision']??0,'label'=>substr((string)($d['label']??'Windows'),0,80),'hash'=>hash('sha256',$token),'created'=>time(),'expires'=>time()+90*86400];auditAccount($db,'desktop-pair',$email);return true;});
 if(!$ok)fail('Kod kullanılmış veya süresi dolmuş. Panelden yeni kod oluşturun.',403);reply(['token'=>$token,'device'=>$id]);
}
function desktopAuthenticate():?array{
 $header=$_SERVER['HTTP_AUTHORIZATION']??$_SERVER['REDIRECT_HTTP_AUTHORIZATION']??'';if(!preg_match('/^Bearer ([a-f0-9]{64})$/',$header,$m))return null;
 return accountStore(function(&$db)use($m){foreach($db['desktop_devices']??[]as$d){if(!hash_equals($d['hash'],hash('sha256',$m[1]))||$d['expires']<time())continue;$u=$db['users'][$d['email']]??null;if(!$u||!empty($u['disabled'])||empty($u['verified'])||empty($u['approved'])||($u['revision']??0)!==($d['revision']??0))return null;return $d;}return null;});
}
function desktopReceipt(string $id):array{
 global $desktopDevice;$r=saved('desktop-receipt-'.$id);if(!$r||!$desktopDevice||$r['device']!==$desktopDevice['id'])throw new Exception('Bu cihaza ait yükleme kaydı yok.');
 $sources=googleSources();if(($sources[$r['source']]['path']??null)!==$r['sourcePath'])throw new Exception('Depolama değişti; yeniden ekleyin.');return $r;
}
function desktopTargetExists(int $s,string $p):bool{
 if($s===0)return file_exists(pathfor($p));if(bridgeSource($s)){$rows=bridgeCall('list',['path'=>str_contains($p,'/')?dirname($p):'']);foreach($rows as$r)if($r['name']===basename($p))return true;return false;}return googleExists($s,$p);
}
function desktopMkdir(int $s,string $p):void{
 if($s===0){$target=pathfor($p);if(is_file($target))throw new Exception('Dosyayla çakışan klasör.');if(!is_dir($target)&&!mkdir($target,0755,true))throw new Exception('Klasör oluşturulamadı.');}
 elseif(bridgeSource($s)){if(!desktopTargetExists($s,$p))bridgeCall('mkdir',['path'=>$p]);}
 else {googleRun($s,['mkdir',remotePath($p)]);googleListCacheInvalidate($s,$p);}
}
function desktopHash(int $s,string $p):string{
 if($s===0)return hash_file('md5',pathfor($p));
 if(!bridgeSource($s)){$r=json_decode(googleRun($s,['lsjson',remotePath($p),'--stat','--hash']),true);$h=$r['Hashes']['MD5']??$r['Hashes']['md5']??'';if(!$h)throw new Exception('Dosya özeti doğrulanamadı; güvenlik için çıkarılmadı.');return strtolower($h);}
 $stat=bridgeCall('stat',['path'=>$p]);$ctx=hash_init('md5');for($offset=0;$offset<$stat['size'];){$r=bridgeCall('read',['path'=>$p,'offset'=>$offset,'count'=>1048576]);$bytes=base64_decode($r['data'],true);if($bytes===false||$bytes==='')throw new Exception('Dosya doğrulanamadı.');hash_update($ctx,$bytes);$offset+=strlen($bytes);}return hash_final($ctx);
}
function desktopTrash(int $s,string $p):void{
 global $account;if($s===0){trash($p);return;}if(pcSource($s)){pcTrash($p);return;}$id=bin2hex(random_bytes(16));$target='.StudioDrive-Trash/'.$id.'/'.basename($p);
 if(bridgeSource($s))bridgeCall('trash',['path'=>$p,'trash'=>$target]);else{googleRun($s,['moveto',remotePath($p),remotePath($target)]);googleListCacheInvalidate($s,$p);}
 $rows=saved('trash');$rows[]=['id'=>$id,'source'=>$s,'bridge'=>bridgeSource($s),'path'=>$p,'trash'=>$target,'dir'=>false,'time'=>time(),'actor'=>$account['email']];save('trash',$rows);
}
function desktopHandle(string $route,array $body):never{
 global $account,$desktopDevice,$state;
 if($route==='desktop-issue'){
  if($desktopDevice)fail('Tarayıcı oturumu gerekli.',403);accountRate('desktop-issue',20);$code=bin2hex(random_bytes(16));accountStore(function(&$db)use($code,$account){foreach($db['desktop_codes']??[]as$k=>$p)if($p['expires']<time()||$p['email']===$account['email'])unset($db['desktop_codes'][$k]);$count=count(array_filter($db['desktop_devices']??[],fn($d)=>$d['email']===$account['email']&&$d['expires']>time()));if($count>=20)throw new Exception('Önce kullanılmayan cihazların erişimini kaldırın.');$db['desktop_codes'][hash('sha256',$code)]=['email'=>$account['email'],'expires'=>time()+600];});reply(['code'=>$code,'expires'=>600]);
 }
 if($route==='desktop-devices')reply(accountStore(function(&$db)use($account){return array_values(array_map(fn($d)=>array_diff_key($d,['hash'=>true]),array_filter($db['desktop_devices']??[],fn($d)=>$account['owner']||$d['email']===$account['email'])));}));
 if($route==='desktop-revoke'){$id=$desktopDevice['id']??(string)($body['id']??'');accountStore(function(&$db)use($id,$account){$d=$db['desktop_devices'][$id]??null;if($d&&($account['owner']||$d['email']===$account['email']))unset($db['desktop_devices'][$id]);});reply(['ok'=>true]);}
 if(!$desktopDevice)fail('Bu işlem için eşleştirilmiş Windows cihazı gerekli.',403);
 if($route==='desktop-sources'){$all=googleSources();reply(array_values(array_filter(array_map(fn($s,$id)=>($s['provider']??'')==='pcbridge'?null:['id'=>$id,'name'=>$s['name']],$all,array_keys($all)))));}
 if($route==='desktop-begin'){
  accountRate('desktop-begin',100);foreach(glob($state.'/desktop-upload-*')?:[]as$temp)if(is_file($temp)&&filemtime($temp)<time()-86400)@unlink($temp);
  $key=(string)($body['clientKey']??'');if(!preg_match('/^[a-f0-9]{64}$/',$key))throw new Exception('Geçersiz istemci kaydı.');$s=(int)($body['source']??-1);$sources=googleSources();if(!isset($sources[$s]))throw new Exception('Hedef seçin.');$name=(string)($body['name']??'');if(!$name||$name!==basename(str_replace('\\','/',$name))||in_array($name,['.','..']))throw new Exception('Geçersiz ad.');$prefix=clean(trim((string)($body['path']??''),'/').'/'.$name);if(desktopTargetExists($s,$prefix))throw new Exception('Aynı adlı öğe var; üzerine yazılmadı.');$id=bin2hex(random_bytes(16));$r=['id'=>$id,'device'=>$desktopDevice['id'],'clientKey'=>$key,'source'=>$s,'sourcePath'=>$sources[$s]['path'],'prefix'=>$prefix,'directory'=>!empty($body['directory']),'files'=>[],'status'=>'uploading','created'=>time()];if($r['directory'])desktopMkdir($s,$prefix);save('desktop-receipt-'.$id,$r);reply(['id'=>$id]);
 }
 if($route==='desktop-chunk'){
  $rid=(string)($_GET['receipt']??'');if(!preg_match('/^[a-f0-9]{32}$/',$rid))throw new Exception('Geçersiz kayıt.');$r=desktopReceipt($rid);if($r['status']!=='uploading')throw new Exception('Yükleme kapalı.');$p=clean((string)($_GET['path']??''));if($p!==$r['prefix']&&(!$r['directory']||!str_starts_with($p,$r['prefix'].'/')))throw new Exception('Yükleme sınırı dışında.');$key=hash('sha256',$rid."\n".$p);$temp=$state.'/desktop-upload-'.$key;$offset=(int)($_GET['offset']??0);$size=is_file($temp)?filesize($temp):0;if($size!==$offset)throw new Exception('Aktarım konumu uyuşmuyor.');if($offset===0&&str_contains($p,'/'))desktopMkdir($r['source'],dirname($p));if($offset===0&&desktopTargetExists($r['source'],$p))throw new Exception('Aynı adlı dosya var; üzerine yazılmadı.');$data=file_get_contents('php://input',false,null,0,4194305);if(strlen($data)>4194304)throw new Exception('Parça sınırı 4 MB.');if(file_put_contents($temp,$data,FILE_APPEND|LOCK_EX)===false)throw new Exception('Geçici dosya yazılamadı.');
  if(($_GET['final']??'')==='1'){global $lock;flock($lock,LOCK_EX);try{$r=desktopReceipt($rid);$hash=hash_file('md5',$temp);$s=$r['source'];$parent=str_contains($p,'/')?dirname($p):'';if($parent)desktopMkdir($s,$parent);if($s===0){$target=pathfor($p);$out=fopen($target,'xb');if(!$out)throw new Exception('Dosya var veya oluşturulamadı.');$in=fopen($temp,'rb');$copied=stream_copy_to_stream($in,$out);fclose($in);fclose($out);if($copied!==filesize($temp)){unlink($target);throw new Exception('Dosya tam yazılamadı.');}}
   elseif(bridgeSource($s)){$in=fopen($temp,'rb');$at=0;do{$bytes=fread($in,1048576);$final=feof($in);bridgeCall('upload',['path'=>$p,'id'=>substr($key,0,32),'offset'=>$at,'final'=>$final,'data'=>base64_encode($bytes)]);$at+=strlen($bytes);}while(!$final);fclose($in);}else googlePut($temp,$s,$p);
   $r['files'][]=['path'=>$p,'md5'=>$hash];save('desktop-receipt-'.$rid,$r);unlink($temp);}finally{flock($lock,LOCK_UN);}
  }reply(['ok'=>true]);
 }
 if($route==='desktop-finish'){$id=(string)($body['receipt']??'');if(!preg_match('/^[a-f0-9]{32}$/',$id))throw new Exception('Geçersiz kayıt.');$r=desktopReceipt($id);$dirs=$body['directories']??[];if(!is_array($dirs)||count($dirs)>10000)throw new Exception('Klasör sayısı sınırı.');if($r['directory'])foreach($dirs as$d){if(!is_string($d)||$d===''||$d!==clean($d))throw new Exception('Geçersiz klasör.');desktopMkdir($r['source'],$r['prefix'].'/'.$d);}$r['status']='done';save('desktop-receipt-'.$id,$r);reply(['ok'=>true]);}
 if($route==='desktop-remove'){
  set_time_limit(0);$key=(string)($body['clientKey']??'');if(!preg_match('/^[a-f0-9]{64}$/',$key))throw new Exception('Geçersiz istemci.');$found=false;$errors=[];
  foreach(glob($state.'/desktop-receipt-*.json')?:[]as$file){$r=json_decode(file_get_contents($file),true);if(($r['device']??'')!==$desktopDevice['id']||($r['clientKey']??'')!==$key||($r['status']??'')==='removed')continue;$found=true;$r=desktopReceipt($r['id']);foreach($r['files']as&$entry){if(!empty($entry['removed']))continue;try{if(!hash_equals($entry['md5'],desktopHash($r['source'],$entry['path'])))throw new Exception('Kopya değişmiş; korunuyor: '.$entry['path']);desktopTrash($r['source'],$entry['path']);$entry['removed']=true;}catch(Throwable $e){$errors[]=$e->getMessage();}}unset($entry);$r['status']=count(array_filter($r['files'],fn($f)=>empty($f['removed'])))?'partial':'removed';save('desktop-receipt-'.$r['id'],$r);}
  if(!$found)throw new Exception('Bu cihazla gönderilmiş kopya bulunamadı.');if($errors)throw new Exception(implode('; ',array_slice($errors,0,4)));reply(['ok'=>true]);
 }
 fail('Windows işlemi desteklenmiyor.',404);
}

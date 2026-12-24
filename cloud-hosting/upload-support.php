<?php
function uploadSnapshot(int $source,string $path):array{
 if($source===0){$p=pathfor($path);return file_exists($p)?['exists'=>true,'dir'=>is_dir($p),'size'=>filesize($p),'time'=>filemtime($p),'hash'=>is_file($p)?hash_file('sha256',$p):'']:['exists'=>false];}
 if(pcSource($source))return pcSnapshot($path);
 if(bridgeSource($source)){$parent=str_contains($path,'/')?dirname($path):'';try{$rows=bridgeCall('list',['path'=>$parent]);}catch(Throwable $e){if($parent!==''&&!uploadSnapshot($source,$parent)['exists'])return ['exists'=>false];throw $e;}$matches=array_values(array_filter($rows,fn($r)=>$r['name']===basename($path)));return $matches?['exists'=>true,'dir'=>$matches[0]['dir'],'entry'=>$matches[0]]:['exists'=>false];}
 $parent=str_contains($path,'/')?dirname($path):'';try{$rows=json_decode(googleRun($source,['lsjson',remotePath($parent),'--max-depth','1']),true);}catch(Throwable $e){if($e->getMessage()==='Drive öğesi bulunamadı.')return ['exists'=>false];throw $e;}$matches=array_values(array_filter($rows??[],fn($r)=>$r['Name']===basename($path)));if(count($matches)>1)throw new Exception('Aynı adlı birden fazla Drive öğesi var; Google Drive üzerinden düzenleyin.');return $matches?['exists'=>true,'dir'=>$matches[0]['IsDir'],'entry'=>$matches[0]]:['exists'=>false];
}
function uploadStamp(int $source,string $path,array $snapshot,int $expires):string{global $cfg;$sources=googleSources();return hash_hmac('sha256',json_encode([$sources[$source]['path']??null,$source,$path,$snapshot,$expires]),hex2bin($cfg['oauthKey']));}
function uploadCheck(int $source,string $path):never{$snapshot=uploadSnapshot($source,$path);$expires=time()+3600;reply(['exists'=>$snapshot['exists'],'dir'=>$snapshot['dir']??false,'expires'=>$expires,'ticket'=>uploadStamp($source,$path,$snapshot,$expires)]);}
function uploadReplacement(int $source,string $path):void{
 if(($_GET['replace']??'')!=='1')return;$expires=(int)($_GET['expires']??0);$snapshot=uploadSnapshot($source,$path);
 if($expires<time()||$expires>time()+3600||!hash_equals(uploadStamp($source,$path,$snapshot,$expires),(string)($_GET['ticket']??'')))throw new Exception('Hedef dosya değişmiş veya onayın süresi dolmuş. Yeniden yükleyip seçiminizi yapın.');
 if(empty($snapshot['exists'])||!empty($snapshot['dir']))throw new Exception('Değiştirilecek dosya bulunamadı veya hedef bir klasör.');
 desktopTrash($source,$path);
}

<?php
declare(strict_types=1);
// 2.17.5: Masaüstü uygulaması kurulum dosyalarını yalnız giriş yapmış + onaylı kullanıcıya verir.
// Dosyalar web'den doğrudan açılamayan .studio-state/desktop-app/ içinde durur (.htaccess bu klasörü reddeder).
// Bilgi: .studio-state/desktop-app/manifest.json
//   {"win":{"file":"StudioDrive-Kurulum-1.2.0.exe","version":"1.2.0","sha256":"<64 hex>"},
//    "mac_arm64":{"file":"StudioDrive-1.2.0-mac-arm64.dmg",…},"mac_x64":{"file":"StudioDrive-1.2.0-mac-x64.dmg",…},
//    "mac":{…universal, isteğe bağlı}}
// Dosyası olmayan ya da manifest'te bulunmayan işletim sistemi listelenmez (düğme gizlenir).

function appDownloadDir():string{return __DIR__.'/.studio-state/desktop-app';}

/** @return array<string,array{file:string,version:string,sha256:string,size:int,path:string}> */
function appDownloadEntries():array{
 $dir=appDownloadDir();$p=$dir.'/manifest.json';if(!is_file($p))return [];
 $m=json_decode((string)file_get_contents($p),true);if(!is_array($m))return [];
 $out=[];
 foreach(['win'=>'exe','mac_arm64'=>'dmg','mac_x64'=>'dmg','mac'=>'dmg'] as $os=>$ext){ // 2.17.6: Mac iki ayrı dosya (Apple Silicon / Intel); 'mac' = universal
  $e=$m[$os]??null;if(!is_array($e))continue;$file=(string)($e['file']??'');
  if(!preg_match('/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.'.$ext.'$/',$file))continue;
  $path=$dir.'/'.$file;if(!is_file($path))continue;
  $sha=strtolower((string)($e['sha256']??''));
  $out[$os]=['file'=>$file,'version'=>substr(preg_replace('/[^0-9A-Za-z.+-]/','',(string)($e['version']??'')),0,32),'sha256'=>preg_match('/^[a-f0-9]{64}$/',$sha)?$sha:'','size'=>(int)filesize($path),'path'=>$path];
 }
 return $out;
}

function appDownloadRoute(string $route):never{
 $entries=appDownloadEntries();
 if($route==='app-download-info'){
  $list=[];foreach($entries as $os=>$e)$list[$os]=['file'=>$e['file'],'version'=>$e['version'],'sha256'=>$e['sha256'],'size'=>$e['size']];
  reply($list);
 }
 $os=(string)($_GET['os']??'');$e=$entries[$os]??null;
 if(!$e)fail('Bu işletim sistemi için kurulum dosyası henüz yok.',404);
 accountRate('app-download',60);
 $size=$e['size'];$start=0;$end=$size-1;$status=200;
 if(isset($_SERVER['HTTP_RANGE'])){
  if(!preg_match('/^bytes=(\d*)-(\d*)$/',trim((string)$_SERVER['HTTP_RANGE']),$r)||($r[1]===''&&$r[2]==='')){header('Content-Range: bytes */'.$size);fail('Geçersiz aralık.',416);}
  if($r[1]===''){$start=max(0,$size-(int)$r[2]);}else{$start=(int)$r[1];if($r[2]!=='')$end=min($end,(int)$r[2]);}
  if($start>$end||$start>=$size){header('Content-Range: bytes */'.$size);fail('Geçersiz aralık.',416);}
  $status=206;
 }
 @set_time_limit(0);while(ob_get_level())ob_end_clean();
 http_response_code($status);
 header('Content-Type: '.($os==='win'?'application/vnd.microsoft.portable-executable':'application/x-apple-diskimage'));
 header('Content-Disposition: attachment; filename="'.$e['file'].'"');
 header('Accept-Ranges: bytes');header('Content-Length: '.($end-$start+1));
 if($status===206)header('Content-Range: bytes '.$start.'-'.$end.'/'.$size);
 if($e['sha256']!=='')header('X-Content-SHA256: '.$e['sha256']);
 header('Cache-Control: private, no-store');
 if($_SERVER['REQUEST_METHOD']==='HEAD')exit;
 $f=fopen($e['path'],'rb');fseek($f,$start);$left=$end-$start+1;
 while($left>0&&!feof($f)&&!connection_aborted()){$chunk=fread($f,(int)min(1048576,$left));if($chunk===false||$chunk==='')break;echo $chunk;$left-=strlen($chunk);flush();}
 fclose($f);exit;
}

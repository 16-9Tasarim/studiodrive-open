<?php
// Uses the already-authorized Drive account. Never exposes OAuth credentials.
function sharingRequest(string $method,string $url,string $token,?array $body=null):array{
 $ch=curl_init('https://www.googleapis.com/drive/v3/'.$url);$headers=['Authorization: Bearer '.$token];
 $opts=[CURLOPT_RETURNTRANSFER=>true,CURLOPT_CUSTOMREQUEST=>$method,CURLOPT_CONNECTTIMEOUT=>10,CURLOPT_TIMEOUT=>30,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2];
 if($body!==null){$headers[]='Content-Type: application/json';$opts[CURLOPT_POSTFIELDS]=json_encode($body,JSON_THROW_ON_ERROR);}$opts[CURLOPT_HTTPHEADER]=$headers;curl_setopt_array($ch,$opts);$raw=curl_exec($ch);$code=curl_getinfo($ch,CURLINFO_RESPONSE_CODE);curl_close($ch);
 if($code===204)return [];if($code<200||$code>=300)throw new Exception($code===403?'Google Drive bu paylaşım değişikliğine izin vermiyor. Sahiplik, üst klasör ve kuruluş izinlerini kontrol edin.':'Google Drive paylaşım bilgisi alınamadı veya değişiklik tamamlanamadı. Yenileyip tekrar deneyin.');
 $data=json_decode((string)$raw,true);if(!is_array($data))throw new Exception('Google paylaşım yanıtı okunamadı.');return $data;
}
function sharingPermissions(string $id,string $token):array{
 $all=[];$page='';do{$q=['supportsAllDrives'=>'true','pageSize'=>'100','fields'=>'nextPageToken,permissions(id,type,role,emailAddress,displayName,domain,allowFileDiscovery,permissionDetails(inherited,inheritedFrom))'];if($page)$q['pageToken']=$page;
  $d=sharingRequest('GET','files/'.rawurlencode($id).'/permissions?'.http_build_query($q),$token);array_push($all,...($d['permissions']??[]));$page=$d['nextPageToken']??'';if(count($all)>1000)throw new Exception('Çok fazla izin var; bu öğeyi Google Drive üzerinden yönetin.');
 }while($page!=='');return $all;
}
function sharingState(int $source,string $path):array{
 if($path==='')throw new Exception('Paylaşmak için bir dosya veya klasör seçin.');$stat=json_decode(googleRun($source,['lsjson',remotePath($path),'--stat']),true);$id=(string)($stat['ID']??'');if($id===''){$parent=str_contains($path,'/')?dirname($path):'';$listing=json_decode(googleRun($source,['lsjson',remotePath($parent),'--max-depth','1','--metadata']),true);$matches=array_values(array_filter($listing??[],fn($r)=>$r['Name']===basename($path)));if(count($matches)!==1)throw new Exception('Drive öğesi aynı adlı kayıtlar nedeniyle belirlenemedi. Google Drive üzerinden açın.');$id=(string)($matches[0]['ID']??'');}if(!preg_match('/^[A-Za-z0-9_-]+$/',$id))throw new Exception('Drive öğesi belirlenemedi.');$token=googlePreviewToken($source);
 $meta=sharingRequest('GET','files/'.rawurlencode($id).'?'.http_build_query(['supportsAllDrives'=>'true','fields'=>'id,name,mimeType,webViewLink,ownedByMe,parents,capabilities(canShare)']),$token);$permissions=sharingPermissions($id,$token);
 $normalized=$permissions;usort($normalized,fn($a,$b)=>strcmp($a['id'],$b['id']));$revision=hash('sha256',json_encode($normalized));
 $others=array_values(array_filter($permissions,fn($p)=>$p['role']!=='owner'));$anyone=array_values(array_filter($others,fn($p)=>$p['type']==='anyone'));
 return ['id'=>$id,'name'=>$meta['name'],'url'=>$meta['webViewLink']??('https://drive.google.com/'.($meta['mimeType']==='application/vnd.google-apps.folder'?'drive/folders/':'file/d/').$id.($meta['mimeType']==='application/vnd.google-apps.folder'?'':'/view')),'canShare'=>!empty($meta['capabilities']['canShare']),'owned'=>!empty($meta['ownedByMe']),'parents'=>$meta['parents']??[],'mode'=>$anyone?'anyone':($others?'restricted':'owner'),'role'=>$anyone[0]['role']??'reader','permissions'=>$permissions,'revision'=>$revision];
}
function driveSharingRoute(string $route,int $source,string $path,array $body):never{
 $state=sharingState($source,$path);if($route==='drive-sharing'){unset($state['parents']);reply($state);}
 if(!$state['canShare'])throw new Exception('Bu öğenin paylaşımını değiştirme yetkiniz yok.');
 if(!hash_equals($state['revision'],(string)($body['revision']??'')))throw new Exception('Paylaşım izinleri başka bir yerde değişmiş. Pencereyi kapatıp yeniden açın.');
 $mode=$body['mode']??'';$role=$body['role']??'reader';if(!in_array($mode,['owner','restricted','anyone'],true)||!in_array($role,['reader','writer'],true))throw new Exception('Geçersiz paylaşım seçeneği.');
 $token=googlePreviewToken($source);$permissions=$state['permissions'];$nonOwners=array_values(array_filter($permissions,fn($p)=>$p['role']!=='owner'));
 if($mode==='owner'){
  if(!$state['owned'])throw new Exception('Sadece hesap sahibi erişimi için öğenin sahibi bağlı Drive hesabı olmalı.');
  foreach($nonOwners as$p)foreach($p['permissionDetails']??[]as$detail)if(!empty($detail['inherited']))throw new Exception('Üst klasörden veya ortak Drive’dan gelen erişim var. Bu izni Google Drive’da üst klasörden düzenleyin.');
  foreach($state['parents']as$parent){$parentPermissions=sharingPermissions($parent,$token);$ids=array_column($parentPermissions,'id');foreach($nonOwners as$p)if(in_array($p['id'],$ids,true))throw new Exception('Üst klasörden de erişimi olan kişiler var. Sadece hesap sahibi yapmak için önce üst klasör paylaşımını Google Drive’da düzenleyin.');}
 }
 $changes=[];
 try{
  foreach($nonOwners as$p){if($mode==='owner'||($mode==='restricted'&&$p['type']==='anyone')){$url='files/'.rawurlencode($state['id']).'/permissions/'.rawurlencode($p['id']).'?supportsAllDrives=true';sharingRequest('DELETE',$url,$token);$changes[]='removed';}}
  if($mode==='anyone'){$anyone=array_values(array_filter($permissions,fn($p)=>$p['type']==='anyone'));if($anyone){sharingRequest('PATCH','files/'.rawurlencode($state['id']).'/permissions/'.rawurlencode($anyone[0]['id']).'?supportsAllDrives=true',$token,['role'=>$role,'allowFileDiscovery'=>false]);}else sharingRequest('POST','files/'.rawurlencode($state['id']).'/permissions?supportsAllDrives=true',$token,['type'=>'anyone','role'=>$role,'allowFileDiscovery'=>false]);}
 }catch(Throwable $e){throw new Exception(($changes?'İzinlerin bir bölümü değişti. Güncel durumu yeniden açıp kontrol edin. ':'').$e->getMessage());}
 $fresh=sharingState($source,$path);unset($fresh['parents']);reply($fresh);
}

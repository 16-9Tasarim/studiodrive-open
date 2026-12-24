<?php
function deletionHeld():bool {return accountStore(function(&$db){return !empty($db['deletion_hold']);});}
function restoreTrashRecord(array $r):void {
 if(!empty($r['pc'])){pcRestore($r);}
 elseif(!empty($r['bridge'])){bridgeCall('restore',['path'=>$r['path'],'trash'=>$r['trash'],'target'=>$r['path']]);}
 elseif(($r['source']??0)>0){$s=(int)$r['source'];if(googleExists($s,$r['path']))throw new Exception('Aynı adlı Drive öğesi var; üzerine yazılmadı.');googleRun($s,[$r['dir']?'copy':'copyto',remotePath($r['trash']),remotePath($r['path']),'--immutable']);googleListCacheInvalidate($s,$r['path'],(bool)$r['dir']);}
 else{copytree(pathfor($r['trash']),pathfor($r['path']));}
}
function recoveryRoute(string $route,array $body):never {
 global $account;
 if($route==='recovery-settings')reply(['hold'=>deletionHeld(),'owner'=>$account['owner'],'email'=>$account['email']]);
 if($route==='recovery-hold'){if(!$account['owner'])fail('Bu yetki yalnızca yöneticilere ait.',403);accountStore(function(&$db)use($body){$db['deletion_hold']=(bool)($body['hold']??false);});reply(['ok'=>true]);}
 if($route==='trash-days'){$days=[];foreach(saved('trash')as$r)if(empty($r['restored'])){$day=date('Y-m-d',$r['time']);$days[$day]=($days[$day]??0)+1;}krsort($days);reply(['days'=>$days]);}
 if($route==='trash-restore-day'){
  $day=$body['day']??'';if(!preg_match('/^\d{4}-\d{2}-\d{2}$/',$day))fail('Gün seçin.');$rows=saved('trash');$cursor=max(0,(int)($body['cursor']??0));$restored=0;$errors=[];$processed=0;$deadline=microtime(true)+12;
  for($i=$cursor;$i<count($rows);$i++){
   $r=&$rows[$i];if(empty($r['restored'])&&date('Y-m-d',$r['time'])===$day){try{restoreTrashRecord($r);$r['restored']=true;$restored++;}catch(Throwable $e){$errors[]=['path'=>$r['path'],'error'=>$e->getMessage()];}$processed++;save('trash',$rows);}
   if($processed>=10||microtime(true)>$deadline){$i++;break;}
  }
  reply(['cursor'=>$i,'done'=>$i>=count($rows),'restored'=>$restored,'errors'=>$errors]);
 }
 fail('İşlem bulunamadı.',404);
}

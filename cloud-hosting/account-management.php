<?php
// Administrator-only enrollment, revocable sessions and bounded security audit.
function officeAllowed(string $email):bool{return in_array($email,array_merge(OFFICE_EMAILS,ADMIN_EMAILS),true);}
function auditAccount(array &$db,string $event,string $email):void{$db['audit'][]=['event'=>$event,'email'=>$email,'time'=>time(),'ip'=>securityIp()];$db['audit']=array_slice($db['audit'],-500);}
function rememberSession(string $email,string $event='login'):void{
 $id=hash('sha256',session_id());$_SESSION['session_revision']=accountStore(function(&$db)use($id,$email,$event){$u=&$db['users'][$email];$u['last_login']=time();$u['last_login_ip']=securityIp();$u['last_seen']=time();$u['last_state']='online';$db['sessions'][$id]=['email'=>$email,'start'=>time(),'seen'=>time(),'active'=>true,'trusted'=>$_SESSION['trusted_selector']??null];auditAccount($db,$event,$email);return $u['revision']??0;});
}
function validateSession(string $email):?array{
 $id=hash('sha256',session_id());$revision=$_SESSION['session_revision']??0;
 return accountStore(function(&$db)use($email,$id,$revision){$u=$db['users'][$email]??null;if(isset($db['blocked'][hash('sha256',$email)])||!$u||!empty($u['disabled'])||empty($u['verified'])||empty($u['approved'])||($u['revision']??0)!==$revision)return null;
 $now=time();$row=$db['sessions'][$id]??null;if(!$row||empty($row['active'])||$row['email']!==$email)return null;$row['seen']=$now;$db['sessions'][$id]=$row;$db['users'][$email]['last_seen']=$now;$db['users'][$email]['last_state']='online';foreach($db['sessions']as$k=>$s)if(($s['seen']??0)<$now-86400)unset($db['sessions'][$k]);return $u;});
}
function managementRoute(string $route,array $d):bool{
 if($route==='account-me'){$u=currentAccount();if(!$u)accountJson(['error'=>'Oturum sona erdi.'],401);accountJson($u);}
 if($route==='account-email-link'){
  accountRate('email-link',5);$email=strtolower(trim((string)($d['email']??'')));
  $token=accountStore(function(&$db)use($email){$u=$db['users'][$email]??null;if(isset($db['blocked'][hash('sha256',$email)])||($u&&!empty($u['disabled']))||(!officeAllowed($email)&&(!$u||empty($u['approved']))))return null;if(!filter_var($email,FILTER_VALIDATE_EMAIL))return null;if(($db['email_sent'][$email]??0)>time()-120)return null;$db['email_sent'][$email]=time();return accountTicket($db,'login',$email);});
  if($token&&!accountMail($email,'StudioDrive · Giriş bağlantınız',"StudioDrive hesabınıza giriş için:\n".STUDIO_URL."/?signin=$token\n\nBu isteği siz yaptıysanız bağlantıyı açıp Giriş yap düğmesine basın. Bağlantıyı paylaşmayın."))accountJson(['error'=>'E-posta gönderimi tamamlanamadı.'],503);
  accountJson(['message'=>'Adresiniz yetkiliyse giriş bağlantısı gönderildi. Gelen kutusu ve gereksiz klasörünü kontrol edin.']);
 }
 if($route==='account-token-login'){
  accountRate('token-login',20);$token=(string)($d['token']??'');$pass=(string)($d['password']??'');
  $email=accountStore(function(&$db)use($token,$pass){$h=hash('sha256',$token);$t=$db['tickets'][$h]??null;if(!$t||!in_array($t['kind'],['login','invite'],true)||$t['expires']<time())return null;$email=$t['email'];$u=$db['users'][$email]??['email'=>$email,'approved'=>officeAllowed($email),'created'=>time()];if(isset($db['blocked'][hash('sha256',$email)])||!empty($u['disabled'])||empty($u['approved']))return null;if($t['kind']==='invite'){if(strlen($pass)<10||strlen($pass)>200)accountJson(['error'=>'En az 10 karakterli parola belirleyin.'],400);$u['salt']=bin2hex(random_bytes(16));$u['password']=hash_pbkdf2('sha256',$pass,$u['salt'],210000,64);}$u['verified']=true;$db['users'][$email]=$u;unset($db['tickets'][$h]);return $email;});
  if(!$email)accountJson(['error'=>'Bağlantı geçersiz, kullanılmış veya süresi dolmuş.'],400);accountLogin($email);accountJson(['ok'=>true]);
 }
 if(!in_array($route,['account-users','account-invite','account-disable','account-enable','account-block-delete'],true))return false;
 $admin=currentAccount();if(!$admin||!$admin['owner'])accountJson(['error'=>'Bu alan yalnızca iki yönetici hesabına açıktır.'],403);
 if($route==='account-users'){
  $out=accountStore(function(&$db){$rows=[];$emails=array_unique(array_merge(array_keys($db['users']),OFFICE_EMAILS,ADMIN_EMAILS));foreach($emails as$email){if(isset($db['blocked'][hash('sha256',$email)]))continue;$u=$db['users'][$email]??['email'=>$email,'approved'=>in_array($email,OFFICE_EMAILS,true),'verified'=>false];$online=false;$sessions=0;foreach($db['sessions']??[]as$s)if($s['email']===$email&&!empty($s['active'])&&($s['seen']??0)>time()-120){$online=true;$sessions++;}$rows[]=['email'=>$email,'admin'=>in_array($email,ADMIN_EMAILS,true),'office'=>in_array($email,OFFICE_EMAILS,true),'approved'=>!empty($u['approved'])&&empty($u['disabled']),'verified'=>!empty($u['verified']),'disabled'=>!empty($u['disabled']),'online'=>$online,'sessions'=>$sessions,'last_login'=>$u['last_login']??null,'last_login_ip'=>$u['last_login_ip']??null,'last_seen'=>$u['last_seen']??null,'last_state'=>$u['last_state']??null];}return ['users'=>$rows,'audit'=>array_reverse(array_slice($db['audit']??[],-50))];});accountJson($out);
 }
 $email=strtolower(trim((string)($d['email']??'')));if(!filter_var($email,FILTER_VALIDATE_EMAIL)||strlen($email)>254)accountJson(['error'=>'Geçerli e-posta girin.'],400);
 if($route==='account-invite'){
  accountRate('invite',20);$token=accountStore(function(&$db)use($email,$admin,$d){$block=hash('sha256',$email);if(isset($db['blocked'][$block])){if(empty($d['unblock']))accountJson(['error'=>'Bu adres engelli. Yalnızca engeli kaldırarak davet et seçeneğiyle yeniden açılabilir.'],409);unset($db['blocked'][$block]);auditAccount($db,'unblock:'.$admin['email'],$email);}$u=$db['users'][$email]??['email'=>$email,'created'=>time(),'verified'=>false];if(!empty($u['verified'])&&empty($u['disabled']))return null;$u['approved']=true;$u['disabled']=false;$db['users'][$email]=$u;auditAccount($db,'invite:'.$admin['email'],$email);return accountTicket($db,'invite',$email);});
  if(!$token)accountJson(['message'=>'Hesap zaten etkin.']);
  if(!accountMail($email,'StudioDrive daveti',"StudioDrive erişiminiz yönetici tarafından açıldı. Parolanızı belirleyin:\n".STUDIO_URL."/?invite=$token\n\nDavet 24 saat geçerlidir."))accountJson(['error'=>'Davet gönderilemedi.'],503);accountJson(['message'=>'Davet gönderildi.']);
 }
 if(in_array($email,ADMIN_EMAILS,true))accountJson(['error'=>'Yönetici hesapları bu alandan kaldırılamaz.'],400);
 if($route==='account-block-delete'){
  accountStore(function(&$db)use($email,$admin){$db['blocked'][hash('sha256',$email)]=['time'=>time()];unset($db['users'][$email],$db['email_sent'][$email]);foreach($db['sessions']??[]as$k=>$s)if($s['email']===$email)$db['sessions'][$k]['active']=false;foreach($db['tickets']??[]as$k=>$t)if($t['email']===$email)unset($db['tickets'][$k]);foreach(['desktop_devices','desktop_codes','remembered']as$collection)foreach($db[$collection]??[]as$k=>$device)if($device['email']===$email)unset($db[$collection][$k]);auditAccount($db,'block-delete:'.$admin['email'],$email);});accountJson(['ok'=>true]);
 }
 $ok=accountStore(function(&$db)use($email,$route,$admin){if(isset($db['blocked'][hash('sha256',$email)]))return false;if(!isset($db['users'][$email])){if($route!=='account-disable'||!officeAllowed($email))return false;$db['users'][$email]=['email'=>$email,'created'=>time(),'verified'=>false];}$u=&$db['users'][$email];$u['disabled']=$route==='account-disable';$u['approved']=$route==='account-enable';$u['revision']=($u['revision']??0)+1;foreach($db['sessions']??[]as$k=>$s)if($s['email']===$email)$db['sessions'][$k]['active']=false;foreach($db['tickets']as$k=>$t)if($t['email']===$email)unset($db['tickets'][$k]);auditAccount($db,($u['disabled']?'approval-remove:':'enable:').$admin['email'],$email);return true;});accountJson($ok?['ok'=>true]:['error'=>'Hesap bulunamadı.'],$ok?200:404);
}

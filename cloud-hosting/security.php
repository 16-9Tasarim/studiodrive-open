<?php
// Do not trust client-supplied forwarding headers on shared hosting.
function securityIp():string{$ip=(string)($_SERVER['REMOTE_ADDR']??'');return filter_var($ip,FILTER_VALIDATE_IP)?inet_ntop(inet_pton($ip)):'';}
function securityIpKey(string $ip):string{return hash('sha256',$ip);}
function securitySameOrigin(bool $allowBearer=false):bool{
 if($allowBearer)return true;
 $sec=$_SERVER['HTTP_SEC_FETCH_SITE']??'';
 if($sec!==''&&$sec!=='same-origin'&&$sec!=='none')return false;
 if(isset($_SERVER['HTTP_ORIGIN']))return $_SERVER['HTTP_ORIGIN']===STUDIO_URL;
 if($sec==='same-origin')return true;
 return str_starts_with((string)($_SERVER['HTTP_REFERER']??''),STUDIO_URL.'/');
}
function securityLoginCheck(string $email=''):void{
 $ip=securityIp();$wait=accountStore(function(&$db)use($ip,$email){$now=time();$key=securityIpKey($ip);$ban=$db['ip_blocks'][$key]??null;if($ban&&$ban['until']<=$now)unset($db['ip_blocks'][$key]);$until=$ban['until']??0;if($email!=='')$until=max($until,$db['login_failures']['account:'.hash('sha256',$email)]['until']??0);return max(0,$until-$now);});
 if($wait>0){header('Retry-After: '.$wait);accountJson(['error'=>'Güvenlik nedeniyle giriş denemeleri geçici olarak sınırlandı. '.max(1,(int)ceil($wait/60)).' dakika sonra tekrar deneyin.'],429);}
}
function securityFailure(string $email,bool $account=true):void{
 $ip=securityIp();accountStore(function(&$db)use($ip,$email,$account){$now=time();foreach($db['login_failures']??[]as$k=>$v)if(($v['start']??0)<$now-3600&&($v['until']??0)<$now)unset($db['login_failures'][$k]);
  foreach($account?['ip:'.securityIpKey($ip),'account:'.hash('sha256',$email)]:['ip:'.securityIpKey($ip)]as$key){$acct=str_starts_with($key,'account:');$r=$db['login_failures'][$key]??['start'=>$now,'count'=>0,'until'=>0];if($r['start']<$now-($acct?3600:900))$r=['start'=>$now,'count'=>0,'until'=>0];$r['count']++;// Artan bekleme: 5 hatada 5 dk, 10 hatada 30 dk, 20 hatada 2 saat (dağıtık parola denemelerine karşı).
  if($acct&&$r['count']>=5)$r['until']=$now+($r['count']>=20?7200:($r['count']>=10?1800:300));if(str_starts_with($key,'ip:')&&$r['count']>=20&&$ip!==''){$db['ip_blocks'][securityIpKey($ip)]=['ip'=>$ip,'until'=>$now+900,'created'=>$now,'automatic'=>true];auditAccount($db,'ip-auto-throttle',$email);}$db['login_failures'][$key]=$r;}
 });
}
function securitySuccess(string $email):void{accountStore(function(&$db)use($email){unset($db['login_failures']['account:'.hash('sha256',$email)]);});}
function securityRoute(string $route,array $d):bool{
 if(!in_array($route,['account-security','account-ip-block','account-ip-unblock'],true))return false;
 $admin=currentAccount();if(!$admin||!$admin['owner'])accountJson(['error'=>'Yalnızca yöneticiler IP kısıtlamalarını yönetebilir.'],403);
 if($route==='account-security')accountJson(accountStore(function(&$db){$now=time();foreach($db['ip_blocks']??[]as$k=>$b)if($b['until']<=$now)unset($db['ip_blocks'][$k]);return ['ip'=>securityIp(),'blocks'=>array_values($db['ip_blocks']??[])];}));
 $input=trim((string)($d['ip']??''));if(!filter_var($input,FILTER_VALIDATE_IP))accountJson(['error'=>'Geçerli IPv4 veya IPv6 adresi girin.'],400);$ip=inet_ntop(inet_pton($input));$key=securityIpKey($ip);
 if($route==='account-ip-block'){
  if($ip===securityIp())accountJson(['error'=>'Kendi mevcut bağlantınızın IP adresini engelleyemezsiniz.'],400);
  if(!filter_var($ip,FILTER_VALIDATE_IP,FILTER_FLAG_NO_PRIV_RANGE|FILTER_FLAG_NO_RES_RANGE))accountJson(['error'=>'Yerel, özel veya ayrılmış ağ adresi engellenmez.'],400);
  $hours=(int)($d['hours']??24);if(!in_array($hours,[1,24,168],true))accountJson(['error'=>'1 saat, 24 saat veya 7 gün seçin.'],400);
  accountStore(function(&$db)use($ip,$key,$hours,$admin){$db['ip_blocks'][$key]=['ip'=>$ip,'created'=>time(),'until'=>time()+$hours*3600,'automatic'=>false];auditAccount($db,'ip-block:'.$admin['email'],$ip);});
 }else accountStore(function(&$db)use($key,$ip,$admin){unset($db['ip_blocks'][$key],$db['login_failures']['ip:'.$key]);auditAccount($db,'ip-unblock:'.$admin['email'],$ip);});
 accountJson(['ok'=>true]);
}

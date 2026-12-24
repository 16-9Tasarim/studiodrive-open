<?php
// A separate, revocable 90-day browser credential restores short PHP sessions.
// Only a random selector + secret reach the HttpOnly cookie; only its hash is stored.
const TRUST_COOKIE='__Host-StudioDriveRemember';
const TRUST_SECONDS=90*86400;
function trustedCookie(string $value,int $expires):void{
 setcookie(TRUST_COOKIE,$value,['expires'=>$expires,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
}
function trustedParts():?array{
 $value=(string)($_COOKIE[TRUST_COOKIE]??'');if(!preg_match('/^([a-f0-9]{32})\.([a-f0-9]{64})$/',$value,$m))return null;return [$m[1],$m[2]];
}
function trustedForget():void{
 $parts=trustedParts();$selector=(string)($_SESSION['trusted_selector']??($parts[0]??''));$email=(string)($_SESSION['account_email']??'');
 if($selector!=='')accountStore(function(&$db)use($selector,$parts,$email){$r=$db['remembered'][$selector]??null;$sessionOwns=($_SESSION['trusted_selector']??'')===$selector&&$email!==''&&($r['email']??'')===$email;$cookieOwns=$parts&&$parts[0]===$selector&&$r&&hash_equals($r['hash'],hash('sha256',$parts[1]));if(!$sessionOwns&&!$cookieOwns)return;unset($db['remembered'][$selector]);foreach($db['sessions']??[]as$id=>$session)if(($session['trusted']??'')===$selector)$db['sessions'][$id]['active']=false;});
 unset($_SESSION['trusted_selector'],$_SESSION['trusted_until']);$_SESSION['trusted_enabled']=false;trustedCookie('',time()-3600);unset($_COOKIE[TRUST_COOKIE]);
}
function trustedIssue(string $email):void{
 // Replaces only this browser's remembered credential, preserving other devices.
 $old=trustedParts();$selector=bin2hex(random_bytes(16));$secret=bin2hex(random_bytes(32));$expires=time()+TRUST_SECONDS;
 accountStore(function(&$db)use($email,$selector,$secret,$expires,$old){$u=$db['users'][$email]??null;if(!$u||!empty($u['disabled'])||empty($u['verified'])||empty($u['approved'])||isset($db['blocked'][hash('sha256',$email)]))throw new Exception('Hesap artık yetkili değil.');foreach($db['remembered']??[]as$id=>$r)if(($r['expires']??0)<time())unset($db['remembered'][$id]);
  if($old){$r=$db['remembered'][$old[0]]??null;if($r&&hash_equals($r['hash'],hash('sha256',$old[1])))unset($db['remembered'][$old[0]]);}
  $rows=array_filter($db['remembered']??[],fn($r)=>$r['email']===$email);uasort($rows,fn($a,$b)=>$a['created']<=>$b['created']);while(count($rows)>=20){$first=array_key_first($rows);unset($rows[$first],$db['remembered'][$first]);}
  $db['remembered'][$selector]=['email'=>$email,'hash'=>hash('sha256',$secret),'revision'=>$u['revision']??0,'created'=>time(),'expires'=>$expires];
 });
 $_SESSION['trusted_selector']=$selector;$_SESSION['trusted_until']=$expires;$_SESSION['trusted_enabled']=true;$value=$selector.'.'.$secret;trustedCookie($value,$expires);$_COOKIE[TRUST_COOKIE]=$value;
}
function trustedEnsure(string $email):void{
 // Existing authorized sessions are upgraded once, as requested; explicit opt-out wins.
 if(!array_key_exists('trusted_enabled',$_SESSION))trustedIssue($email);
 if(($_SESSION['trusted_until']??PHP_INT_MAX)<time())$_SESSION['trusted_enabled']=false;
}
function trustedRestore():bool{
 $parts=trustedParts();if(!$parts)return false;
 $record=accountStore(function(&$db)use($parts){$r=$db['remembered'][$parts[0]]??null;if(!$r)return null;$u=$db['users'][$r['email']]??null;
  if($r['expires']<=time()||!$u||!empty($u['disabled'])||empty($u['approved'])||empty($u['verified'])||isset($db['blocked'][hash('sha256',$r['email'])])||($u['revision']??0)!==($r['revision']??0)){unset($db['remembered'][$parts[0]]);return null;}
  if(!hash_equals($r['hash'],hash('sha256',$parts[1])))return null;return $r;
 });
 if(!$record){trustedCookie('',time()-3600);unset($_COOKIE[TRUST_COOKIE]);return false;}
 securityLoginCheck();session_regenerate_id(true);$_SESSION['account_email']=$record['email'];$_SESSION['account_seen']=time();$_SESSION['authorized']=true;$_SESSION['trusted_enabled']=true;$_SESSION['trusted_selector']=$parts[0];$_SESSION['trusted_until']=$record['expires'];rememberSession($record['email'],'trusted-login');return true;
}

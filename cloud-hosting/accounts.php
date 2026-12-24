<?php
// Shared identity and authorization layer. Legacy bearer links do not identify a user.
require_once __DIR__.'/site.php';
date_default_timezone_set('Europe/Istanbul');
require_once __DIR__.'/account-management.php';
require_once __DIR__.'/security.php';
require_once __DIR__.'/trusted-session.php';
function accountStore(callable $fn):mixed {
 $dir=__DIR__.'/.studio-state';if(!is_file($dir.'/.htaccess'))@file_put_contents($dir.'/.htaccess',"Require all denied\n");$l=fopen($dir.'/accounts.lock','c+');flock($l,LOCK_EX);
 try{$p=$dir.'/accounts.json';$db=is_file($p)?json_decode(file_get_contents($p),true):['users'=>[],'tickets'=>[],'limits'=>[]];$out=$fn($db);$tmp=$p.'.tmp';file_put_contents($tmp,json_encode($db,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR));chmod($tmp,0600);rename($tmp,$p);return $out;}finally{flock($l,LOCK_UN);fclose($l);}
}
// Güvenlik: Microsoft girişi yalnız studio-config.php içinde 'tenant' (kiracı kimliği/alan adı) verilmişse açılır. 'common', 'organizations',
// 'consumers' kabul edilmez: başka bir kiracıda kurulan hesabın mail alanı istenen e-postaya ayarlanabilir (nOAuth).
function accountMsTenant(array $g):string{$t=trim((string)($g['tenant']??''));if($t===''||in_array(strtolower($t),['common','organizations','consumers'],true)||!preg_match('/^[A-Za-z0-9.-]{3,80}$/',$t))throw new Exception('Microsoft girişi için kiracı (tenant) ayarı gerekli.');return $t;}
function currentAccount():?array {
 $email=$_SESSION['account_email']??'';$valid=$email&&time()-($_SESSION['account_seen']??0)<=28800?validateSession($email):null;
 if(!$valid){if(!trustedRestore())return null;$email=$_SESSION['account_email'];$valid=validateSession($email);}
 if(!$valid||empty($valid['approved'])||empty($valid['verified']))return null;
 $_SESSION['account_seen']=time();trustedEnsure($email);return ['email'=>$email,'owner'=>in_array($email,ADMIN_EMAILS,true),'rememberedUntil'=>$_SESSION['trusted_enabled']?($_SESSION['trusted_until']??null):null];
}
function accountLogin(string $email):void {
 securitySuccess($email);$remember=$_SESSION['login_remember']??true;unset($_SESSION['login_remember']);session_regenerate_id(true);$_SESSION['account_email']=$email;$_SESSION['account_seen']=time();$_SESSION['authorized']=true;
 if($remember)trustedIssue($email);else trustedForget();rememberSession($email);
}
function accountJson(array $d,int $status=200):never{http_response_code($status);header('Content-Type: application/json; charset=utf-8');echo json_encode($d,JSON_UNESCAPED_UNICODE);exit;}
function accountRate(string $kind,int $max):void{$key=hash('sha256',$kind.'|'.($_SERVER['REMOTE_ADDR']??''));$ok=accountStore(function(&$db)use($key,$max){$now=time();foreach($db['limits']as$k=>$r)if($r['start']<$now-3600)unset($db['limits'][$k]);$r=$db['limits'][$key]??['start'=>$now,'count'=>0];$r['count']++;$db['limits'][$key]=$r;return $r['count']<=$max;});if(!$ok)accountJson(['error'=>'Çok fazla deneme. Bir saat sonra tekrar deneyin.'],429);}
function accountTicket(array &$db,string $kind,string $email):string {$raw=bin2hex(random_bytes(32));$db['tickets'][hash('sha256',$raw)]=['kind'=>$kind,'email'=>$email,'expires'=>time()+86400];return $raw;}
function accountMail(string $to,string $subject,string $text):bool {
 // Hosting MTA sends on behalf of the office address; no password is embedded.
 return mail($to,'=?UTF-8?B?'.base64_encode($subject).'?=',$text,"From: ".STUDIO_MAIL_NAME." <".STUDIO_MAIL_FROM.">\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n");
}
function requestOwnerApproval(string $email):bool {
 $token=accountStore(function(&$db)use($email){return accountTicket($db,'approve',$email);});
 $ok=true;foreach(ADMIN_EMAILS as$to)$ok=accountMail($to,'StudioDrive · Yeni kullanıcı onayı',"StudioDrive erişim isteği: $email\n\nBu bağlantıyı açıp yönetici hesabınızla giriş yaparak onaylayabilirsiniz:\n".STUDIO_URL."/?approval=$token\n\nBağlantı 24 saat geçerlidir. Açılması tek başına onay vermez.")&&$ok;return $ok;
}
function accountPasswordValid(string $pass,array $u):bool{$h=hash_pbkdf2('sha256',$pass,(string)($u['salt']??'')?:'yok',210000,64);return !empty($u['password'])&&hash_equals($u['password'],$h);}
function loginProvider(string $provider):never{
 unset($_SESSION['desktop_login_google']); // 2.17.1: normal giriş masaüstü bilet akışını iptal eder
 $url=loginProviderUrl($provider);if($url==='')accountJson(['error'=>($provider==='google'?'Google':'Microsoft').' ile girişin uygulama kaydı henüz tamamlanmadı.'],503);
 session_write_close();accountJson(['url'=>$url]);
}
function loginProviderUrl(string $provider):string{
 global $cfg;$g=$provider==='google'?($cfg['google']??[]):($cfg['microsoft']??[]);
 if(empty($g['client_id']))return '';
 $_SESSION['google-state']=bin2hex(random_bytes(32));$_SESSION['google-time']=time();$_SESSION['google-verifier']=rtrim(strtr(base64_encode(random_bytes(48)),'+/','-_'),'=');$_SESSION['login_provider']=$provider;
 $params=['client_id'=>$g['client_id'],'redirect_uri'=>STUDIO_URL.'/api/google-callback','response_type'=>'code','scope'=>$provider==='google'?'openid email':'openid email profile https://graph.microsoft.com/User.Read','state'=>$_SESSION['google-state'],'code_challenge'=>rtrim(strtr(base64_encode(hash('sha256',$_SESSION['google-verifier'],true)),'+/','-_'),'='),'code_challenge_method'=>'S256','prompt'=>'select_account'];
 return ($provider==='google'?'https://accounts.google.com/o/oauth2/v2/auth':'https://login.microsoftonline.com/'.rawurlencode(accountMsTenant($g)).'/oauth2/v2.0/authorize').'?'.http_build_query($params);
}
function accountGoogleCallback():never {
 securityLoginCheck();
 global $cfg; $valid=isset($_SESSION['google-state'],$_GET['state'])&&hash_equals($_SESSION['google-state'],(string)$_GET['state'])&&time()-($_SESSION['google-time']??0)<600;
 $verifier=$_SESSION['google-verifier']??'';$provider=$_SESSION['login_provider']??'';$desktop=$_SESSION['desktop_login_google']??null;unset($_SESSION['google-state'],$_SESSION['google-time'],$_SESSION['google-verifier'],$_SESSION['login_provider'],$_SESSION['desktop_login_google']);
 if(!$valid||isset($_GET['error']))accountJson(['error'=>'Hesap doğrulanamadı. Giriş sayfasından yeniden başlayın.'],400);
 require_once __DIR__.'/google-drive.php';$g=$provider==='google'?$cfg['google']:$cfg['microsoft'];
 $t=googleHttp($provider==='google'?'https://oauth2.googleapis.com/token':'https://login.microsoftonline.com/'.rawurlencode(accountMsTenant($g)).'/oauth2/v2.0/token',['client_id'=>$g['client_id'],'client_secret'=>$g['client_secret'],'redirect_uri'=>STUDIO_URL.'/api/google-callback','grant_type'=>'authorization_code','code'=>(string)($_GET['code']??''),'code_verifier'=>$verifier]);
 if($provider==='google'){$u=googleHttp('https://openidconnect.googleapis.com/v1/userinfo',[],$t['access_token']);if(empty($u['email_verified']))throw new Exception('E-posta doğrulanmadı.');$email=strtolower($u['email']);$subject='google:'.$u['sub'];}
 else{$u=googleHttp('https://graph.microsoft.com/v1.0/me?$select=id,mail,userPrincipalName',[],$t['access_token']);$email=strtolower((string)($u['userPrincipalName']??''));$subject='microsoft:'.$u['id'];if(str_contains($email,'#ext#'))throw new Exception('Konuk Microsoft hesapları kabul edilmez.');}
 if(!filter_var($email,FILTER_VALIDATE_EMAIL))throw new Exception('E-posta adresi alınamadı.');
 $permitted=accountStore(function(&$db)use($email){$u=$db['users'][$email]??null;return !isset($db['blocked'][hash('sha256',$email)])&&empty($u['disabled'])&&(officeAllowed($email)||!empty($u['approved']));});if(!$permitted){accountStore(function(&$db)use($email){auditAccount($db,'login_denied',$email);});header('Location: /?access=denied');exit;}
 $ok=accountStore(function(&$db)use($email,$subject,$provider){if(isset($db['blocked'][hash('sha256',$email)]))return false;$u=$db['users'][$email]??['email'=>$email,'approved'=>in_array($email,OFFICE_EMAILS,true),'created'=>time()];if($email===OWNER_EMAIL&&empty($u['approved']))$u['approved']=false;if($provider==='google'&&$email!==OWNER_EMAIL&&in_array($email,ADMIN_EMAILS,true)&&empty($u['disabled']))$u['approved']=true;$u['verified']=true;$u['subjects'][]=$subject;$u['subjects']=array_values(array_unique($u['subjects']));$db['users'][$email]=$u;return !empty($u['approved']);});
 if($ok&&is_array($desktop)&&time()-(int)($desktop['time']??0)<900){require_once __DIR__.'/desktop-login.php';desktopLoginIssue($email,(string)($desktop['challenge']??''));} // 2.17.1: başka hesapla masaüstü girişi; tarayıcı oturumu değişmez
 if($ok){accountLogin($email);header('Location: /');exit;}
 requestOwnerApproval($email);header('Location: /?pending=1');exit;
}
function handleAccountRoute(string $route):never {
 if($_SERVER['REQUEST_METHOD']!=='POST')accountJson(['error'=>'POST gerekli.'],405);
 if(!securitySameOrigin())accountJson(['error'=>'Geçersiz istek.'],403);
 $d=json_decode(file_get_contents('php://input'),true)??[];
 if(in_array($route,['account-login','account-provider','account-token-login'],true))$_SESSION['login_remember']=!array_key_exists('remember',$d)||(bool)$d['remember'];
 if(in_array($route,['account-login','account-provider','account-email-link','account-token-login'],true))securityLoginCheck($route==='account-login'?strtolower(trim((string)($d['email']??''))):'');
 securityRoute($route,$d);
 managementRoute($route,$d);
 if(in_array($route,['account-register','account-verify','account-approve'],true)){accountRate('closed-registration',6);accountStore(function(&$db){auditAccount($db,'registration_blocked','anonymous');});accountJson(['error'=>'Açık üyelik kapalı. Yeni hesabı yalnızca yöneticiler davet edebilir.'],403);}
 if($route==='account-logout'){accountRate('logout',60);trustedForget();$email=$_SESSION['account_email']??'';$id=hash('sha256',session_id());accountStore(function(&$db)use($email,$id){if(isset($db['sessions'][$id]))$db['sessions'][$id]['active']=false;if(isset($db['users'][$email]))$db['users'][$email]['last_state']='logout';auditAccount($db,'logout',$email);});$_SESSION=[];setcookie(session_name(),'',time()-3600,'/','',true,true);session_destroy();accountJson(['ok'=>true]);}
 if($route==='account-provider'){accountRate('provider',30);$p=$d['provider']??'';if(!in_array($p,['google','microsoft'],true))accountJson(['error'=>'Sağlayıcı geçersiz.'],400);loginProvider($p);}
 if($route==='account-login'){accountRate('login',120);$email=strtolower(trim($d['email']??''));$u=accountStore(function(&$db)use($email){return isset($db['blocked'][hash('sha256',$email)])?[]:($db['users'][$email]??[]);});if(!accountPasswordValid($d['password']??'',$u)||empty($u['verified'])||empty($u['approved'])||!empty($u['disabled'])){accountStore(function(&$db)use($email){auditAccount($db,'login_failed',filter_var($email,FILTER_VALIDATE_EMAIL)?substr($email,0,254):'anonymous');});securityFailure(substr($email,0,254));accountJson(['error'=>'Giriş bilgileri geçersiz veya hesabınız henüz onaylanmadı.'],401);}accountLogin($email);accountJson(['ok'=>true]);}
 if($route==='account-verify'){accountRate('verify',30);$token=(string)($d['token']??'');$email=accountStore(function(&$db)use($token){$h=hash('sha256',$token);$t=$db['tickets'][$h]??null;if(!$t||$t['kind']!=='verify'||$t['expires']<time())return null;$db['users'][$t['email']]['verified']=true;unset($db['tickets'][$h]);return $t['email'];});if(!$email)accountJson(['error'=>'Doğrulama bağlantısı geçersiz veya süresi dolmuş.'],400);if(!in_array($email,OFFICE_EMAILS,true))requestOwnerApproval($email);accountJson(['message'=>'E-posta doğrulandı. Ofis hesabıyla giriş yapabilir; diğer hesaplar için yönetici onayını bekleyebilirsin.']);}
 if($route==='account-register'){accountRate('register',8);$email=strtolower(trim($d['email']??''));$pass=$d['password']??'';if(!filter_var($email,FILTER_VALIDATE_EMAIL)||strlen($pass)<8||strlen($pass)>200)accountJson(['error'=>'Geçerli e-posta ve en az 8 karakterli parola girin.'],400);
 $token=accountStore(function(&$db)use($email,$pass){if(isset($db['users'][$email]))return null;$salt=bin2hex(random_bytes(16));$db['users'][$email]=['email'=>$email,'salt'=>$salt,'password'=>hash_pbkdf2('sha256',$pass,$salt,210000,64),'verified'=>false,'approved'=>in_array($email,OFFICE_EMAILS,true),'created'=>time()];return accountTicket($db,'verify',$email);});
 if($token&&!accountMail($email,'StudioDrive · E-posta doğrulama',"E-posta adresinizi doğrulayın:\n".STUDIO_URL."/?verify=$token\n\nBağlantı 24 saat geçerlidir. Bu isteği siz yapmadıysanız dikkate almayın."))accountJson(['error'=>'Doğrulama e-postası gönderilemedi. Gönderici ayarı kontrol edilmeli.'],503);
 accountJson(['message'=>'Yeni hesap için doğrulama e-postası gönderildi. Ofis dışı hesaplar ayrıca ana kullanıcı onayı bekler.']);
 }
 if($route==='account-approve'){ $u=currentAccount();if(!$u||!$u['owner'])accountJson(['error'=>'Yalnızca yöneticiler onay verebilir.'],403);$token=$d['token']??'';$ok=accountStore(function(&$db)use($token){$h=hash('sha256',$token);$t=$db['tickets'][$h]??null;if(!$t||$t['kind']!=='approve'||$t['expires']<time()||empty($db['users'][$t['email']]['verified']))return false;$db['users'][$t['email']]['approved']=true;unset($db['tickets'][$h]);return true;});accountJson($ok?['ok'=>true]:['error'=>'Onay bağlantısı geçersiz veya süresi dolmuş.'],$ok?200:400);}
 accountJson(['error'=>'İşlem bulunamadı.'],404);
}

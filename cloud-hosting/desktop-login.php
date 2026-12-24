<?php
declare(strict_types=1);
// 2.17.0: StudioDrive masaüstü uygulaması (Electron) için tarayıcı üzerinden giriş.
// Google girişi gömülü pencerede reddedildiği için oturum varsayılan tarayıcıda açılır, kullanıcı onaylar ve
// tek kullanımlık, 120 sn geçerli bir bilet studiodrive://login?ticket=… ile uygulamaya verilir.
// Bilet yalnız onu başlatan uygulamanın elindeki doğrulayıcıyla (PKCE S256) kullanılabilir.
// Uygulama bileti POST /api/desktop-login ile çerezsiz gönderir; sunucu o hesap için YENİ bir oturum açar.

function desktopLoginPage(string $title,string $body,int $status=200,string $head=''):never{
 http_response_code($status);header('Content-Type: text/html; charset=utf-8');header('Cache-Control: no-store');
 // 2.17.2: no-referrer ile tarayıcı form POST'unda Origin: null gönderiyor → securitySameOrigin reddediyordu.
 header('Referrer-Policy: same-origin');
 echo '<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="same-origin">'.$head.'<title>StudioDrive · '.htmlspecialchars($title).'</title>'
  .'<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#101318;color:#e0e5ee;font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:440px;margin:24px;padding:28px;border:1px solid #2a3240;border-radius:14px;background:#161b22}h1{font-size:20px;margin:0 0 12px}p{margin:0 0 14px;color:#b9c2d0}b{color:#fff}button,.btn{display:inline-block;font:inherit;padding:10px 18px;border-radius:9px;border:1px solid #3a6fd8;background:#2f63c9;color:#fff;cursor:pointer;text-decoration:none}button.alt{background:transparent;border-color:#3a4456;color:#d6dce6}small{color:#8892a2}a{color:#9cc0ff}</style></head><body><main>'
  .'<h1>'.htmlspecialchars($title).'</h1>'.$body.'</main></body></html>';
 exit;
}
function desktopLoginB64(string $raw):string{return rtrim(strtr(base64_encode($raw),'+/','-_'),'=');}

function desktopLoginRoute(string $route):never{
 if($route==='desktop-login-start')desktopLoginStart();
 desktopLoginRedeem();
}

function desktopLoginStart():never{
 $challenge=(string)($_REQUEST['challenge']??'');
 if(!preg_match('/^[A-Za-z0-9_-]{43}$/',$challenge))desktopLoginPage('Geçersiz giriş isteği','<p>Bu bağlantı geçersiz. StudioDrive uygulamasından girişi yeniden başlatın.</p>',400);
 $account=currentAccount();
 if(!$account){
  // Önce normal girişten geçsin; index.php giriş sonrası buraya geri yönlendirir.
  $_SESSION['desktop_login_return']=['challenge'=>$challenge,'time'=>time()];
  header('Location: /');exit;
 }
 unset($_SESSION['desktop_login_return']);
 $email=$account['email'];
 if($_SERVER['REQUEST_METHOD']==='POST'){
  $csrf=(string)($_POST['csrf']??'');$expected=(string)($_SESSION['desktop_login_csrf']??'');unset($_SESSION['desktop_login_csrf']);
  if($expected===''||!hash_equals($expected,$csrf)||!securitySameOrigin())desktopLoginPage('Onay geçersiz','<p>Onay doğrulanamadı. StudioDrive uygulamasından girişi yeniden başlatın.</p>',403);
  if(($_POST['action']??'')==='switch'){
   // 2.17.1: başka Google hesabı. Hesap seçici açılır; dönüşte (accountGoogleCallback) bilet o hesaba verilir, tarayıcı oturumu değişmez.
   accountRate('desktop-login-switch',30);
   $url=loginProviderUrl('google');if($url==='')desktopLoginPage('Google girişi kapalı','<p>Google ile girişin uygulama kaydı henüz tamamlanmadı.</p>',503);
   $_SESSION['desktop_login_google']=['challenge'=>$challenge,'time'=>time()];
   header('Location: '.$url,true,303);exit;
  }
  desktopLoginIssue($email,$challenge);
 }
 $csrf=bin2hex(random_bytes(32));$_SESSION['desktop_login_csrf']=$csrf;
 $hidden='<input type="hidden" name="challenge" value="'.htmlspecialchars($challenge).'"><input type="hidden" name="csrf" value="'.$csrf.'">';
 desktopLoginPage('Masaüstü uygulamasına giriş','<p>StudioDrive masaüstü uygulamasına <b>'.htmlspecialchars($email).'</b> olarak giriş yapılsın mı?</p>'
  .'<form method="post" action="/api/desktop-login-start">'.$hidden.'<p><button type="submit">Evet, giriş yap</button></p></form>'
  .'<form method="post" action="/api/desktop-login-start">'.$hidden.'<input type="hidden" name="action" value="switch"><p><button type="submit" class="alt">Başka bir Google hesabıyla giriş yap</button></p></form>'
  .'<p><small>Başka hesap seçerseniz yalnız masaüstü uygulaması o hesapla açılır; bu tarayıcıdaki oturumunuz değişmez.</small></p>'
  .'<p><small>Bu isteği StudioDrive uygulamasından siz başlatmadıysanız onaylamayın; sekmeyi kapatın.</small></p>');
}

// Onaylı hesap için tek kullanımlık bilet üretir ve uygulamayı açan sayfayı gösterir.
function desktopLoginIssue(string $email,string $challenge):never{
 if(!preg_match('/^[A-Za-z0-9_-]{43}$/',$challenge))desktopLoginPage('Geçersiz giriş isteği','<p>Bu bağlantı geçersiz. StudioDrive uygulamasından girişi yeniden başlatın.</p>',400);
 accountRate('desktop-login-issue',30);
 $ticket=bin2hex(random_bytes(20));
 accountStore(function(&$db)use($ticket,$email,$challenge){$now=time();foreach($db['desktop_login']??[]as$k=>$t)if(($t['expires']??0)<$now)unset($db['desktop_login'][$k]);
  $db['desktop_login'][hash('sha256',$ticket)]=['email'=>$email,'challenge'=>$challenge,'expires'=>$now+120];auditAccount($db,'desktop_login_issued',$email);});
 $url='studiodrive://login?ticket='.$ticket;
 desktopLoginPage('StudioDrive açılıyor…','<p><b>'.htmlspecialchars($email).'</b> için giriş onaylandı. StudioDrive uygulaması açılıp oturumu tamamlayacak; bu sekmeyi kapatabilirsiniz.</p><p><a class="btn" href="'.htmlspecialchars($url).'">StudioDrive açılmadıysa buraya tıklayın</a></p><p><small>Bağlantı 2 dakika geçerlidir ve yalnız bir kez kullanılabilir.</small></p>',200,'<meta http-equiv="refresh" content="0;url='.htmlspecialchars($url).'">');
}

function desktopLoginRedeem():never{
 if($_SERVER['REQUEST_METHOD']!=='POST')desktopLoginPage('Geçersiz istek','<p>Bu adres yalnız StudioDrive uygulaması tarafından kullanılır.</p>',405);
 securityLoginCheck();accountRate('desktop-login',30);
 $ticket=(string)($_POST['ticket']??'');$verifier=(string)($_POST['verifier']??'');
 $fail=fn()=>desktopLoginPage('Giriş tamamlanamadı','<p>Giriş bağlantısının süresi doldu ya da geçersiz. Uygulamadan yeniden deneyin.</p>',400);
 if(!preg_match('/^[a-f0-9]{40}$/',$ticket))$fail();
 $validVerifier=(bool)preg_match('/^[A-Za-z0-9_-]{43,128}$/',$verifier);
 $email=accountStore(function(&$db)use($ticket,$verifier,$validVerifier){$k=hash('sha256',$ticket);$t=$db['desktop_login'][$k]??null;unset($db['desktop_login'][$k]);
  if(!$t||($t['expires']??0)<time()||!$validVerifier||!hash_equals((string)$t['challenge'],desktopLoginB64(hash('sha256',$verifier,true))))return null;
  $email=(string)$t['email'];$u=$db['users'][$email]??null;
  if(!$u||isset($db['blocked'][hash('sha256',$email)])||!empty($u['disabled'])||empty($u['verified'])||empty($u['approved']))return null;
  auditAccount($db,'desktop_login',$email);return $email;});
 if(!$email){securityFailure('');$fail();}
 // Tarayıcının oturumu kopyalanmaz: bu istek çerezsiz gelir, accountLogin yeni oturum kimliği üretip çerezi yazar.
 $_SESSION=[];$_SESSION['login_remember']=true;accountLogin($email);
 header('Location: /',true,302);exit;
}

<?php
declare(strict_types=1);
$cfg=require __DIR__.'/studio-config.php';
session_name('STUDIODRIVECLOUD');session_set_cookie_params(['secure'=>true,'httponly'=>true,'samesite'=>'Lax','path'=>'/']);session_start();
header('Cache-Control: no-store');header('X-Content-Type-Options: nosniff');header('X-Frame-Options: SAMEORIGIN');header("Content-Security-Policy: frame-ancestors 'self'; object-src 'none'; base-uri 'self'");header('Cross-Origin-Opener-Policy: same-origin-allow-popups');header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()');header('Strict-Transport-Security: max-age=31536000');header('Referrer-Policy: no-referrer');
require_once __DIR__.'/accounts.php';
$account=currentAccount();
if(!$account||isset($_GET['approval'])||isset($_GET['pending'])||isset($_GET['verified'])){header('Content-Type: text/html; charset=utf-8');readfile(__DIR__.'/login.html');exit;}
$desktopReturn=$_SESSION['desktop_login_return']??null; // 2.17.0: masaüstü uygulaması girişi, oturum açıldıktan sonra onay sayfasına dön
if(is_array($desktopReturn)&&time()-(int)($desktopReturn['time']??0)<900&&preg_match('/^[A-Za-z0-9_-]{43}$/',(string)($desktopReturn['challenge']??''))){header('Location: /api/desktop-login-start?challenge='.$desktopReturn['challenge']);exit;}
session_write_close();header('Content-Type: text/html; charset=utf-8');readfile(__DIR__.'/app.html');

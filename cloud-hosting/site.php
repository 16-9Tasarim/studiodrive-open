<?php
// Kurulum ayarları. Değerler studio-site.php dosyasından okunur (Git'e girmez; örnek: studio-site.example.php).
$studioSite=is_file(__DIR__.'/studio-site.php')?require __DIR__.'/studio-site.php':[];
if(empty($studioSite['url'])&&PHP_SAPI!=='cli'){http_response_code(500);header('Content-Type: text/plain; charset=utf-8');exit("Kurulum eksik: cloud-hosting/studio-site.example.php dosyasını studio-site.php adıyla kopyalayıp düzenleyin.\n");}
define('STUDIO_URL',rtrim((string)($studioSite['url']??'https://localhost'),'/'));
define('STUDIO_WEBROOT',basename(__DIR__)); // barındırma kökündeki uygulama klasörünün adı
define('STUDIO_MAIL_FROM',(string)($studioSite['mail_from']??('no-reply@'.parse_url(STUDIO_URL,PHP_URL_HOST))));
define('STUDIO_MAIL_NAME',(string)($studioSite['mail_name']??'StudioDrive'));
$studioLower=fn($a)=>array_values(array_unique(array_filter(array_map(fn($x)=>strtolower(trim((string)$x)),(array)$a))));
define('OWNER_EMAIL',strtolower(trim((string)($studioSite['owner']??''))));
define('ADMIN_EMAILS',$studioLower(array_merge(OWNER_EMAIL!==''?[OWNER_EMAIL]:[],(array)($studioSite['admins']??[]))));
define('OFFICE_EMAILS',$studioLower($studioSite['office']??[]));
unset($studioLower);

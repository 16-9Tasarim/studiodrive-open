<?php
// Bu dosyayı studio-site.php adıyla kopyalayın ve kendi değerlerinizi yazın. studio-site.php Git'e girmez.
return [
  'url'       => 'https://drive.example.com',      // uygulamanın açıldığı adres (e-posta bağlantıları, OAuth dönüşü, köken denetimi)
  'owner'     => 'owner@example.com',              // ana yönetici
  'admins'    => [],                               // ek yöneticiler (kullanıcı onayı, depolama bağlama + tüm dosyalar)
  'office'    => [],                               // ekip: onay beklemeden girer VE .php/.htaccess dahil tüm dosyaları yönetir; yalnız güvendiğiniz kişiler
  'mail_from' => 'no-reply@drive.example.com',     // sistem e-postalarının gönderen adresi
  'mail_name' => 'StudioDrive',
];

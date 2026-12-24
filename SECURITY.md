# Güvenlik / Security

Bir güvenlik açığı bulduysanız lütfen herkese açık bir issue açmayın. GitHub'daki **Security → Report a vulnerability** (özel bildirim) bölümünü kullanın.

If you find a security issue, please do not open a public issue. Use GitHub's **Security → Report a vulnerability** (private advisory) instead.

Kurulum önerileri:
- `cloud-hosting/studio-site.php`, `studio-config.php` ve `.studio-state/` asla web'den okunabilir olmamalı (`.htaccess` bunları engeller; Apache + mod_rewrite gerekir).
- Yalnız HTTPS ile yayınlayın; yönetici hesaplarında iki adımlı doğrulamayı açın.
- Bulut API anahtarları yalnız sunucuda tutulur; tarayıcıya gönderilmez.

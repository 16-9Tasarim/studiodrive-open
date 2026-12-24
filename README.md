# StudioDrive

Tasarım ve prodüksiyon ekipleri için web tabanlı, çok depolu dosya gezgini — isteğe bağlı yerel yapay zekâ stüdyosuyla.
*A web-based multi-storage file explorer for creative teams, with an optional local AI studio. English below.*

## Neler var

- **Tek gezginde tüm depolar:** barındırma (hosting) klasörleri, birden çok Google Drive hesabı ve eşleştirilmiş bilgisayarların (Mac / Windows) paylaştığı diskler aynı arayüzde.
- **Önizleme:** görsel, PDF, PSD/PSB, AI, SVG, HTML (yalıtılmış), video, ses, ofis belgeleri; büyük önizleme ızgarası ve tam ekran gezinme.
- **Windows Gezgini kadar esnek:** sürükle-bırak yükleme (klasörler dahil), bilgisayara sürükleyip indirme, kement seçim, kısayollar, ZIP indirme, çöp kutusu ve geri yükleme, “Bilgisayara kaydet…”.
- **Hesaplar:** e-posta doğrulamalı giriş, yönetici onayı, davet, artan giriş kilidi, güvenilir cihaz.
- **AI Studio (isteğe bağlı):** Apple Silicon bir “AI PC” üzerinde ComfyUI + Ollama ile metinden görsel, düzenleme, video, 3D, seslendirme, altyazı; bulut sağlayıcıları (Claude, OpenAI, Gemini, Higgsfield, Magnific…) isteğe bağlı ve anahtarları yalnız sunucuda.

## Klasörler

| Klasör | İçerik |
|---|---|
| `cloud-hosting/` | Sunucuya yüklenen web uygulaması (PHP 8.2+, Apache + mod_rewrite) |
| `ai_agent.py`, `studio_tools.py`, `scripts/macos/` | AI PC ajanı ve kurulum betikleri (macOS, Apple Silicon) |
| `pc_share_agent.py`, `windows-pc-share/` | Bilgisayar disklerini paylaşma ajanı (macOS / Windows) |
| `desktop-app/` | Electron masaüstü kabuğu |
| `windows-extension/` | Windows sağ tık menüsü eklentisi |
| kök dizindeki `server.py` vb. | Eski yerel Windows paneli |

## Kurulum (web uygulaması)

1. `cloud-hosting/` içeriğini barındırmadaki bir alan adı klasörüne yükleyin (klasör adı uygulamanın kendi koruma kuralında kullanılır).
2. `cloud-hosting/studio-site.example.php` dosyasını `studio-site.php` adıyla kopyalayın; adresinizi, yönetici e-postanızı ve gönderen adresini yazın.
3. `studio-config.php` dosyasını oluşturun: `<?php return ["google"=>[],"microsoft"=>[],"roots"=>["Projeler","Arşiv"]];` — `roots`, barındırma kökünde gezginde görünecek klasörlerdir.
4. Siteyi HTTPS ile açın, yönetici e-postasıyla kayıt olup doğrulayın. Google Drive bağlantısı ve bulut AI anahtarları uygulamadaki ayar pencerelerinden girilir.

`studio-site.php`, `studio-config.php` ve `.studio-state/` Git'e girmez (`.gitignore`).

## AI PC (isteğe bağlı)

Apple Silicon Mac, harici disk varsayılan olarak `/Volumes/StudioAI` (betiklerde değiştirilebilir). Sitede **AI Studio → Bilgisayar eşleştir** ile anahtar alın, sonra:

```bash
STUDIODRIVE_SERVER=https://drive.example.com zsh scripts/macos/install-ai-agent.sh
zsh scripts/macos/install-ai-models.sh --dry-run
```

Ajan yalnız dışarıya bağlanır (sunucuyu yoklar); bilgisayarda port açmaz. Model lisansları (ör. FLUX, Juggernaut XL, LTX) kendi koşullarına tabidir ve bu depoya dahil değildir.

## Lisans

MIT — bkz. [LICENSE](LICENSE). Güvenlik bildirimi: [SECURITY.md](SECURITY.md).

---

## English

StudioDrive is a self-hosted file explorer that puts hosting folders, several Google Drive accounts and disks shared from paired Mac/Windows computers into one browser UI, with rich previews (PSD, PDF, AI, SVG, sandboxed HTML, video, audio, office files), Explorer-style drag and drop in both directions, ZIP download, trash with restore, and account management (verified e-mail, admin approval, invitations, login throttling).

An optional **AI Studio** drives ComfyUI and Ollama on an Apple Silicon "AI PC" through an outbound-only agent (image, edit, video, 3D, TTS, subtitles); cloud providers are optional and their keys stay on the server.

**Setup:** upload `cloud-hosting/` to a PHP 8.2+ Apache host, copy `cloud-hosting/studio-site.example.php` to `studio-site.php` and fill in your URL and admin e-mail, create `studio-config.php` with your storage `roots`, and open the site over HTTPS. The UI is in Turkish.

License: MIT.

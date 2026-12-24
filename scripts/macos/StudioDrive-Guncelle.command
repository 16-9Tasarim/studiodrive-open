#!/bin/zsh
# StudioDrive 2.12 · AI PC tek tık güncelleme:
#  1) AI ajanı 2.12 (LTX-2.5 video, belge bağlamı, video küçük resimleri)
#  2) Araç onarımı (ffmpeg, Chatterbox doğal ses)
#  3) İsteğe bağlı: LTX-2.5 hızlı + sesli video motoru (~31 GB, Hugging Face anahtarı ister)
#  4) Hep açık: açılışta Ollama + ComfyUI + ajanlar kendiliğinden başlar, Mac uyumaz (yönetici parolası bir kez)
cd "${0:A:h}"; [[ -f update-ai-agent.sh ]] || cd /Volumes/StudioAI/AI/StudioDrive/scripts/macos
LOG=/Volumes/StudioAI/AI/logs/studiodrive-guncelle.log; mkdir -p "${LOG:h}"
step() { echo "\n━━ $1 ━━  ($(date +%H:%M:%S))" | tee -a "$LOG"; }
clear; echo "StudioDrive 2.12 · AI PC güncellemesi" | tee -a "$LOG"

step "1/4 AI ajanı"
zsh update-ai-agent.sh 2>&1 | tee -a "$LOG"

step "2/4 Araç onarımı (ffmpeg, Chatterbox)"
zsh repair-tools.sh 2>&1 | tee -a "$LOG"

step "3/4 LTX-2.5 video motoru (isteğe bağlı)"
echo "LTX-2.5: hızlı ve SESLİ video (~31 GB indirme). Önce https://huggingface.co/Lightricks/LTX-2.5 sayfasında lisansı kabul edip"
echo "https://huggingface.co/settings/tokens adresinden 'Read' anahtarı almış olmalısınız."
read "LTXGO?LTX-2.5 şimdi kurulsun mu? (e/H) "
if [[ "$LTXGO" == [eEyY]* ]]; then
  zsh install-ltx.sh 2>&1 | tee -a "$LOG"
else
  echo "LTX atlandı (sonra: zsh scripts/macos/install-ltx.sh)." | tee -a "$LOG"
fi

step "4/4 Hep açık ayarları"
zsh install-autostart.sh 2>&1 | tee -a "$LOG"
launchctl kickstart -k "gui/$(id -u)/org.studiodrive.studiodrive-comfyui" 2>/dev/null && echo "✓ ComfyUI yeniden başlatıldı (yeni modeller listelensin)." | tee -a "$LOG"

echo "\nBitti. Kayıt: $LOG" | tee -a "$LOG"
read '?Kapatmak için Return: '

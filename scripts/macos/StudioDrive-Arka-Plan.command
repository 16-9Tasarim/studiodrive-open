#!/bin/zsh
# StudioDrive · arka plan uygulamasını kurar ve Tam Disk Erişimi'ni sınar (StudioAI "Operation not permitted" kalıcı çözümü).
cd "${0:A:h}"; [[ -f install-background-app.sh ]] || cd /Volumes/StudioAI/AI/StudioDrive/scripts/macos
U=$(id -u); LOG=/Volumes/StudioAI/AI/logs/disk-tani.txt; APP="$HOME/Applications/StudioDrive Arka Plan.app"
restart_bg() {
  launchctl bootout gui/$U/org.studiodrive.studiodrive-arkaplan 2>/dev/null
  pkill -f "StudioDrive Arka Plan.app/Contents/MacOS" 2>/dev/null; pkill -f arka-plan.sh 2>/dev/null
  pkill -f ai_agent.py 2>/dev/null; pkill -f pc_share_agent.py 2>/dev/null; sleep 2
  rm -f /tmp/sd-arkaplan.txt
  launchctl bootstrap gui/$U "$HOME/Library/LaunchAgents/org.studiodrive.studiodrive-arkaplan.plist"
  for i in {1..15}; do [[ -s /tmp/sd-arkaplan.txt ]] && break; sleep 1; done
  cat /tmp/sd-arkaplan.txt 2>/dev/null || echo "başlamadı"
}
clear; echo "StudioDrive · Arka plan uygulaması\n"
zsh install-background-app.sh || { read "?Hata. Kapatmak için Return "; exit 1; }
echo "\n1) Açılan Tam Disk Erişimi listesine, Finder'da seçili gelen “StudioDrive Arka Plan” uygulamasını"
echo "   SÜRÜKLEYİP BIRAKIN ve anahtarını AÇIK yapın (parola / Touch ID isteyebilir)."
open "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"; sleep 1; open -R "$APP"
while true; do
  echo; read "?2) Ekledikten sonra Return'e basın (çıkmak: q + Return): " A; [[ "$A" == q* ]] && break
  R=$(restart_bg); echo "$(date) arka plan uygulaması: $R" >> $LOG
  if [[ "$R" == OK* ]]; then
    echo "✓ Arka plan uygulaması StudioAI'i okuyabiliyor; AI ajanı, paylaşım ajanı ve ComfyUI onun içinden çalışıyor."
    echo "  Siteyi yenileyin: Bilgisayarlar → AI PC → StudioAI açılmalı."; break
  else
    echo "✗ Henüz izin yok ($R). Uygulamanın listede ve anahtarının AÇIK olduğundan emin olup tekrar Return."
  fi
done
read "?Kapatmak için Return "

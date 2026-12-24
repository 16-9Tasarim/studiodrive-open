#!/bin/zsh
# StudioDrive · arka plan ajanlarına (Bilgisayarlar paylaşımı + AI ajanı) harici disk (StudioAI) erişim izni.
clear
REAL=$(/usr/bin/python3 -c 'import sys,os; print(os.path.realpath(sys.executable))')
APP="${REAL%/bin/python3*}/Resources/Python.app"
[[ -d "$APP" ]] || APP="$REAL"
U=$(id -u)
test_bg() {   # launchd altında (Terminal izni olmadan) StudioAI'i okumayı dener
  rm -f /tmp/sd-izin.txt
  print -r -- 'import os
try: os.listdir("/Volumes/StudioAI/AI"); r="OK"
except Exception as e: r="HATA "+repr(e)
open("/tmp/sd-izin.txt","w").write(r)' > /tmp/sd-izin.py
  launchctl remove sd.izin 2>/dev/null; launchctl submit -l sd.izin -- /usr/bin/python3 /tmp/sd-izin.py; sleep 4; launchctl remove sd.izin 2>/dev/null
  cat /tmp/sd-izin.txt 2>/dev/null
}
echo "StudioDrive · Disk erişim izni"
echo
echo "Tam Disk Erişimi listesine eklenmesi gereken (Finder'da seçili gösteriliyor):"
echo "   Python.app  →  $APP"
echo
echo "1) Açılan Sistem Ayarları → Gizlilik ve Güvenlik → Tam Disk Erişimi listesine, Finder'da seçili"
echo "   duran “Python” (Python.app) simgesini SÜRÜKLEYİP BIRAKIN ve anahtarını AÇIK yapın."
echo "   Listede daha önce eklenen “python3.9” varsa kalabilir; asıl gereken Python.app."
echo "   (Sürükleyemezseniz: + düğmesi → ⇧⌘G → yukarıdaki yolu yapıştır → Aç.)"
open "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"
sleep 1; open -R "$APP"
while true; do
  echo; read "?2) İzni verdikten sonra Return'e basın (çıkmak için q + Return): " A
  [[ "$A" == q* ]] && break
  R=$(test_bg)
  if [[ "$R" == OK* ]]; then
    echo "✓ Arka plandaki Python artık StudioAI'i okuyabiliyor."
    launchctl kickstart -k gui/$U/org.studiodrive.studiodrive-pc 2>/dev/null && echo "✓ Paylaşım ajanı yeniden başlatıldı."
    launchctl kickstart -k gui/$U/org.studiodrive.studiodrive-ai 2>/dev/null && echo "✓ AI ajanı yeniden başlatıldı."
    echo "Siteyi yenileyin: Bilgisayarlar → AI PC → StudioAI açılmalı."
    echo "$(date) izin OK" >> /Volumes/StudioAI/AI/logs/disk-tani.txt
    break
  else
    echo "✗ Hâlâ izin yok ($R). Python.app'in listede ve anahtarının AÇIK olduğundan emin olun, sonra tekrar Return."
    echo "$(date) izin yok: $R" >> /Volumes/StudioAI/AI/logs/disk-tani.txt
  fi
done
read "?Kapatmak için Return "

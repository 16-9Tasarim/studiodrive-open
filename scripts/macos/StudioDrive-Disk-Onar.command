#!/bin/zsh
# StudioDrive · arka plan ajanlarını, Tam Disk Erişimi verilmiş gerçek Python ile başlatır (StudioAI "Operation not permitted" onarımı).
U=$(id -u); LOG=/Volumes/StudioAI/AI/logs/disk-tani.txt
REAL=$(/usr/bin/python3 -c 'import sys,os; print(os.path.realpath(sys.executable))')
FW="${REAL%/bin/python3*}"
CANDS=("$REAL" "$FW/bin/python3" "$FW/Resources/Python.app/Contents/MacOS/Python" "/usr/bin/python3")
print -r -- 'import os,sys
try: os.listdir("/Volumes/StudioAI/AI"); r="OK"
except Exception as e: r="HATA "+repr(e)
open("/tmp/sd-onar.txt","w").write(r)' > /tmp/sd-onar.py
echo "StudioDrive · Disk erişimi onarımı"; echo "== $(date) onarım" >> $LOG
GOOD=""
for P in "${CANDS[@]}"; do
  [[ -x "$P" ]] || continue
  rm -f /tmp/sd-onar.txt; launchctl remove sd.onar 2>/dev/null
  launchctl submit -l sd.onar -- "$P" /tmp/sd-onar.py; sleep 4; launchctl remove sd.onar 2>/dev/null
  R=$(cat /tmp/sd-onar.txt 2>/dev/null || echo "çalışmadı")
  echo "  $P → $R" | tee -a $LOG
  [[ "$R" == OK* && -z "$GOOD" ]] && GOOD="$P"
done
if [[ -z "$GOOD" ]]; then
  echo "\n✗ Hiçbir Python arka planda StudioAI'i okuyamadı. Tam Disk Erişimi'nde Python / python3 / python3.9 açık olmalı;"
  echo "  Mac'i yeniden başlatmak izinlerin oturmasını sağlayabilir." | tee -a $LOG
else
  echo "\n✓ Çalışan: $GOOD" | tee -a $LOG
  for L in studiodrive-pc studiodrive-ai; do
    PL="$HOME/Library/LaunchAgents/org.studiodrive.$L.plist"; [[ -f "$PL" ]] || continue
    /usr/libexec/PlistBuddy -c "Set :ProgramArguments:0 $GOOD" "$PL" && echo "  $L → $GOOD"
    [[ "$GOOD" == *Python.app* ]] && /usr/libexec/PlistBuddy -c "Delete :EnvironmentVariables" "$PL" 2>/dev/null
    launchctl bootout gui/$U/org.studiodrive.$L 2>/dev/null; sleep 1; launchctl bootstrap gui/$U "$PL" && echo "  ✓ $L yeniden başlatıldı" | tee -a $LOG
  done
  # Hep açık kurulumu sonradan /usr/bin/python3'e geri döndürmesin:
  mkdir -p "$HOME/Library/Application Support/StudioDrive-AI"; print -r -- "$GOOD" > "$HOME/Library/Application Support/StudioDrive-AI/python-path"
  echo "\nSiteyi yenileyin: Bilgisayarlar → AI PC → StudioAI açılmalı."
fi
read "?Kapatmak için Return "

#!/bin/zsh
# StudioDrive bekçisi: AI ajanı 2 dakikadır çalışmıyorsa gözetmeni (StudioDrive Arka Plan uygulaması) yeniden başlatır.
# launchd her 60 sn'de bir çalıştırır; StudioAI'e dokunmaz (Tam Disk Erişimi gerekmez). Kayıt: ~/Library/Logs/StudioDrive-Bekci.log
# Kaldırmak: launchctl bootout gui/$(id -u)/org.studiodrive.studiodrive-bekci
set -u
U=$(id -u); SUP="$HOME/Library/Application Support/StudioDrive-AI"; LA="$HOME/Library/LaunchAgents"; LABEL=org.studiodrive.studiodrive-bekci
mkdir -p "$SUP" "$LA"
cat > "$SUP/bekci.sh" <<'SH'
#!/bin/zsh
S=/tmp/sd-bekci.count; LOG="$HOME/Library/Logs/StudioDrive-Bekci.log"
if pgrep -f ai_agent.py >/dev/null; then echo 0 > $S; exit 0; fi
n=$(( $(cat $S 2>/dev/null || echo 0) + 1 )); echo $n > $S
(( n < 2 )) && exit 0
echo "$(date '+%Y-%m-%d %H:%M:%S') ajan $n dakikadır yok → gözetmen yeniden başlatılıyor" >> "$LOG"
rm -f /tmp/sd-arkaplan.pid
pkill -f "arka-plan.sh"; pkill -f "pc_share_agent.py"
pkill -f "StudioDrive Arka Plan.app/Contents/MacOS/applet"
sleep 8
pgrep -f "arka-plan.sh" >/dev/null || launchctl kickstart -k "gui/$(id -u)/org.studiodrive.studiodrive-arkaplan"
sleep 20
echo "$(date '+%Y-%m-%d %H:%M:%S') sonuç: gözetmen $(pgrep -f arka-plan.sh | wc -l | tr -d ' ') süreç, ajan $(pgrep -f ai_agent.py | wc -l | tr -d ' ')" >> "$LOG"
echo 0 > $S
SH
chmod 755 "$SUP/bekci.sh"
cat > "$LA/$LABEL.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/zsh</string><string>$SUP/bekci.sh</string></array>
  <key>StartInterval</key><integer>60</integer>
  <key>RunAtLoad</key><true/>
</dict></plist>
PL
launchctl bootout "gui/$U/$LABEL" 2>/dev/null
launchctl bootstrap "gui/$U" "$LA/$LABEL.plist" && echo "✓ Bekçi kuruldu ($LABEL, 60 sn'de bir)."
launchctl print "gui/$U/$LABEL" 2>/dev/null | grep -E "state|run interval" | head -3

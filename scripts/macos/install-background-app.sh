#!/bin/zsh
# StudioDrive · “StudioDrive Arka Plan” uygulaması.
# macOS, launchd'nin doğrudan başlattığı Python'a Tam Disk Erişimi uygulamıyor (harici disk StudioAI → "Operation not permitted").
# Çözüm: ajanları bir uygulamanın içinden başlatmak. İzin bir kez bu uygulamaya verilir; başlattığı her süreç
# (AI ajanı, Bilgisayarlar paylaşım ajanı, ComfyUI) aynı izni kullanır.
# Tekrar çalıştırmak güvenlidir. Kaldırmak: launchctl bootout gui/$(id -u)/org.studiodrive.studiodrive-arkaplan
set -u
U=$(id -u)
SUP="$HOME/Library/Application Support/StudioDrive-AI"
APP="$HOME/Applications/StudioDrive Arka Plan.app"
LA="$HOME/Library/LaunchAgents"
LABEL=org.studiodrive.studiodrive-arkaplan
LOGS="$HOME/Library/Logs"
mkdir -p "$SUP" "$HOME/Applications" "$LA" "$LOGS"

# 1) Gözetmen: her hizmeti ayrı döngüde çalıştırır, çökerse 5 sn sonra yeniden başlatır.
cat > "$SUP/arka-plan.sh" <<'SH'
#!/bin/zsh
SUP="$HOME/Library/Application Support/StudioDrive-AI"; PCD="$HOME/Library/Application Support/StudioDrive-PC"; LOGS="$HOME/Library/Logs"
PY=/usr/bin/python3
# Tek gözetmen: ikinci bir kopya açılırsa hizmet başlatmaz, birincisi bitene kadar bekler (eskiden iki kopya
# 5 sn'de bir "başka ajan çalışıyor" diye kapanan boş süreçler üretiyordu).
LOCK=/tmp/sd-arkaplan.pid
while [[ -f $LOCK ]] && [[ "$(cat $LOCK 2>/dev/null)" != "$$" ]] && pgrep -f "arka-plan.sh" | grep -qx "$(cat $LOCK 2>/dev/null)"; do sleep 60; done
echo $$ > $LOCK
/usr/bin/python3 -c 'import os
try: os.listdir("/Volumes/StudioAI/AI"); r="OK"
except Exception as e: r="HATA "+repr(e)
open("/tmp/sd-arkaplan.txt","w").write(r)' 2>/dev/null
loop() { while true; do "$@"; sleep 5; done; }
[[ -f "$SUP/ai_agent.py" ]] && loop "$PY" "$SUP/ai_agent.py" >> "$LOGS/StudioDrive-AI.log" 2>&1 &
[[ -f "$PCD/pc_share_agent.py" ]] && loop "$PY" "$PCD/pc_share_agent.py" run >> "$LOGS/StudioDrive-PC.log" 2>&1 &
# ComfyUI: başka bir kopya zaten 8188'de yanıt veriyorsa ikinci kopya başlatılmaz.
if [[ -f "$SUP/comfyui-service.sh" ]]; then
  ( while true; do /usr/bin/curl -fsS -m 3 http://127.0.0.1:8188/system_stats >/dev/null 2>&1 || /bin/zsh "$SUP/comfyui-service.sh"; sleep 10; done ) >> "$LOGS/org.studiodrive.studiodrive-comfyui.log" 2>&1 &
fi
wait
SH
chmod 755 "$SUP/arka-plan.sh"

# 2) Uygulama (AppleScript applet, Dock'ta görünmez).
rm -rf "$APP"
/usr/bin/osacompile -o "$APP" -e 'do shell script "/bin/zsh \"$HOME/Library/Application Support/StudioDrive-AI/arka-plan.sh\" >/dev/null 2>&1"' || { echo "Uygulama oluşturulamadı."; exit 1; }
/usr/libexec/PlistBuddy -c "Add :LSUIElement bool true" "$APP/Contents/Info.plist" 2>/dev/null || /usr/libexec/PlistBuddy -c "Set :LSUIElement true" "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier org.studiodrive.studiodrive-arkaplan" "$APP/Contents/Info.plist" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Add :CFBundleIdentifier string org.studiodrive.studiodrive-arkaplan" "$APP/Contents/Info.plist"
/usr/bin/codesign --force --deep -s - "$APP" 2>/dev/null
echo "✓ Uygulama: $APP"

# 3) Eski ayrı hizmetleri durdur (gözetmen hepsini çalıştıracak); plist'ler .eski olarak saklanır.
for L in studiodrive-ai studiodrive-pc studiodrive-comfyui; do
  launchctl bootout "gui/$U/org.studiodrive.$L" 2>/dev/null
  [[ -f "$LA/org.studiodrive.$L.plist" ]] && mv -f "$LA/org.studiodrive.$L.plist" "$LA/org.studiodrive.$L.plist.eski"
done
pkill -f "ai_agent.py" 2>/dev/null; pkill -f "pc_share_agent.py" 2>/dev/null; sleep 1

# 4) Oturum açılınca uygulamayı başlatan LaunchAgent (open → izin uygulamaya bağlanır).
cat > "$LA/$LABEL.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/usr/bin/open</string><string>-W</string><string>-g</string><string>-j</string><string>$APP</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>20</integer>
  <key>ProcessType</key><string>Interactive</string>
</dict></plist>
PL
touch "$SUP/arka-plan-kurulu"
echo "✓ Oturum açılışında otomatik başlatma kuruldu."

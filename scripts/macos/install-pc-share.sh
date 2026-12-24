#!/bin/zsh
# StudioDrive “Bilgisayarlar” paylaşım ajanını bu Mac'e (AI PC) kurar ya da günceller.
# Sitede: Diğer araçlar → Bilgisayar bağla → ad verip anahtar üretin; bu betik anahtarı sorar (Keychain'e kaydeder).
# Sonra paylaşmak istediğiniz diskleri / klasörleri seçersiniz. Port açılmaz; ajan yalnız dışarı HTTPS bağlantısı kurar.
# Sonradan paylaşım eklemek / kaldırmak için:  zsh scripts/macos/pc-share.sh add|remove|list|disks
set -eu
HERE="${0:A:h}"
SRC="$HERE/../../pc_share_agent.py"
DIR="$HOME/Library/Application Support/StudioDrive-PC"
LABEL="org.studiodrive.studiodrive-pc"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/StudioDrive-PC.log"
PY=/usr/bin/python3

[[ -f "$SRC" ]] || { echo "pc_share_agent.py bulunamadı: $SRC"; exit 1; }
mkdir -p "$DIR" "$HOME/Library/LaunchAgents"
install -m 600 "$SRC" "$DIR/pc_share_agent.py"
A=("$PY" "$DIR/pc_share_agent.py")

if ! /usr/bin/security find-generic-password -s StudioDrive-PC -a agent >/dev/null 2>&1; then
  echo "== Eşleştirme =="; "${A[@]}" pair
else
  echo "✓ Bu Mac zaten eşleştirilmiş (yeniden eşleştirmek için: ${A[*]} pair)"
fi

echo "\n== Paylaşımlar =="; "${A[@]}" list
echo "\nTakılı diskler:"; "${A[@]}" disks
echo "\nPaylaşmak istediğiniz disk ya da klasör yolunu yazın (örn. /Volumes/StudioAI ya da /Volumes/Harici Disk — Finder’dan diski Terminal’e sürükleyip bırakabilirsiniz). Bitirmek için boş bırakıp Enter."
while true; do
  read "P?Yol: " || break
  [[ -z "$P" ]] && break
  P="${P%% }"; P="${P%/}"; P="${P#\'}"; P="${P%\'}"; P="${P//\\ / }"   # Finder'dan sürüklenen yol: sondaki boşluk, tırnak, "\ " kaçışları
  read "N?Sitede görünecek ad (boş = klasör adı): "
  if [[ -n "$N" ]]; then "${A[@]}" add "$P" "$N" || true; else "${A[@]}" add "$P" || true; fi
done

if [[ -f "$HOME/Library/Application Support/StudioDrive-AI/arka-plan-kurulu" ]]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null; pkill -f pc_share_agent.py 2>/dev/null
  echo "\nKuruldu: paylaşım ajanı “StudioDrive Arka Plan” uygulamasının içinde birkaç saniyede yeniden başlar."; exit 0
fi
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$PY</string><string>$DIR/pc_share_agent.py</string><string>run</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
PL
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
sleep 3
echo "\nKuruldu: ajan arka planda çalışıyor, Mac açılınca kendiliğinden başlar. Günlük: $LOG"
tail -n 3 "$LOG" 2>/dev/null || true
echo "\nÖnemli: harici diskleri okuyabilmesi için Sistem Ayarları → Gizlilik ve Güvenlik → Tam Disk Erişimi'ne"
echo "  Python.app ekleyin: StudioAI/AI/StudioDrive-Disk-Izni.command (python3.9 değil, onun içindeki Resources/Python.app) ."

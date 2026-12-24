#!/bin/zsh
# StudioDrive AI ajanını bu Mac'e kurar: anahtarı Keychain'e yazar ve oturum
# açıldığında otomatik başlayan bir LaunchAgent oluşturur. Port açılmaz.
set -euo pipefail
HERE="${0:A:h}"
SRC="$HERE/../../ai_agent.py"
DIR="$HOME/Library/Application Support/StudioDrive-AI"
LABEL="org.studiodrive.studiodrive-ai"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/StudioDrive-AI.log"

[[ -f "$SRC" ]] || { echo "ai_agent.py bulunamadı: $SRC"; exit 1; }
/usr/bin/python3 -c 'import sys; assert sys.version_info >= (3,9)' || { echo "Python 3.9+ gerekli"; exit 1; }
curl -fsS http://127.0.0.1:11434/api/tags >/dev/null || echo "Uyarı: Ollama şu anda yanıt vermiyor; ajan Ollama açılınca modelleri yayınlar."

echo "StudioDrive > AI Studio > 'Bilgisayar eşleştir' ile aldığınız anahtarı yapıştırın:"
read -rs "KEY?Anahtar: "; echo
[[ "$KEY" =~ ^[a-f0-9]{64}$ ]] || { echo "Anahtar biçimi geçersiz (64 karakter hex bekleniyor)."; exit 1; }
/usr/bin/security add-generic-password -U -s StudioDrive-AI -a agent -w "$KEY" -T /usr/bin/security >/dev/null
unset KEY
echo "Anahtar Keychain'e kaydedildi."

mkdir -p "$DIR" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
chmod 700 "$DIR"
install -m 600 "$SRC" "$DIR/ai_agent.py"
# Ses, altyazı ve arka plan silme araçları ajanın yanında durur (ayrı Python ortamlarında çalışır).
[[ -f "$HERE/../../studio_tools.py" ]] && install -m 600 "$HERE/../../studio_tools.py" "$DIR/studio_tools.py"

if [[ ! -f "$DIR/config.json" ]]; then
  # Varsayılan: şu an kurulu olan tüm modeller. Listeyi daraltmak için dosyayı düzenleyin.
  /usr/bin/python3 - "$DIR/config.json" <<'PY'
import json, sys, urllib.request
try:
    models = sorted(m['name'] for m in json.load(urllib.request.urlopen('http://127.0.0.1:11434/api/tags', timeout=5))['models'])
except Exception:
    models = []
json.dump({'server': os.environ.get('STUDIODRIVE_SERVER', 'https://drive.example.com'), 'models': models}, open(sys.argv[1], 'w'), indent=2)
print('Yayınlanacak modeller:', ', '.join(models) or '(Ollama kapalı — config.json içine elle ekleyin)')
PY
  chmod 600 "$DIR/config.json"
fi

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/usr/bin/python3</string><string>$DIR/ai_agent.py</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
EOF

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Kuruldu. Ajan arka planda çalışıyor. Günlük: $LOG"
echo "Not: Mac uyku moduna geçerse AI Studio çevrimdışı görünür (Sistem Ayarları > Pil/Enerji ile uykuyu kapatın)."

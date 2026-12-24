#!/bin/zsh
# AI PC “hep açık” ayarları — bir kez çalıştırın (tekrar çalıştırmak güvenlidir).
#  • Oturum açılınca Ollama, ComfyUI, StudioDrive AI ajanı ve disk paylaşımı kendiliğinden başlar; çökerse yeniden başlar.
#  • Bekçi (2 dakikada bir): Ollama yanıt vermiyorsa yeniden açar; StudioAI sonradan bağlanırsa ComfyUI'yi başlatır.
#  • Mac uyumaz, elektrik gelince kendiliğinden açılır, ağdan uyandırılabilir (yönetici parolası bir kez sorulur).
#  • Ollama sohbet modelleri: Türkçe Çevirmen (turkce-cevirmen) ve Kod Asistanı (kod-asistani) oluşturulur.
# Kullanım: zsh scripts/macos/install-autostart.sh [--no-power] [--no-models]
set -u
BASE=/Volumes/StudioAI/AI
SUP="$HOME/Library/Application Support/StudioDrive-AI"
LA="$HOME/Library/LaunchAgents"
LOGS="$HOME/Library/Logs"
UIDN=$(id -u)
POWER=1; MODELS=1
for a in "$@"; do case "$a" in --no-power) POWER=0 ;; --no-models) MODELS=0 ;; esac; done
mkdir -p "$SUP" "$LA" "$LOGS"

plist() {  # plist <label> <program-args...>  (KeepAlive ve RunAtLoad açık)
  local label="$1"; shift
  local args=""; for x in "$@"; do args+="<string>${x}</string>"; done
  cat > "$LA/$label.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key><array>$args</array>
  <key>RunAtLoad</key><true/>
  ${KEEP:-<key>KeepAlive</key><true/>}
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ProcessType</key><string>Interactive</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>StandardOutPath</key><string>$LOGS/$label.log</string>
  <key>StandardErrorPath</key><string>$LOGS/$label.log</string>
</dict></plist>
PL
  launchctl bootout "gui/$UIDN/$label" 2>/dev/null || true
  launchctl bootstrap "gui/$UIDN" "$LA/$label.plist" && print "✓ $label"
}

print "\n== 1/4 ComfyUI hizmeti (açılışta başlar, çökerse yeniden başlar) =="
cat > "$SUP/comfyui-service.sh" <<'SH'
#!/bin/zsh
# StudioAI bağlanana kadar bekler (en çok 20 dk), sonra ComfyUI'yi bu süreç olarak çalıştırır (launchd izler).
for i in {1..600}; do [[ -x /Volumes/StudioAI/AI/ComfyUI/.venv/bin/python ]] && break; sleep 2; done
cd /Volumes/StudioAI/AI/ComfyUI || exit 1
exec .venv/bin/python main.py --listen 127.0.0.1 --port 8188 --use-pytorch-cross-attention
SH
chmod 700 "$SUP/comfyui-service.sh"
# Elle açılmış ComfyUI kopyası varsa kapat (aynı port iki kez açılamaz).
pkill -f "main.py --listen 127.0.0.1 --port 8188" 2>/dev/null; sleep 2
plist org.studiodrive.studiodrive-comfyui /bin/zsh "$SUP/comfyui-service.sh"

print "\n== 2/4 Bekçi: Ollama ve diğer hizmetler (2 dakikada bir denetim) =="
cat > "$SUP/watchdog.sh" <<'SH'
#!/bin/zsh
# Ollama yanıt vermiyorsa uygulamayı arka planda açar; StudioDrive hizmetleri durmuşsa yeniden başlatır.
curl -fsS -m 5 http://127.0.0.1:11434/api/version >/dev/null 2>&1 || open -g -a Ollama
for L in org.studiodrive.studiodrive-ai org.studiodrive.studiodrive-comfyui org.studiodrive.studiodrive-pc; do
  launchctl print "gui/$(id -u)/$L" >/dev/null 2>&1 || continue
  launchctl print "gui/$(id -u)/$L" 2>/dev/null | grep -q "state = running" || launchctl kickstart "gui/$(id -u)/$L" 2>/dev/null
done
SH
chmod 700 "$SUP/watchdog.sh"
KEEP='<key>StartInterval</key><integer>120</integer>'
plist org.studiodrive.studiodrive-watchdog /bin/zsh "$SUP/watchdog.sh"
unset KEEP
open -g -a Ollama 2>/dev/null || print "! Ollama uygulaması bulunamadı (/Applications/Ollama.app)."

print "\n== 3/4 Sohbet modelleri (Ollama) =="
if (( MODELS )); then
  for i in {1..30}; do curl -fsS http://127.0.0.1:11434/api/version >/dev/null 2>&1 && break; sleep 1; done
  has() { ollama list 2>/dev/null | awk '{print $1}' | grep -qx "$1"; }
  if command -v ollama >/dev/null 2>&1; then
    has qwen2.5:3b || ollama pull qwen2.5:3b
    if has turkce-cevirmen:latest; then print "✓ turkce-cevirmen var"
    elif [[ -f "$BASE/Translator-Modelfile" ]]; then ollama create turkce-cevirmen -f "$BASE/Translator-Modelfile" && print "✓ turkce-cevirmen oluşturuldu"; fi
    if has kod-asistani:latest; then print "✓ kod-asistani var"
    elif [[ -f "$BASE/Modelfile" ]]; then
      has qwen3-coder:30b || ollama pull qwen3-coder:30b
      ollama create kod-asistani -f "$BASE/Modelfile" && print "✓ kod-asistani oluşturuldu"
    fi
    ollama list
  else
    print "! ollama komutu bulunamadı; Ollama uygulamasını bir kez açıp tekrar deneyin."
  fi
else print "Atlandı (--no-models)."; fi

print "\n== 4/4 Güç ayarları: uyku kapalı, elektrik gelince aç, ağdan uyandır =="
if (( POWER )); then
  print "Mac yönetici parolanız istenecek (yazarken görünmez):"
  sudo pmset -a sleep 0 disksleep 0 standby 0 powernap 0 autorestart 1 womp 1 tcpkeepalive 1 displaysleep 20 \
    && print "✓ Güç ayarları uygulandı (ekran 20 dk sonra kararır, bilgisayar uyumaz)." || print "! Güç ayarları uygulanamadı."
  pmset -g | grep -E " sleep| disksleep|autorestart|womp|displaysleep" || true
else print "Atlandı (--no-power)."; fi

print "\n== Durum =="
sleep 5
curl -fsS -m 5 http://127.0.0.1:11434/api/version >/dev/null 2>&1 && print "✓ Ollama çalışıyor" || print "… Ollama açılıyor"
for i in {1..60}; do curl -fsS -m 3 http://127.0.0.1:8188/system_stats >/dev/null 2>&1 && break; sleep 2; done
curl -fsS -m 3 http://127.0.0.1:8188/system_stats >/dev/null 2>&1 && print "✓ ComfyUI çalışıyor" || print "! ComfyUI açılmadı: $LOGS/org.studiodrive.studiodrive-comfyui.log"
for L in studiodrive-ai studiodrive-pc; do
  launchctl print "gui/$UIDN/org.studiodrive.$L" >/dev/null 2>&1 && print "✓ $L hizmeti kayıtlı" || print "– $L kurulu değil"
done
print "\nSon adım (bir kez, elle): Sistem Ayarları → Kullanıcılar ve Gruplar → “Otomatik olarak oturum aç” → bu kullanıcı."
print "Böylece elektrik kesilip Mac yeniden açıldığında oturum kendiliğinden açılır ve tüm hizmetler başlar."
print "(FileVault açıksa otomatik oturum kullanılamaz; o durumda açılışta parolayı bir kez girmeniz yeterli.)"

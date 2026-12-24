#!/bin/zsh
# Kurulu StudioDrive AI ajanını bu klasördeki yeni ai_agent.py ile günceller ve yeniden başlatır.
# Anahtar (Keychain) ve config.json korunur; yeniden eşleştirme gerekmez.
set -euo pipefail
HERE="${0:A:h}"
SRC="$HERE/../../ai_agent.py"
DIR="$HOME/Library/Application Support/StudioDrive-AI"
LABEL="org.studiodrive.studiodrive-ai"
LOG="$HOME/Library/Logs/StudioDrive-AI.log"

[[ -f "$SRC" ]] || { echo "ai_agent.py bulunamadı: $SRC"; exit 1; }
[[ -f "$DIR/ai_agent.py" ]] || { echo "Ajan kurulu değil. Önce: zsh scripts/macos/install-ai-agent.sh"; exit 1; }
/usr/bin/python3 -c "import ast,sys; ast.parse(open(sys.argv[1]).read())" "$SRC" || { echo "Yeni ajan dosyası bozuk, güncelleme yapılmadı."; exit 1; }

# Üretim sürüyorsa bitmesini bekle (en çok 40 dk): ajanı iş ortasında kapatmak üretimi yarıda keser.
if [[ -f "$DIR/busy" ]]; then
  echo "AI PC şu an üretim yapıyor; bitince güncellenecek…"
  for i in {1..480}; do [[ -f "$DIR/busy" ]] || break; sleep 5; done
  [[ -f "$DIR/busy" ]] && echo "40 dk geçti, yine de güncelleniyor."
fi
cp "$DIR/ai_agent.py" "$DIR/ai_agent.prev.py"
install -m 600 "$SRC" "$DIR/ai_agent.py"
# Ses, altyazı ve arka plan silme araçları ajanın yanında durur (ayrı Python ortamlarında çalışır).
[[ -f "$HERE/../../studio_tools.py" ]] && install -m 600 "$HERE/../../studio_tools.py" "$DIR/studio_tools.py"
for extra in tr_norm.py model_watch.py topview_mcp.py; do [[ -f "$HERE/../../$extra" ]] && install -m 600 "$HERE/../../$extra" "$DIR/$extra"; done
# Eski kurulumlardan ya da Terminal'den başlatılmış başıboş ajan kopyalarını kapat; yalnız launchd hizmeti kalsın.
for OLD in $(launchctl list | awk '{print $3}' | grep -iE 'studiodrive|ai[-_.]?agent' | grep -v 'org.studiodrive' || true); do
  echo "Eski ajan hizmeti durduruluyor: $OLD"; launchctl bootout "gui/$(id -u)/$OLD" 2>/dev/null || launchctl remove "$OLD" 2>/dev/null || true
done
OTHERS=$(pgrep -f "ai_agent.py" || true)
if [[ -n "$OTHERS" ]]; then echo "Çalışan ajan kopyaları kapatılıyor: $(echo $OTHERS | tr '\n' ' ')"; pkill -f "ai_agent.py" || true; sleep 2; fi
if [[ -f "$DIR/arka-plan-kurulu" ]]; then
  # “StudioDrive Arka Plan” uygulaması ajanı kendi içinde çalıştırır; kapatılan ajanı 5 sn içinde yeni dosyayla başlatır.
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  # kickstart YAPMA: gözetmen döngüsü ajanı zaten 5 sn'de yeniden başlatır; kickstart ikinci bir gözetmen açıp
  # her 5 sn'de "başka ajan çalışıyor" diye kapanan boş kopyalar üretiyordu (2.13.1).
  sleep 8
else
  launchctl kickstart -k "gui/$(id -u)/$LABEL"
  sleep 4
fi
echo "Ajan güncellendi: $(grep -m1 "^VERSION" "$DIR/ai_agent.py")"
echo "Çalışan ajan sayısı: $(pgrep -f ai_agent.py | wc -l | tr -d " ") (1 olmalı)"
tail -n 5 "$LOG" || true
echo "Geri almak için: cp \"$DIR/ai_agent.prev.py\" \"$DIR/ai_agent.py\" && launchctl kickstart -k gui/$(id -u)/$LABEL"

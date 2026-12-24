#!/bin/zsh
# StudioDrive 2.11 — AI PC tek tık kurulum / güncelleme. Finder'da çift tıklayın.
# Sıra: modeller ve araçlar → ComfyUI yeniden başlatma → AI ajanı → (isteğe bağlı) disk paylaşımı.
# Her adımın çıktısı /Volumes/StudioAI/AI/logs/studiodrive-kurulum.log dosyasına da yazılır.
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
HERE="${0:A:h}"
REPO="${HERE:h:h}"
[[ -f "$REPO/ai_agent.py" ]] || REPO=/Volumes/StudioAI/AI/StudioDrive
BASE=/Volumes/StudioAI/AI
LOG="$BASE/logs/studiodrive-kurulum.log"
mkdir -p "$BASE/logs"
exec > >(tee -a "$LOG") 2>&1
adim() { print "\n\033[1;36m━━ $1 ━━\033[0m  ($(date '+%H:%M:%S'))"; }
print "StudioDrive kurulumu başladı: $(date '+%d.%m.%Y %H:%M') · kaynak: $REPO"
[[ -d /Volumes/StudioAI/AI/ComfyUI ]] || { print "StudioAI diski bağlı değil."; read '?Kapatmak için Enter: '; exit 1; }
cd "$REPO" || exit 1

adim "1/5 Modeller ve araçlar (uzun sürer; yarıda kalırsa yeniden çalıştırın, kaldığı yerden devam eder)"
zsh scripts/macos/install-ai-models.sh --remove-flux || print "! Model kurulumunda hata oldu; kayıt dosyasına bakın, betiği yeniden çalıştırmak güvenlidir."

adim "2/5 ComfyUI yeniden başlatılıyor (yeni modeller ve düğümler görünsün)"
if launchctl print "gui/$(id -u)/org.studiodrive.studiodrive-comfyui" >/dev/null 2>&1; then
  launchctl kickstart -k "gui/$(id -u)/org.studiodrive.studiodrive-comfyui"
else
  pkill -f "main.py --listen 127.0.0.1 --port 8188" 2>/dev/null; sleep 3
  (cd "$BASE/ComfyUI" && nohup .venv/bin/python main.py --listen 127.0.0.1 --port 8188 --use-pytorch-cross-attention > "$BASE/logs/comfyui.log" 2>&1 < /dev/null &)
fi
for i in {1..180}; do curl -fsS http://127.0.0.1:8188/system_stats >/dev/null 2>&1 && { print "✓ ComfyUI çalışıyor."; break; }; sleep 1; done
curl -fsS http://127.0.0.1:8188/system_stats >/dev/null 2>&1 || print "! ComfyUI açılmadı: $BASE/logs/comfyui.log"
grep -iE "import failed|error loading|cannot import" "$BASE/logs/comfyui.log" 2>/dev/null | tail -5

adim "3/5 AI ajanı"
if [[ -f "$HOME/Library/Application Support/StudioDrive-AI/ai_agent.py" ]]; then
  zsh scripts/macos/update-ai-agent.sh || print "! Ajan güncellenemedi."
else
  print "Ajan bu AI PC'de kurulu değil. Sitede AI Studio → yönetici paneli → “AI PC'yi eşleştir” ile anahtar alın; şimdi kurulsun mu?"
  read "K?Kurulsun mu? (e/H) "; [[ "$K" == [eEyY]* ]] && zsh scripts/macos/install-ai-agent.sh
fi

adim "4/5 Diskleri sitede paylaş (Bilgisayarlar)"
print "Sitede: Diğer araçlar → Bilgisayar bağla → ad “AI PC” → Anahtar üret. Takılı diskler:"
ls /Volumes
read "P?Disk paylaşımını şimdi kuralım mı? (e/H) "
[[ "$P" == [eEyY]* ]] && zsh scripts/macos/install-pc-share.sh

adim "5/5 Hep açık: açılışta otomatik başlatma, uyku kapalı, sohbet modelleri"
zsh scripts/macos/install-autostart.sh

print "\n\033[1;32mBitti.\033[0m Kayıt: $LOG"
read '?Kapatmak için Enter: '

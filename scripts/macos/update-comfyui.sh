#!/bin/zsh
# ComfyUI'yi verilen sürüm etiketine (ya da en yeni etikete) günceller; bozulursa ESKİ commit'e geri döner.
# Kullanım: zsh update-comfyui.sh [v0.46.0]
# Adımlar: üretim bitene kadar bekle → düğüm listesini kaydet → git fetch + checkout → requirements → yeniden başlat →
#          sağlık denetimi (system_stats + önceki düğümlerin hepsi duruyor mu) → olmazsa geri al → model_watch --accept.
C=/Volumes/StudioAI/AI/ComfyUI; AG="$HOME/Library/Application Support/StudioDrive-AI"; U=http://127.0.0.1:8188
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
TAG="$1"
cd "$C" || { echo "SONUÇ: HATA ComfyUI klasörü yok"; exit 1; }
nodes() { /usr/bin/curl -fsS -m 60 "$U/object_info" | /usr/bin/python3 -c "import json,sys; print('\n'.join(sorted(json.load(sys.stdin).keys())))"; }
restart() { for p in $(/usr/sbin/lsof -ti tcp:8188 2>/dev/null); do kill "$p" 2>/dev/null; done; sleep 3
  for i in {1..60}; do /usr/bin/curl -fsS -m 3 "$U/system_stats" >/dev/null 2>&1 && return 0; sleep 5; done; return 1; }
if [[ -f "$AG/busy" ]]; then echo "Üretim sürüyor, bitmesi bekleniyor…"; for i in {1..360}; do [[ -f "$AG/busy" ]] || break; sleep 5; done; fi
[[ -f "$AG/busy" ]] && { echo "SONUÇ: ERTELENDİ (30 dk'dır üretim sürüyor)"; exit 2; }
OLD=$(git rev-parse HEAD); OLDV=$(grep -o '"[0-9.]*"' comfyui_version.py | tr -d '"')
echo "eski: $OLDV ($OLD)"
nodes > /tmp/comfy-nodes-once.txt 2>/dev/null; N0=$(wc -l < /tmp/comfy-nodes-once.txt | tr -d ' '); echo "önceki düğüm sayısı: $N0"
[[ "$N0" -lt 100 ]] && { echo "SONUÇ: HATA ComfyUI şu an yanıt vermiyor; güncelleme başlatılmadı"; exit 1; }
if [[ -z "$TAG" ]]; then TAG=$(git ls-remote --tags --refs origin 'v*' | awk -F/ '{print $3}' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -t. -k1.2,1n -k2,2n -k3,3n | tail -1); fi
[[ "$TAG" =~ '^v[0-9]+\.[0-9]+\.[0-9]+$' ]] || { echo "SONUÇ: HATA geçersiz etiket: $TAG"; exit 1; }
echo "hedef: $TAG"
git fetch --depth 1 origin tag "$TAG" 2>&1 | tail -2 || { echo "SONUÇ: HATA etiket indirilemedi"; exit 1; }
git checkout -q "$TAG" 2>&1 | tail -3; NEW=$(git rev-parse HEAD)
[[ "$NEW" == "$OLD" ]] && echo "zaten bu sürümde"
[[ "$(git describe --tags --exact-match 2>/dev/null)" == "$TAG" ]] || { echo "SONUÇ: HATA etikete geçilemedi"; git checkout -q "$OLD"; exit 1; }
back() { echo "GERİ ALINIYOR → $OLD"; git checkout -q "$OLD"; uv pip install -q --python .venv/bin/python -r requirements.txt 2>&1 | tail -2; restart && echo "eski sürüm çalışıyor" || echo "ESKİ SÜRÜM DE BAŞLAMADI — elle bakılmalı"; }
uv pip install --python .venv/bin/python -r requirements.txt 2>&1 | tail -4
if [[ ${pipestatus[1]} -ne 0 ]]; then back; echo "SONUÇ: HATA gereksinimler kurulamadı, geri alındı"; exit 1; fi
if ! restart; then echo "yeni sürüm 5 dk içinde başlamadı"; tail -15 "$C/comfyui.log" 2>/dev/null | cut -c1-200; back; echo "SONUÇ: HATA başlamadı, geri alındı"; exit 1; fi
sleep 5; nodes > /tmp/comfy-nodes-sonra.txt 2>/dev/null; N1=$(wc -l < /tmp/comfy-nodes-sonra.txt | tr -d ' ')
MISS=$(comm -23 /tmp/comfy-nodes-once.txt /tmp/comfy-nodes-sonra.txt)
echo "yeni düğüm sayısı: $N1"
# Yalnız ajanın kullandığı düğümler önemlidir (ComfyUI kendi bulut/örnek düğümlerini kaldırabilir).
USED=""; for n in ${(f)MISS}; do grep -q "'$n'" "$AG/ai_agent.py" 2>/dev/null && USED="$USED $n"; done
[[ -n "$MISS" ]] && { echo "kaldırılan düğümler (ajan kullanmıyorsa sorun değil):"; echo "$MISS" | tr '\n' ' '; echo; }
if [[ -n "$USED" ]]; then echo "AJANIN KULLANDIĞI KAYIP DÜĞÜMLER:$USED"
  echo "--- ComfyUI kaydı (ilgili satırlar)"; L="$HOME/Library/Logs/org.studiodrive.studiodrive-comfyui.log"
  tail -400 "$L" 2>/dev/null | grep -n -i -A14 "IMPORT FAILED\|Cannot import\|Traceback\|Subpack\|ultralytics" | tail -70 | cut -c1-230
  back; echo "SONUÇ: HATA ajanın kullandığı düğümler kayboldu, geri alındı"; exit 1; fi
NEWV=$(grep -o '"[0-9.]*"' comfyui_version.py | tr -d '"')
[[ -f "$AG/model_watch.py" ]] && (cd "$AG" && /usr/bin/python3 model_watch.py --accept ComfyUI)
echo "SONUÇ: TAMAM $OLDV → $NEWV ($TAG) · düğüm $N0 → $N1 · geri almak için: cd $C && git checkout $OLD"

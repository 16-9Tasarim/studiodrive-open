#!/bin/zsh
# StudioDrive · AI PC ses/görüntü araçlarını onarır (hızlı, büyük indirme yok):
#  • ffmpeg (Homebrew'suz, imageio-ffmpeg) → Tools/bin/ffmpeg: m4a ses, video küçük resimleri
#  • Chatterbox doğal ses / klon: eksik pkg_resources (setuptools<81) — "PerthImplicitWatermarker" hatası
set -u
TOOLS="${STUDIO_TOOLS:-/Volumes/StudioAI/AI/Tools}"
[[ -d "$TOOLS" ]] || { echo "Araç klasörü yok: $TOOLS (önce install-ai-models.sh)"; exit 1; }
if [[ -x "$TOOLS/venv/bin/pip" ]]; then
  "$TOOLS/venv/bin/pip" install -q --upgrade imageio-ffmpeg && {
    FFX="$("$TOOLS/venv/bin/python" -c 'import imageio_ffmpeg as i; print(i.get_ffmpeg_exe())')"
    mkdir -p "$TOOLS/bin" && ln -sf "$FFX" "$TOOLS/bin/ffmpeg" && echo "✓ ffmpeg hazır: $TOOLS/bin/ffmpeg"
  } || echo "! ffmpeg kurulamadı."
else
  echo "! $TOOLS/venv yok; ffmpeg atlandı."
fi
if [[ -x "$TOOLS/chatterbox/bin/pip" ]]; then
  "$TOOLS/chatterbox/bin/pip" install -q "setuptools<81" && echo "✓ Chatterbox bağımlılığı düzeltildi."
  echo "Chatterbox modeli deneniyor / indiriliyor (~3 GB, ilk sefer birkaç dakika)…"
  if "$TOOLS/chatterbox/bin/python" -c "from chatterbox.mtl_tts import ChatterboxMultilingualTTS as M; M.from_pretrained(device='cpu')" >/dev/null 2>&1; then
    echo "✓ Chatterbox (doğal ses · klon) çalışıyor."
  else
    echo "! Chatterbox hâlâ açılmıyor; Piper seslendirme çalışmaya devam eder."
  fi
else
  echo "! Chatterbox ortamı yok; atlandı."
fi

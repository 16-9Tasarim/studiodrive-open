#!/bin/zsh
# StudioDrive AI Studio model kurulumu (Apple Silicon Mac).
# AI PC'nin belleğine göre görsel, video ve yardımcı dil modellerini ComfyUI / Ollama'ya indirir.
# Var olan dosyaları yeniden indirmez, yarım kalan indirmeleri kaldığı yerden sürdürür.
# Yalnız --remove-flux verilirse (ve onaylanırsa) eski FLUX.2 Klein dosyalarını siler.
# 2.10: SeedVR2 büyütme, büyük Gemma sohbet modeli, ses (Piper / Chatterbox), altyazı (Whisper), arka plan silme (BiRefNet).
# Kullanım:  zsh scripts/macos/install-ai-models.sh [--remove-flux] [--flf] [--no-voice] [--no-big-llm] [--dry-run]
set -eu  # pipefail kapalı: "ls | grep" kontrolleri eksik klasörde yanlış sonuç vermesin

COMFY="${COMFY_DIR:-/Volumes/StudioAI/AI/ComfyUI}"
M="$COMFY/models"
DRY=0; WANT_FLF=0; REMOVE_FLUX=0; WANT_VOICE=1; WANT_BIG=1
for a in "$@"; do
  case "$a" in
    --dry-run) DRY=1 ;;
    --remove-flux) REMOVE_FLUX=1 ;;
    --flf) WANT_FLF=1 ;;
    --voice) WANT_VOICE=1 ;;
    --no-voice) WANT_VOICE=0 ;;
    --no-big-llm) WANT_BIG=0 ;;
    *) echo "Bilinmeyen seçenek: $a"; exit 1 ;;
  esac
done

[[ "$(uname -m)" == "arm64" ]] || { echo "Bu betik Apple Silicon (M serisi) Mac içindir."; exit 1; }
[[ -d "$M" ]] || { echo "ComfyUI model klasörü bulunamadı: $M  (COMFY_DIR=/yol/ComfyUI ile belirtin)"; exit 1; }
mkdir -p "$M/diffusion_models" "$M/text_encoders" "$M/vae" "$M/upscale_models" "$M/unet" "$M/loras"

RAM_GB=$(( $(sysctl -n hw.memsize) / 1073741824 ))
FREE_GB=$(df -g "$M" | awk 'NR==2{print $4}')
echo "Bellek: ${RAM_GB} GB · ${M} üzerinde boş alan: ${FREE_GB} GB"
(( FREE_GB < 40 )) && echo "Uyarı: 40 GB'tan az boş alan var; bazı indirmeler sığmayabilir."
echo "Tam kurulum (Qwen Edit + SeedVR2 + Gemma büyük model + ses araçları) eksiksiz bir AI PC'de ~60–80 GB ek yer ister."
if (( FREE_GB < 25 )) && (( ! DRY )); then
  read "GO?Boş alan ${FREE_GB} GB. Yine de devam edilsin mi? (e/H) "; [[ "$GO" == [eEyY]* ]] || exit 1
fi

HF="https://huggingface.co"
# fetch <url> <hedef-dosya> [beklenen-bayt]
fetch() {
  local url="$1" dest="$2" want="${3:-}"
  if [[ -s "$dest" ]] && [[ -z "$want" || "$(stat -f%z "$dest")" == "$want" ]]; then
    echo "✓ Zaten var: ${dest:t}"; return 0
  fi
  echo "↓ İndiriliyor: ${dest:t}"
  (( DRY )) && { echo "  (deneme modu) $url"; return 0; }
  curl -fL --retry 5 --retry-delay 5 -C - -o "$dest.part" "$url"
  mv "$dest.part" "$dest"
}

# ComfyUI paket kurulumu: uv ile yönetilen .venv (pip yok) ya da klasik venv.
CPY=""; for c in "$COMFY/.venv/bin/python" "$COMFY/venv/bin/python"; do [[ -x "$c" ]] && { CPY="$c"; break; }; done
UV="$(command -v uv || ls "$HOME/.local/bin/uv" 2>/dev/null || true)"
comfy_pip() {
  (( DRY )) && { echo "  (deneme modu) pip install $*"; return 0; }
  if [[ -n "$UV" && -n "$CPY" ]]; then "$UV" pip install --python "$CPY" -q "$@"
  elif [[ -n "$CPY" ]]; then "$CPY" -m pip install -q "$@"
  else pip3 install -q "$@"; fi
}
# Eklenti indir: git varsa klonla, yoksa GitHub arşivini aç.
node_get() {
  local url="$1" dest="$2"
  (( DRY )) && { echo "  (deneme modu) $url → ${dest:t}"; return 0; }
  if command -v git >/dev/null 2>&1 && git --version >/dev/null 2>&1; then git clone --depth 1 "$url" "$dest"
  else mkdir -p "$dest" && curl -fsSL "$url/archive/HEAD.tar.gz" | tar xz -C "$dest" --strip-components 1; fi
}

echo "\n== 1/7 Görsel: Z-Image Turbo (fotogerçekçi metinden görsel, Apache-2.0) =="
fetch "$HF/Comfy-Org/z_image_turbo/resolve/main/split_files/diffusion_models/z_image_turbo_bf16.safetensors" "$M/diffusion_models/z_image_turbo_bf16.safetensors"
fetch "$HF/Comfy-Org/z_image_turbo/resolve/main/split_files/vae/ae.safetensors" "$M/vae/ae.safetensors"
# Z-Image'ın Qwen3-4B kodlayıcısı: eski FLUX.2 Klein 4B'nin qwen_3_4b dosyası aynı boyuttaysa yeniden kullanılır.
ZTE_SIZE=8044982048
if [[ -s "$M/text_encoders/qwen_3_4b.safetensors" && "$(stat -f%z "$M/text_encoders/qwen_3_4b.safetensors")" == "$ZTE_SIZE" ]]; then
  echo "✓ qwen_3_4b.safetensors Z-Image ile uyumlu, yeniden kullanılıyor."
else
  fetch "$HF/Comfy-Org/z_image_turbo/resolve/main/split_files/text_encoders/qwen_3_4b.safetensors" "$M/text_encoders/qwen_3_4b_zimage.safetensors" "$ZTE_SIZE"
fi

echo "\n== 2/7 Video: Wan 2.2 TI2V 5B (720p · 24 fps) =="
fetch "$HF/Comfy-Org/Wan_2.2_ComfyUI_Repackaged/resolve/main/split_files/diffusion_models/wan2.2_ti2v_5B_fp16.safetensors" "$M/diffusion_models/wan2.2_ti2v_5B_fp16.safetensors"
fetch "$HF/Comfy-Org/Wan_2.2_ComfyUI_Repackaged/resolve/main/split_files/vae/wan2.2_vae.safetensors" "$M/vae/wan2.2_vae.safetensors"
if ls "$M/text_encoders" | grep -qi "umt5.*fp16\|umt5.*bf16"; then
  echo "✓ UMT5 metin kodlayıcısı zaten var."
else
  fetch "$HF/Comfy-Org/Wan_2.1_ComfyUI_repackaged/resolve/main/split_files/text_encoders/umt5_xxl_fp16.safetensors" "$M/text_encoders/umt5_xxl_fp16.safetensors"
fi

echo "\n== 3/7 Portre benzetme, montaj ve düzenleme: Qwen-Image-Edit-2511 (Apache-2.0, ticari kullanım serbest) =="
# Mac (Metal) fp8 çalıştıramaz: GGUF difüzyon modeli + bf16 Qwen2.5-VL metin kodlayıcısı. ComfyUI-GGUF düğümü gerekir.
if [[ ! -d "$COMFY/custom_nodes/ComfyUI-GGUF" ]]; then
  node_get https://github.com/city96/ComfyUI-GGUF "$COMFY/custom_nodes/ComfyUI-GGUF" && { comfy_pip gguf || true; }
else echo "✓ ComfyUI-GGUF düğümü var."; fi
QE="$HF/unsloth/Qwen-Image-Edit-2511-GGUF/resolve/main"
if (( RAM_GB >= 96 )); then QF="qwen-image-edit-2511-Q8_0.gguf"
elif (( RAM_GB >= 48 )); then QF="qwen-image-edit-2511-Q6_K.gguf"
else QF="qwen-image-edit-2511-Q4_K_M.gguf"; fi
echo "Bellek ${RAM_GB} GB → $QF"
QWEN_OK=1
fetch "$QE/$QF" "$M/unet/$QF" || { echo "! Qwen Image Edit modeli indirilemedi."; QWEN_OK=0; }
fetch "$HF/Comfy-Org/Qwen-Image_ComfyUI/resolve/main/split_files/text_encoders/qwen_2.5_vl_7b.safetensors" "$M/text_encoders/qwen_2.5_vl_7b.safetensors" || { echo "! Qwen2.5-VL metin kodlayıcısı indirilemedi."; QWEN_OK=0; }
fetch "$HF/Comfy-Org/Qwen-Image_ComfyUI/resolve/main/split_files/vae/qwen_image_vae.safetensors" "$M/vae/qwen_image_vae.safetensors" || { echo "! Qwen VAE indirilemedi."; QWEN_OK=0; }
L="$HF/lightx2v/Qwen-Image-Edit-2511-Lightning/resolve/main"
fetch "$L/Qwen-Image-Edit-2511-Lightning-8steps-V1.0-bf16.safetensors" "$M/loras/Qwen-Image-Edit-2511-Lightning-8steps-V1.0-bf16.safetensors" || echo "! 8 adımlık hızlandırma LoRA'sı indirilemedi; tam adımla (yavaş) çalışır."
fetch "$L/Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors" "$M/loras/Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors" || echo "! 4 adımlık (taslak) LoRA indirilemedi."

if (( REMOVE_FLUX )); then
  echo "\n== Eski FLUX.2 Klein dosyalarının kaldırılması =="
  if (( ! QWEN_OK )) && (( ! DRY )); then
    echo "! Qwen kurulumu tamamlanmadığı için Klein dosyaları silinmedi (portre modu tamamen boşta kalmasın). Betiği yeniden çalıştırın."
  else
    typeset -a OLD
    for f in "$M"/diffusion_models/*(N) "$M"/unet/*(N); do [[ "${f:t:l}" == *klein* ]] && OLD+=("$f"); done
    for f in "$M"/vae/*(N); do [[ "${f:t:l}" == *flux2* ]] && OLD+=("$f"); done
    [[ -f "$M/text_encoders/qwen_3_8b.safetensors" ]] && OLD+=("$M/text_encoders/qwen_3_8b.safetensors")
    # qwen_3_4b.safetensors Z-Image ile ortak kullanılıyorsa (aynı boyut ve ayrı Z-Image kopyası yoksa) korunur.
    Q4="$M/text_encoders/qwen_3_4b.safetensors"
    if [[ -f "$Q4" ]]; then
      if [[ -s "$M/text_encoders/qwen_3_4b_zimage.safetensors" || "$(stat -f%z "$Q4")" != "$ZTE_SIZE" ]]; then OLD+=("$Q4")
      else echo "✓ qwen_3_4b.safetensors Z-Image tarafından kullanıldığı için korunuyor."; fi
    fi
    if (( ${#OLD} == 0 )); then echo "✓ Silinecek Klein dosyası yok."
    else
      TOTAL=0; for f in "${OLD[@]}"; do TOTAL=$(( TOTAL + $(stat -f%z "$f") )); echo "  - ${f#$M/}"; done
      echo "Toplam $(( TOTAL / 1073741824 )) GB boşalacak."
      if (( DRY )); then echo "  (deneme modu) silinmedi."
      else
        read "ANS?Bu dosyalar kalıcı olarak silinsin mi? (e/H) "
        if [[ "$ANS" == [eEyY]* ]]; then rm -f -- "${OLD[@]}" && echo "✓ FLUX.2 Klein dosyaları silindi."; else echo "Silme iptal edildi."; fi
      fi
    fi
  fi
fi

echo "\n== Ek: Wan 2.2 14B başlangıç→bitiş karesi (FLF2V) =="
if (( WANT_FLF )) || (( RAM_GB >= 48 )); then
  # Mac (Metal) fp8 çalıştıramaz: GGUF Q4_K_M + 4 adımlık lightx2v LoRA'ları (~20 GB). ComfyUI-GGUF düğümü gerekir.
  if [[ ! -d "$COMFY/custom_nodes/ComfyUI-GGUF" ]]; then
    node_get https://github.com/city96/ComfyUI-GGUF "$COMFY/custom_nodes/ComfyUI-GGUF" && { comfy_pip gguf || true; }
  else echo "✓ ComfyUI-GGUF düğümü var."; fi
  Q="$HF/QuantStack/Wan2.2-I2V-A14B-GGUF/resolve/main"
  fetch "$Q/HighNoise/Wan2.2-I2V-A14B-HighNoise-Q4_K_M.gguf" "$M/unet/Wan2.2-I2V-A14B-HighNoise-Q4_K_M.gguf" || echo "! Yüksek gürültü modeli indirilemedi."
  fetch "$Q/LowNoise/Wan2.2-I2V-A14B-LowNoise-Q4_K_M.gguf" "$M/unet/Wan2.2-I2V-A14B-LowNoise-Q4_K_M.gguf" || echo "! Düşük gürültü modeli indirilemedi."
  R="$HF/Comfy-Org/Wan_2.2_ComfyUI_Repackaged/resolve/main/split_files"
  fetch "$R/loras/wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise.safetensors" "$M/loras/wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise.safetensors" || echo "! Hızlandırma LoRA'sı (yüksek) indirilemedi; tam adımla çalışır."
  fetch "$R/loras/wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise.safetensors" "$M/loras/wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise.safetensors" || echo "! Hızlandırma LoRA'sı (düşük) indirilemedi; tam adımla çalışır."
  fetch "$R/vae/wan_2.1_vae.safetensors" "$M/vae/wan_2.1_vae.safetensors" || echo "! Wan 2.1 VAE indirilemedi."
else
  echo "Bellek ${RAM_GB} GB: 14B FLF atlandı (zorlamak için --flf; ~20 GB disk, 32 GB+ bellek önerilir)."
fi

echo "\n== 4/7 Yardımcı dil modeli (çeviri ve prompt yazımı) =="
if command -v ollama >/dev/null 2>&1; then
  LLM=$([[ $RAM_GB -ge 32 ]] && echo "gemma3:12b" || echo "qwen2.5:7b")
  if ollama list | awk '{print $1}' | grep -qx "$LLM"; then echo "✓ $LLM kurulu."
  elif (( DRY )); then echo "  (deneme modu) ollama pull $LLM"
  else ollama pull "$LLM"; fi
else
  echo "! Ollama bulunamadı; çeviri Google Çeviri ile sürer."
fi


echo "\n== 5/7 Büyütme: SeedVR2 (Apache-2.0, Magnific'in yerel karşılığı; görsel ve video) =="
if [[ ! -d "$COMFY/custom_nodes/ComfyUI-SeedVR2_VideoUpscaler" ]]; then
  { node_get https://github.com/numz/ComfyUI-SeedVR2_VideoUpscaler "$COMFY/custom_nodes/ComfyUI-SeedVR2_VideoUpscaler" \
    && comfy_pip -r "$COMFY/custom_nodes/ComfyUI-SeedVR2_VideoUpscaler/requirements.txt"; } || echo "! SeedVR2 düğümü kurulamadı; 4x-UltraSharp kullanılmaya devam eder."
else
  echo "✓ SeedVR2 düğümü var."
fi
mkdir -p "$M/SEEDVR2"
S="$HF/numz/SeedVR2_comfyUI/resolve/main"
# Mac fp8 çalıştıramaz → 3B fp16 (~6,5 GB). İndirme olmazsa düğüm ilk kullanımda kendisi indirir.
fetch "$S/seedvr2_ema_3b_fp16.safetensors" "$M/SEEDVR2/seedvr2_ema_3b_fp16.safetensors" || echo "! SeedVR2 3B indirilemedi; ilk büyütmede otomatik inecek."
fetch "$S/ema_vae_fp16.safetensors" "$M/SEEDVR2/ema_vae_fp16.safetensors" || echo "! SeedVR2 VAE indirilemedi; ilk büyütmede otomatik inecek."

echo "\n== 6/7 Büyük sohbet modeli (uzun hikâye, senaryo, görsel anlama) =="
if (( WANT_BIG )) && (( RAM_GB >= 32 )) && command -v ollama >/dev/null 2>&1; then
  # ~18–20 GB; ajan görsel/video işi başlarken sohbet modelini bellekten çıkarır (aynı anda tek ağır model).
  BIG=""
  for cand in gemma4:31b gemma3:27b; do
    if ollama list | awk '{print $1}' | grep -qx "$cand"; then BIG="$cand"; echo "✓ $cand kurulu."; break; fi
  done
  if [[ -z "$BIG" ]]; then
    if (( DRY )); then echo "  (deneme modu) ollama pull gemma4:31b || ollama pull gemma3:27b"
    else ollama pull gemma4:31b || ollama pull gemma3:27b || echo "! Büyük model indirilemedi; gemma3:12b ile devam."; fi
  fi
else
  echo "Atlandı (bellek ${RAM_GB} GB ya da --no-big-llm)."
fi

TOOLS="${TOOLS_DIR:-/Volumes/StudioAI/AI/Tools}"
echo "\n== 7/7 Ses ve araçlar: Türkçe seslendirme, ses klonlama, altyazı, arka plan silme → $TOOLS =="
if (( WANT_VOICE )); then
# Araç ortamları için 3.10+ Python: önce ComfyUI'nin kendi Python'u (macOS'un /usr/bin/python3'ü 3.9).
  PYBIN=""
  for c in "$COMFY"-runtime/python/cpython-3.12*/bin/python3.12(N) "$(command -v python3.12 || true)" "$(command -v python3.11 || true)" "$(command -v python3 || true)"; do
    [[ -n "$c" && -x "$c" ]] && "$c" -c 'import sys; sys.exit(sys.version_info < (3,10))' 2>/dev/null && { PYBIN="$c"; break; }
  done
  [[ -n "$PYBIN" ]] || { echo "! Python 3.10+ bulunamadı; ses araçları atlandı."; WANT_VOICE=0; }
fi
if (( WANT_VOICE )); then
  mkdir -p "$TOOLS/piper-voices" "$TOOLS/tmp"
  echo "Python: $PYBIN ($("$PYBIN" -V 2>&1))"
  if ! command -v ffmpeg >/dev/null 2>&1; then
    if command -v brew >/dev/null 2>&1; then (( DRY )) && echo "  (deneme modu) brew install ffmpeg" || brew install ffmpeg || true
    else echo "ffmpeg Homebrew'suz kurulacak (imageio-ffmpeg)."; fi
  fi
  if (( DRY )); then echo "  (deneme modu) $TOOLS/venv: piper-tts mlx-whisper rembg"
  else
    [[ -x "$TOOLS/venv/bin/python" ]] || "$PYBIN" -m venv "$TOOLS/venv"
    "$TOOLS/venv/bin/pip" install -q --upgrade pip
    "$TOOLS/venv/bin/pip" install -q --upgrade piper-tts mlx-whisper "rembg[cpu]" pillow huggingface_hub imageio-ffmpeg || echo "! Araç paketlerinin bir kısmı kurulamadı."
    # Homebrew olmadan ffmpeg: imageio-ffmpeg'in hazır ikilisi Tools/bin/ffmpeg olarak bağlanır (m4a ses, video küçük resimleri).
    FFX="$("$TOOLS/venv/bin/python" -c 'import imageio_ffmpeg as i; print(i.get_ffmpeg_exe())' 2>/dev/null || true)"
    if [[ -n "$FFX" && -x "$FFX" ]]; then mkdir -p "$TOOLS/bin"; ln -sf "$FFX" "$TOOLS/bin/ffmpeg"; echo "✓ ffmpeg: $TOOLS/bin/ffmpeg"; fi
    echo "Whisper (large-v3-turbo, ~1,6 GB) ve BiRefNet arka plan modeli önceden indiriliyor..."
    "$TOOLS/venv/bin/python" -c "from huggingface_hub import snapshot_download; snapshot_download('mlx-community/whisper-large-v3-turbo')" || echo "! Whisper modeli ilk kullanımda inecek."
    "$TOOLS/venv/bin/python" -c "from rembg import new_session; new_session('birefnet-general')" || echo "! BiRefNet modeli ilk kullanımda inecek."
  fi
  PV="$HF/rhasspy/piper-voices/resolve/main/tr/tr_TR/dfki/medium"
  fetch "$PV/tr_TR-dfki-medium.onnx" "$TOOLS/piper-voices/tr_TR-dfki-medium.onnx" || echo "! Piper Türkçe sesi indirilemedi."
  fetch "$PV/tr_TR-dfki-medium.onnx.json" "$TOOLS/piper-voices/tr_TR-dfki-medium.onnx.json" || true
  # Chatterbox Multilingual (MIT, 23 dil, Türkçe dahil): doğal ses + izinli ses klonlama. Kendi ortamı (PyTorch sürümü ayrı).
  if (( DRY )); then echo "  (deneme modu) $TOOLS/chatterbox: chatterbox-tts"
  else
    [[ -x "$TOOLS/chatterbox/bin/python" ]] || "$PYBIN" -m venv "$TOOLS/chatterbox"
    "$TOOLS/chatterbox/bin/pip" install -q --upgrade pip
    # setuptools<81: Chatterbox'ın filigran paketi (resemble-perth) pkg_resources ister; Python 3.12 ortamlarında yoktur.
    if "$TOOLS/chatterbox/bin/pip" install -q --upgrade chatterbox-tts "setuptools<81"; then
      echo "Chatterbox modeli önceden indiriliyor (~3 GB)..."
      "$TOOLS/chatterbox/bin/python" -c "from chatterbox.mtl_tts import ChatterboxMultilingualTTS as M; M.from_pretrained(device='cpu')" \
        || echo "! Chatterbox modeli ilk kullanımda inecek."
    else
      echo "! Chatterbox kurulamadı (Python 3.11 önerilir: brew install python@3.11). Piper seslendirme çalışmaya devam eder."
    fi
  fi
else
  echo "Atlandı (--no-voice)."
fi

[[ -n "$(ls "$M/upscale_models" 2>/dev/null | grep -i 'ultrasharp')" ]] \
  && echo "\n✓ 4x-UltraSharp büyütme modeli var." \
  || echo "\n! 4x-UltraSharp bulunamadı: 'Ultra' kalite ve 'Büyüt & Netleştir' için ComfyUI Manager > Model Manager'dan kurun."

df -g "$M" | awk 'NR==2{print "\nKalan boş alan: "$4" GB"}'
echo "\nBitti. ComfyUI'yi yeniden başlatın (yeni modeller listelensin) ve ajanı güncelleyin:"
echo "  zsh scripts/macos/update-ai-agent.sh"
echo "Not: Z-Image ve Qwen-Image-Edit-2511 yeni ComfyUI çekirdek düğümleri ister (TextEncodeQwenImageEditPlus); ComfyUI güncel değilse önce güncelleyin."

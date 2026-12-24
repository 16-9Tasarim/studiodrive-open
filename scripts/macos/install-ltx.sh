#!/bin/zsh
# StudioDrive · LTX-2.5 (Lightricks) hızlı + sesli video motoru kurulumu — Apple Silicon AI PC.
#
# İndirilenler (~31 GB):
#   • Ana model  : unsloth/LTX-2.5-GGUF  distilled/ltx-2.5-22b-distilled-UD-Q4_K_XL.gguf (14 GB, ComfyUI-GGUF ile; Mac'te çalışan biçim)
#   • Metin kodl.: Lightricks/LTX-2.5    gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot (15,4 GB)  ← onaylı erişim
#   • VAE        : Lightricks/LTX-2.5    ltx-2.5-video-vae-bf16 (1,5 GB) + ltx-2.5-audio-vae-bf16 (0,4 GB) ← onaylı erişim
#
# Lightricks/LTX-2.5 deposu onaylı erişimlidir. Önce bir kez:
#   1) https://huggingface.co/Lightricks/LTX-2.5 sayfasında oturum açıp “Agree and access repository”e basın.
#   2) https://huggingface.co/settings/tokens adresinde “Read” türünde bir erişim anahtarı oluşturun.
# Betik anahtarı sizden gizli olarak ister; anahtar komut satırına ya da kayıt dosyasına yazılmaz.
# Lisans: LTX-2 Community License (yıllık geliri 10 milyon $ altındaki kuruluşlara ticari kullanım ücretsiz).
#
# Kullanım:  zsh scripts/macos/install-ltx.sh [--q5] [--dry-run]
#   --q5  ana modeli daha kaliteli Q5_K_M (15,6 GB) olarak indirir.
set -eu

COMFY="${COMFY_DIR:-/Volumes/StudioAI/AI/ComfyUI}"
M="$COMFY/models"
DRY=0; QUANT="UD-Q4_K_XL"
for a in "$@"; do
  case "$a" in
    --dry-run) DRY=1 ;;
    --q5) QUANT="Q5_K_M" ;;
    *) echo "Bilinmeyen seçenek: $a"; exit 1 ;;
  esac
done

[[ "$(uname -m)" == "arm64" ]] || { echo "Bu betik Apple Silicon (M serisi) Mac içindir."; exit 1; }
[[ -d "$M" ]] || { echo "ComfyUI model klasörü bulunamadı: $M"; exit 1; }
mkdir -p "$M/unet" "$M/text_encoders" "$M/vae"
FREE_GB=$(df -g "$M" | awk 'NR==2{print $4}')
echo "LTX-2.5 kurulumu · boş alan: ${FREE_GB} GB (gereken ~32 GB)"
(( FREE_GB < 35 )) && { echo "Yeterli boş alan yok."; exit 1; }

HF="https://huggingface.co"
LTX="$HF/Lightricks/LTX-2.5/resolve/main"

# --- Erişim anahtarı: HF_TOKEN, ~/.cache/huggingface/token ya da gizli giriş ---
TOK="${HF_TOKEN:-}"
TOKFILE="$HOME/.cache/huggingface/token"
[[ -z "$TOK" && -s "$TOKFILE" ]] && TOK="$(tr -d '[:space:]' < "$TOKFILE")"
auth_cfg() { printf 'header = "Authorization: Bearer %s"\n' "$TOK"; }
probe() {  # onaylı dosyaya erişim var mı? (yalnız HTTP kodu)
  curl -s -o /dev/null -w '%{http_code}' -I -L -K <(auth_cfg) "$LTX/vae/ltx-2.5-audio-vae-bf16.safetensors"
}
if (( ! DRY )); then
  for try in 1 2 3; do
    if [[ -n "$TOK" ]]; then
      code="$(probe || true)"
      [[ "$code" == 200 ]] && { echo "✓ Hugging Face erişimi onaylı."; break; }
      echo "✗ Erişim reddedildi (HTTP $code). Lisansı kabul ettiğinizden ve anahtarın 'Read' yetkili olduğundan emin olun:"
      echo "  https://huggingface.co/Lightricks/LTX-2.5"
    fi
    (( try == 3 )) && { echo "Kurulum durduruldu."; exit 1; }
    echo "Hugging Face erişim anahtarınızı yapıştırıp Return'e basın (ekranda görünmez):"
    read -rs TOK; echo
  done
  if [[ ! -s "$TOKFILE" ]]; then
    read "KEEP?Anahtar bu AI PC'de (yalnız sizin kullanıcı hesabınızda) saklansın mı? (e/H) "
    if [[ "$KEEP" == [eEyY]* ]]; then
      mkdir -p "${TOKFILE:h}"; umask 077; printf '%s' "$TOK" > "$TOKFILE"; chmod 600 "$TOKFILE"; echo "✓ Saklandı: $TOKFILE"
    fi
  fi
fi

# fetch <url> <hedef> [auth]
fetch() {
  local url="$1" dest="$2" auth="${3:-}"
  [[ -s "$dest" ]] && { echo "✓ Zaten var: ${dest:t}"; return 0; }
  echo "↓ İndiriliyor: ${dest:t}"
  (( DRY )) && { echo "  (deneme modu) $url"; return 0; }
  if [[ -n "$auth" ]]; then curl -fL --retry 5 --retry-delay 5 -C - -K <(auth_cfg) -o "$dest.part" "$url"
  else curl -fL --retry 5 --retry-delay 5 -C - -o "$dest.part" "$url"; fi
  mv "$dest.part" "$dest"
}

echo "\n== 1/3 Metin kodlayıcı + VAE (Lightricks, onaylı) =="
fetch "$LTX/text_encoders/gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors" "$M/text_encoders/gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors" auth
fetch "$LTX/vae/ltx-2.5-video-vae-bf16.safetensors" "$M/vae/ltx-2.5-video-vae-bf16.safetensors" auth
fetch "$LTX/vae/ltx-2.5-audio-vae-bf16.safetensors" "$M/vae/ltx-2.5-audio-vae-bf16.safetensors" auth

echo "\n== 2/3 Ana model (GGUF $QUANT) =="
fetch "$HF/unsloth/LTX-2.5-GGUF/resolve/main/distilled/ltx-2.5-22b-distilled-$QUANT.gguf" "$M/unet/ltx-2.5-22b-distilled-$QUANT.gguf"

echo "\n== 3/3 ComfyUI-GGUF eklentisini güncelle (LTX-2.5 desteği) =="
G="$COMFY/custom_nodes/ComfyUI-GGUF"
if (( DRY )); then echo "  (deneme modu) $G güncellenir"
elif [[ -d "$G/.git" ]] && command -v git >/dev/null 2>&1; then git -C "$G" pull --ff-only || echo "Uyarı: ComfyUI-GGUF güncellenemedi (eski sürümle devam)."
elif [[ -d "$G" ]]; then
  T="$(mktemp -d)"; curl -fsSL "https://github.com/city96/ComfyUI-GGUF/archive/HEAD.tar.gz" | tar xz -C "$T" --strip-components 1 && cp -R "$T"/. "$G"/ && echo "✓ Güncellendi."
else
  echo "ComfyUI-GGUF yok; önce install-ai-models.sh çalıştırın."
fi

TOK=""
echo "\nBitti. ComfyUI'yi yeniden başlatın (Hep Açık servisi varsa: launchctl kickstart -k gui/$(id -u)/org.studiodrive.studiodrive-comfyui)."
echo "Sitede AI Studio → Video → Motor: “LTX-2.5 (hızlı · sesli)”."

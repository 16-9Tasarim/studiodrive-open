#!/bin/zsh
# AI PC “hep açık” ayarları: açılışta Ollama + ComfyUI + ajanlar kendiliğinden başlar, Mac uyumaz, sohbet modelleri oluşturulur.
cd "${0:A:h}"; [[ -f install-autostart.sh ]] || cd /Volumes/StudioAI/AI/StudioDrive/scripts/macos
LOG=/Volumes/StudioAI/AI/logs/studiodrive-hep-acik.log; mkdir -p "${LOG:h}"
zsh install-autostart.sh 2>&1 | tee -a "$LOG"
read '?Bitti. Kapatmak için Enter: '

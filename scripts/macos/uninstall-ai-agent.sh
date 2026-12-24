#!/bin/zsh
# StudioDrive AI ajanını durdurur ve kaldırır. Ollama ve modeller etkilenmez.
LABEL="org.studiodrive.studiodrive-ai"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
/usr/bin/security delete-generic-password -s StudioDrive-AI -a agent >/dev/null 2>&1 || true
rm -rf "$HOME/Library/Application Support/StudioDrive-AI"
echo "StudioDrive AI ajanı kaldırıldı. Sunucu tarafında da AI Studio > Kaldır ile eşleştirmeyi silin."

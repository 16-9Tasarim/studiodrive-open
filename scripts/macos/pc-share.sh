#!/bin/zsh
# Paylaşımları yönet:  zsh scripts/macos/pc-share.sh list | disks | add <yol> [ad] | remove <ad>
# Değişiklik birkaç saniye içinde sitede görünür; ajanı yeniden başlatmak gerekmez.
exec /usr/bin/python3 "$HOME/Library/Application Support/StudioDrive-PC/pc_share_agent.py" "$@"

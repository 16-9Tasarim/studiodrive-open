#!/bin/zsh
# StudioDrive · Bilgisayarlar paylaşımı tanısı (sonuç: /Volumes/StudioAI/AI/logs/disk-tani.txt)
OUT=/Volumes/StudioAI/AI/logs/disk-tani.txt; U=$(id -u)
{
echo "== $(date) · macOS $(sw_vers -productVersion)"
echo "== python: $(/usr/bin/python3 -c 'import sys,os;print(sys.version.split()[0], os.path.realpath(sys.executable))')"
echo "== diskutil StudioAI"; diskutil info /Volumes/StudioAI | grep -E "Device Location|Removable|Internal|Protocol|File System Personality|Owners"
echo "== ls -led /Volumes/StudioAI"; ls -led /Volumes/StudioAI
echo "== PC ajanı günlüğü"; tail -n 25 ~/Library/Logs/StudioDrive-PC.log 2>&1
echo "== PC launchd"; launchctl print gui/$U/org.studiodrive.studiodrive-pc 2>&1 | grep -E "state|program|arguments|pid|last exit" | head
echo "== paylaşımlar"; cat ~/.config/studiodrive-pc/config.json 2>/dev/null | /usr/bin/python3 -c 'import json,sys;d=json.load(sys.stdin);print(d.get("shares"))' 2>&1
} > "$OUT" 2>&1
# launchd altında (Terminal izni olmadan) dene:
rm -f /tmp/sd-tani.txt
cat > /tmp/sd-tani.py <<'P'
import os
out=[]
for p in ('/Volumes/StudioAI','/Volumes/StudioAI/AI','/Volumes/StudioAI/Projects'):
    try: out.append(f'{p}: OK {len(os.listdir(p))} öğe')
    except Exception as e: out.append(f'{p}: HATA {e!r}')
open('/tmp/sd-tani.txt','w').write('\n'.join(out)+'\n')
P
launchctl remove sd.tani 2>/dev/null; launchctl submit -l sd.tani -- /usr/bin/python3 /tmp/sd-tani.py; sleep 5; launchctl remove sd.tani 2>/dev/null
{ echo "== launchd altında listeleme"; cat /tmp/sd-tani.txt 2>&1; } >> "$OUT"
echo "Tanı yazıldı: $OUT"; cat "$OUT" | tail -12
read "?Kapatmak için Return "

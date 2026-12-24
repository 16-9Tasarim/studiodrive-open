@echo off
chcp 65001 >nul
rem Paylaşım ajanını durdurur ve başlangıçtan kaldırır. Dosyalarınıza dokunmaz.
taskkill /F /FI "WINDOWTITLE eq StudioDrive-PC*" >nul 2>&1
wmic process where "CommandLine like '%%pc_share_agent.py%%'" call terminate >nul 2>&1
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\StudioDrive-PC.lnk" >nul 2>&1
echo Paylasim ajani durduruldu ve baslangictan kaldirildi.
pause

@echo off
chcp 65001 >nul
rem Bir klasörü ya da diski bu dosyanın üzerine sürükleyin: StudioDrive "Bilgisayarlar" bölümünde canlı paylaşılır.
if "%~1"=="" (
  echo Paylasmak icin bir klasoru bu dosyanin uzerine surukleyin.
  pause & exit /b
)
set "AG=%APPDATA%\StudioDrive-PC\pc_share_agent.py"
set /p AD="Sitede gorunecek ad (bos = klasor adi): "
if "%AD%"=="" (py -3 "%AG%" add "%~1" 2>nul || python "%AG%" add "%~1") else (py -3 "%AG%" add "%~1" "%AD%" 2>nul || python "%AG%" add "%~1" "%AD%")
pause

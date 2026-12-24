@echo off
cd /d "%~dp0"
for /r tools %%f in (rclone.exe) do if exist "%%f" set "STUDIO_RCLONE=%%f"
if not defined STUDIO_RCLONE (
echo rclone bulunamadi. https://rclone.org/downloads/ adresinden indirin.
pause
exit /b 1
)
"%STUDIO_RCLONE%" config
pause

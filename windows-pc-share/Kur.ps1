# StudioDrive "Bilgisayarlar" paylaşım ajanı — Windows kurulumu.
# Sitede: Diğer araçlar → Bilgisayar bağla → ad verip anahtar üretin; burada yapıştırın.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$src = Join-Path $here 'pc_share_agent.py'
if (-not (Test-Path $src)) { $src = Join-Path $here '..\pc_share_agent.py' }
if (-not (Test-Path $src)) { Write-Host 'pc_share_agent.py bulunamadı.'; exit 1 }
$py = (Get-Command py -ErrorAction SilentlyContinue)
$pyArgs = @('-3')
if (-not $py) { $py = Get-Command python -ErrorAction SilentlyContinue; $pyArgs = @() }
if (-not $py) { Write-Host 'Python bulunamadı. https://www.python.org adresinden Python 3 kurup tekrar deneyin.'; exit 1 }
$pyw = Join-Path (Split-Path $py.Source) 'pythonw.exe'
if ($py.Name -eq 'py.exe') { $pyw = (& $py.Source -3 -c "import sys,os;print(os.path.join(os.path.dirname(sys.executable),'pythonw.exe'))").Trim() }
$dir = Join-Path $env:APPDATA 'StudioDrive-PC'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Copy-Item $src (Join-Path $dir 'pc_share_agent.py') -Force
$agent = Join-Path $dir 'pc_share_agent.py'
function Ag { & $py.Source @pyArgs $agent @args }

if (-not (Test-Path (Join-Path $dir 'key.bin'))) { Write-Host "`n== Eşleştirme =="; Ag pair }
else { Write-Host '✓ Bu bilgisayar zaten eşleştirilmiş (yeniden: Ag pair).' }

Write-Host "`n== Paylaşımlar =="; Ag list
Write-Host "`nTakılı diskler:"; Ag disks
Write-Host "`nPaylaşmak istediğiniz disk ya da klasör yolunu yazın (örn. D:\  ya da  D:\Projeler). Bitirmek için boş Enter."
while ($true) {
  $p = Read-Host 'Yol'
  if ([string]::IsNullOrWhiteSpace($p)) { break }
  $p = $p.Trim('"')
  $n = Read-Host 'Sitede görünecek ad (boş = klasör adı)'
  if ($n) { Ag add $p $n } else { Ag add $p }
}

# Oturum açılınca arka planda (penceresiz) başlasın.
$lnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'StudioDrive-PC.lnk'
$ws = New-Object -ComObject WScript.Shell
$s = $ws.CreateShortcut($lnk); $s.TargetPath = $pyw; $s.Arguments = "`"$agent`" run"; $s.WorkingDirectory = $dir; $s.WindowStyle = 7; $s.Save()
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*pc_share_agent.py*run*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-Process -FilePath $pyw -ArgumentList "`"$agent`" run" -WorkingDirectory $dir -WindowStyle Hidden
Write-Host "`nKuruldu. Ajan arka planda çalışıyor ve bilgisayar açılınca kendiliğinden başlar."
Write-Host 'Klasör eklemek için: klasörü Paylas.cmd üzerine sürükleyin. Kaldırmak için: Kaldir.cmd'

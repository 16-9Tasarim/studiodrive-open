param([string]$ConnectionUrl)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName Microsoft.VisualBasic
[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
try {
    $studioDefaults=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'defaults.json') -Raw | ConvertFrom-Json
    $studioServer=([string]$studioDefaults.server).TrimEnd('/')
    $studioUri=[Uri]$studioServer
    if($studioUri.Scheme -ne 'https' -or $studioUri.Host -eq 'drive.example.com' -or $studioUri.Port -ne 443){throw 'defaults.json içindeki server alanına kendi HTTPS StudioDrive adresinizi yazın.'}
    $studioCode=[Microsoft.VisualBasic.Interaction]::InputBox("StudioDrive > Windows eklentisi bölümündeki Eşleştirme kodu oluştur düğmesini kullanın. 10 dakika geçerli kodu buraya yapıştırın.",'StudioDrive')
    if(-not $studioCode){exit}
    $studioPair=Invoke-RestMethod -Uri "$studioServer/api/desktop-claim" -Method Post -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes((@{label=$env:COMPUTERNAME;code=$studioCode.Trim()} | ConvertTo-Json)))
    $studioRoot=Join-Path $env:LOCALAPPDATA 'StudioDrive'
    New-Item -ItemType Directory -Path $studioRoot -Force | Out-Null
    foreach ($studioFile in @('StudioDrive-Menu.ps1','Uninstall.ps1','logo.ico')) { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $studioFile) -Destination (Join-Path $studioRoot $studioFile) -Force }
    $studioEncrypted=ConvertTo-SecureString $studioPair.token -AsPlainText -Force | ConvertFrom-SecureString
    @{server=$studioServer;token=$studioEncrypted;device=$studioPair.device} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $studioRoot 'config.json') -Encoding UTF8
    foreach ($studioClass in @('*','Directory')) {
        foreach ($studioVerb in @(@('StudioDriveAdd',"StudioDrive'a ekle",'Add'),@('StudioDriveRemove',"StudioDrive'dan çıkar",'Remove'))) {
            $studioKey=[Microsoft.Win32.Registry]::CurrentUser.CreateSubKey("Software\Classes\$studioClass\shell\$($studioVerb[0])")
            try {
                $studioKey.SetValue('MUIVerb',$studioVerb[1]);$studioKey.SetValue('Icon',(Join-Path $studioRoot 'logo.ico'));$studioKey.SetValue('MultiSelectModel','Single')
                $studioCommand=$studioKey.CreateSubKey('command')
                try { $studioCommand.SetValue('',('"{0}" -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File "{1}" -Action {2} -ItemPath "%1"' -f "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe",(Join-Path $studioRoot 'StudioDrive-Menu.ps1'),$studioVerb[2])) }
                finally { $studioCommand.Dispose() }
            } finally { $studioKey.Dispose() }
        }
    }
    [Windows.Forms.MessageBox]::Show("Kuruldu. Dosya veya klasöre sağ tıklayın. Windows 11'de Daha fazla seçenek göster bölümünü açın.`n`nEkle: hedef seçerek kopyalar. Çıkar: bu eklentiyle gönderilen kopyayı Drive çöp kutusuna taşır. Yerel asıl dosyalar silinmez.`n`nKaldırmak için paketteki Kaldir.cmd dosyasını kullanın.",'StudioDrive') | Out-Null
} catch { [Windows.Forms.MessageBox]::Show($_.Exception.Message,'Kurulum tamamlanamadı') | Out-Null; exit 1 }

$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
if ([Windows.Forms.MessageBox]::Show('StudioDrive sağ tık menüleri kaldırılsın mı? Dosyalar silinmez.','Eklentiyi kaldır','YesNo') -ne 'Yes') { exit }
foreach($studioClass in @('*','Directory')) {
    foreach($studioVerb in @('StudioDriveAdd','StudioDriveRemove')) { [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree("Software\Classes\$studioClass\shell\$studioVerb",$false) }
}
$studioConfigPath=Join-Path $env:LOCALAPPDATA 'StudioDrive\config.json'
if (Test-Path -LiteralPath $studioConfigPath) {
    try {
        $studioConfig=Get-Content -LiteralPath $studioConfigPath -Raw | ConvertFrom-Json
        $studioSecure=$studioConfig.token | ConvertTo-SecureString;$studioBstr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($studioSecure)
        try {$studioToken=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($studioBstr)} finally {[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($studioBstr)}
        Invoke-RestMethod -Uri ($studioConfig.server+'/api/desktop-revoke') -Method Post -Headers @{Authorization="Bearer $studioToken"} -ContentType 'application/json' -Body '{}' -TimeoutSec 15 | Out-Null
    } catch { [Windows.Forms.MessageBox]::Show('Sunucuya ulaşılamadı. StudioDrive > Windows eklentisi bölümünden bu cihazın erişimini ayrıca kaldırın.','Erişim kaydı') | Out-Null }
}
if (Test-Path -LiteralPath $studioConfigPath) { Remove-Item -LiteralPath $studioConfigPath }
[Windows.Forms.MessageBox]::Show('Sağ tık menüleri ve bu bilgisayardaki erişim ayarları kaldırıldı.','StudioDrive') | Out-Null

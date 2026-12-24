$studioExe = 'C:\Program Files\Tailscale\tailscale.exe'
if (-not (Test-Path -LiteralPath $studioExe)) { throw 'Tailscale kurulumu gerekli: https://tailscale.com/download/windows' }
$studioState = & $studioExe status --json | ConvertFrom-Json
if ($studioState.BackendState -ne 'Running') {
    Write-Host 'Tailscale oturumunu kendi hesabınızla açın. Telefonda da aynı hesabı kullanın.'
    & $studioExe up
    $studioState = & $studioExe status --json | ConvertFrom-Json
}
if ($studioState.BackendState -ne 'Running') { throw 'Tailscale oturumu henüz tamamlanmadı.' }
& $studioExe serve --bg http://127.0.0.1:8765
if ($LASTEXITCODE -ne 0) { throw 'Tailscale Serve kurulamadı. Gösterilen hesap izni adımını tamamlayın.' }
$studioUri = [Uri](Get-Content -LiteralPath (Join-Path $PSScriptRoot '.session-url') -Raw)
$studioHost = $studioState.Self.DNSName.TrimEnd('.')
$studioLink = "https://$studioHost/$($studioUri.Query)"
Write-Host "Telefon özel bağlantısı: $studioLink"
Set-Content -LiteralPath (Join-Path $PSScriptRoot '.remote-url') -Value $studioLink
Start-Process $studioLink -WindowStyle Hidden

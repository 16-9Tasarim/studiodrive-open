param([ValidateSet('Add','Remove')][string]$Action,[string]$ItemPath)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Net.Http
[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12

# Cloud placeholders also carry ReparsePoint; allow only Microsoft's cloud tags.
Add-Type -TypeDefinition @"
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class StudioReparse {
 [StructLayout(LayoutKind.Sequential)] struct TagInfo { public uint Attributes; public uint Tag; }
 [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
 static extern SafeFileHandle CreateFile(string p,uint a,uint share,IntPtr sec,uint mode,uint flags,IntPtr template);
 [DllImport("kernel32.dll",SetLastError=true)]
 static extern bool GetFileInformationByHandleEx(SafeFileHandle h,int cls,out TagInfo info,uint size);
 public static bool IsCloud(string path) {
  using(var h=CreateFile(path,0,7,IntPtr.Zero,3,0x02200000,IntPtr.Zero)) {
   if(h.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
   TagInfo info;
   if(!GetFileInformationByHandleEx(h,9,out info,8)) throw new Win32Exception(Marshal.GetLastWin32Error());
   return (info.Tag & 0xffff0fffU)==0x9000001aU;
  }
 }
}
"@
function Studio-IsTraversable($Entry) {
    if (-not ($Entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) { return $true }
    return [StudioReparse]::IsCloud($Entry.FullName)
}

function Studio-Api([string]$Route,$Body) {
    $studioParams=@{Uri=($script:studioConfig.server+$Route);Headers=$script:studioHeaders;TimeoutSec=120}
    if ($null -ne $Body) { $studioParams.Method='Post';$studioParams.ContentType='application/json; charset=utf-8';$studioParams.Body=[Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Depth 5)) }
    # Windows PowerShell 5.1 otherwise guesses ANSI for JSON without charset.
    $studioResponse=Invoke-WebRequest @studioParams -UseBasicParsing
    $studioJson=[Text.Encoding]::UTF8.GetString($studioResponse.RawContentStream.ToArray())
    return ($studioJson | ConvertFrom-Json)
}
function Studio-ChooseTarget($Sources) {
    $studioForm=New-Object Windows.Forms.Form;$studioForm.Text='StudioDrive | Drive hedefi';$studioForm.Size=New-Object Drawing.Size(470,280);$studioForm.StartPosition='CenterScreen';$studioForm.FormBorderStyle='FixedDialog';$studioForm.MaximizeBox=$false
    $studioLabel=New-Object Windows.Forms.Label;$studioLabel.Text='Hedef depolama';$studioLabel.SetBounds(20,20,420,20)
    $studioCombo=New-Object Windows.Forms.ComboBox;$studioCombo.SetBounds(20,48,410,30);$studioCombo.DropDownStyle='DropDownList';$studioCombo.DisplayMember='name';foreach($studioSource in $Sources){[void]$studioCombo.Items.Add($studioSource)};$studioCombo.SelectedIndex=0
    $studioFolderLabel=New-Object Windows.Forms.Label;$studioFolderLabel.Text='Hedef klasör (boş bırakırsanız depolama kökü)';$studioFolderLabel.SetBounds(20,90,420,20)
    $studioFolder=New-Object Windows.Forms.TextBox;$studioFolder.SetBounds(20,118,410,28)
    $studioNote=New-Object Windows.Forms.Label;$studioNote.Text='Tek seferlik kopyalar. Aynı adlı dosyanın üzerine yazmaz.';$studioNote.SetBounds(20,158,420,24)
    $studioOK=New-Object Windows.Forms.Button;$studioOK.Text="Drive'a ekle";$studioOK.SetBounds(300,195,130,30);$studioOK.DialogResult='OK'
    $studioForm.Controls.AddRange(@($studioLabel,$studioCombo,$studioFolderLabel,$studioFolder,$studioNote,$studioOK));$studioForm.AcceptButton=$studioOK
    try { if ($studioForm.ShowDialog() -ne 'OK') { return $null };return @{source=[int]$studioCombo.SelectedItem.id;path=$studioFolder.Text.Trim().Trim('/')} }
    finally { $studioForm.Dispose() }
}
try {
    $script:studioConfig=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'config.json') -Raw | ConvertFrom-Json
    $studioSecure=$studioConfig.token | ConvertTo-SecureString
    $studioBstr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($studioSecure)
    try { $studioToken=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($studioBstr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($studioBstr) }
    $script:studioHeaders=@{Authorization="Bearer $studioToken"}
    $studioFull=[IO.Path]::GetFullPath($ItemPath).TrimEnd('\')
    $studioSHA=[Security.Cryptography.SHA256]::Create()
    try { $studioKey=([BitConverter]::ToString($studioSHA.ComputeHash([Text.Encoding]::UTF8.GetBytes($studioFull.ToLowerInvariant())))).Replace('-','').ToLowerInvariant() }
    finally { $studioSHA.Dispose() }
    if ($Action -eq 'Remove') {
        $studioConfirm=[Windows.Forms.MessageBox]::Show("Bu eklentiyle yüklenen Drive kopyası geri alınabilir çöp kutusuna taşınacak. Bilgisayarınızdaki asıl dosya silinmeyecek. Drive'da sonradan değiştirilmiş kopyalar korunacak.`n`nDevam edilsin mi?","Drive'dan çıkar",'YesNo','Question')
        if ($studioConfirm -ne 'Yes') { exit }
        $studioResult=Studio-Api '/api/desktop-remove' @{clientKey=$studioKey}
        [Windows.Forms.MessageBox]::Show('Çıkarma işlemi aktarım merkezine eklendi. Sonucunu StudioDrive panelinden görebilirsiniz.','StudioDrive') | Out-Null;exit
    }
    $studioItem=Get-Item -LiteralPath $studioFull -Force
    if (-not (Studio-IsTraversable $studioItem)) { throw 'Sembolik bağlantı veya junction yerine asıl dosya ya da klasörü seçin. OneDrive klasörleri desteklenir.' }
    $studioSources=Studio-Api '/api/desktop-sources' $null
    $studioTarget=Studio-ChooseTarget $studioSources
    if ($null -eq $studioTarget) { exit }
    $studioReceipt=Studio-Api '/api/desktop-begin' @{clientKey=$studioKey;source=$studioTarget.source;path=$studioTarget.path;name=$studioItem.Name;directory=[bool]$studioItem.PSIsContainer}
    $studioSkipped=0
    $studioFiles=New-Object 'System.Collections.Generic.List[string]'
    $studioDirectories=New-Object 'System.Collections.Generic.List[string]'
    if ($studioItem.PSIsContainer) {
        $studioStack=New-Object 'System.Collections.Generic.Stack[string]';$studioStack.Push($studioFull)
        while ($studioStack.Count -gt 0) {
            $studioDir=$studioStack.Pop()
            if ($studioDir -ne $studioFull) { $studioDirectories.Add($studioDir.Substring($studioFull.Length+1).Replace('\','/')) }
            foreach ($studioEntry in (Get-ChildItem -LiteralPath $studioDir -Force)) {
                if (-not (Studio-IsTraversable $studioEntry)) { $studioSkipped++;continue }
                if ($studioEntry.PSIsContainer) { $studioStack.Push($studioEntry.FullName) } else { $studioFiles.Add($studioEntry.FullName) }
            }
        }
    } else { $studioFiles.Add($studioFull) }
    $studioProgress=New-Object Windows.Forms.Form;$studioProgress.Text='StudioDrive | Yükleniyor';$studioProgress.Size=New-Object Drawing.Size(480,145);$studioProgress.StartPosition='CenterScreen';$studioProgress.ControlBox=$false
    $studioProgressText=New-Object Windows.Forms.Label;$studioProgressText.SetBounds(20,20,430,55);$studioProgress.Controls.Add($studioProgressText);$studioProgress.Show()
    $studioClient=New-Object Net.Http.HttpClient;$studioClient.Timeout=[TimeSpan]::FromHours(4);$studioClient.DefaultRequestHeaders.Authorization=New-Object Net.Http.Headers.AuthenticationHeaderValue('Bearer',$studioToken)
    $studioDone=0
    try {
        foreach($studioFile in $studioFiles) {
            $studioRelative=if ($studioItem.PSIsContainer) { $studioItem.Name+'/'+$studioFile.Substring($studioFull.Length+1).Replace('\','/') } else { $studioItem.Name }
            $studioRemote=if($studioTarget.path){$studioTarget.path+'/'+$studioRelative}else{$studioRelative}
            $studioProgressText.Text="$(++$studioDone) / $($studioFiles.Count) · $([IO.Path]::GetFileName($studioFile))";[Windows.Forms.Application]::DoEvents()
            try { $studioStream=[IO.File]::OpenRead($studioFile) } catch { throw ('Dosya okunamadı: '+$studioFile+'. OneDrive kullanıyorsanız internet bağlantısını ve OneDrive oturumunu kontrol edin veya dosyayı Her zaman bu cihazda tut seçeneğiyle indirin. '+$_.Exception.Message) }
            try {
                $studioBuffer=New-Object byte[] (4MB);$studioOffset=0L
                do {
                    $studioRead=$studioStream.Read($studioBuffer,0,$studioBuffer.Length)
                    $studioFinal=$studioStream.Position -eq $studioStream.Length
                    $studioPiece=New-Object byte[] $studioRead
                    if($studioRead -gt 0){[Array]::Copy($studioBuffer,$studioPiece,$studioRead)}
                    $studioContent=New-Object Net.Http.ByteArrayContent -ArgumentList (,$studioPiece)
                    try {
                        $studioUploadUrl=$studioConfig.server+'/api/desktop-chunk?path='+[Uri]::EscapeDataString($studioRemote)+'&receipt='+$studioReceipt.id+'&offset='+$studioOffset+'&final='+[int]$studioFinal
                        $studioTask=$studioClient.PostAsync($studioUploadUrl,$studioContent)
                        while(-not $studioTask.IsCompleted){[Windows.Forms.Application]::DoEvents();Start-Sleep -Milliseconds 100}
                        $studioResponse=$studioTask.GetAwaiter().GetResult()
                        try {if(-not $studioResponse.IsSuccessStatusCode){throw $studioResponse.Content.ReadAsStringAsync().GetAwaiter().GetResult()}}finally{$studioResponse.Dispose()}
                    } finally {$studioContent.Dispose()}
                    $studioOffset+=$studioRead
                } while(-not $studioFinal)
            } finally {$studioStream.Dispose()}
        }
        Studio-Api '/api/desktop-finish' @{receipt=$studioReceipt.id;directories=@($studioDirectories.ToArray())} | Out-Null
    } finally { $studioClient.Dispose();$studioProgress.Close();$studioProgress.Dispose() }
    [Windows.Forms.MessageBox]::Show("$studioDone dosya Drive'a eklendi; klasör yapısı oluşturuldu. Yerel dosyalarınız korunuyor. Atlanan bağlantı: $studioSkipped.",'StudioDrive') | Out-Null
} catch { [Windows.Forms.MessageBox]::Show($_.Exception.Message,'StudioDrive işlemi tamamlanamadı') | Out-Null;exit 1 }

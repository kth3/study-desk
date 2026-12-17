[CmdletBinding()]
param([string]$InstallRoot = (Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'StudyDesk'))
$ErrorActionPreference='Stop'
$key='HKCU:\Software\Google\Chrome\NativeMessagingHosts\org.studydesk.local'
$expected=Join-Path ([IO.Path]::GetFullPath($InstallRoot)) 'app\host\org.studydesk.local.json'
if (Test-Path -LiteralPath $key) {
    $entry=Get-Item -LiteralPath $key
    if ($entry.GetValue('') -ne $expected -or $entry.ValueCount -ne 1 -or $entry.SubKeyCount) {throw 'Registration differs; left intact.'}
    Remove-Item -LiteralPath $key
}
Write-Output 'Native host unregistered. Remove Study Desk in chrome://extensions. All files and study data remain intact.'

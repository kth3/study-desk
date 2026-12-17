[CmdletBinding()]
param([switch]$RealCodex,[string]$Package,[string]$TestFolder=[IO.Path]::GetTempPath())
$ErrorActionPreference='Stop'
$tag=[guid]::NewGuid().ToString('N')
$root=Join-Path $TestFolder "study desk test $tag"
if (-not $Package) { $Package=Join-Path (Get-Location).Path 'install' }
$installer=Join-Path $Package 'Install.ps1'
$cli=(Get-Command node.exe).Source
if ($RealCodex) { & $installer -InstallRoot $root -NoRegister }
else { & $installer -InstallRoot $root -NoRegister -CodexPath $cli -ClaudePath $cli }
$testName="org.studydesk.test_$tag"
$ext=Join-Path $root 'app\extension'
$bridge=Join-Path $root 'app\host'
$nativeFile=Join-Path $bridge 'org.studydesk.local.json'
$utf8=[Text.UTF8Encoding]::new($false)
foreach ($path in @($nativeFile,(Join-Path $ext 'app.js'))) {
    $original=[IO.File]::ReadAllText($path,$utf8)
    if (!$original.Contains('org.studydesk.local')) {throw 'Unexpected host name.'}
    [IO.File]::WriteAllText($path,$original.Replace('org.studydesk.local',$testName),$utf8)
}
$configPath=Join-Path $bridge 'config.local.json'
$config=[IO.File]::ReadAllText($configPath,$utf8) | ConvertFrom-Json
if (-not $RealCodex) {
    $fake=(Resolve-Path 'tests\fake-cli.mjs').Path
    $config.codex=[ordered]@{file=$cli;args=@($fake)}
    $config.claude=[ordered]@{file=$cli;args=@($fake)}
    [IO.File]::WriteAllText($configPath,($config | ConvertTo-Json -Depth 6),$utf8)
}
$registered=@()
try {
    foreach ($browser in @('Google\Chrome','Google\Chrome for Testing','Chromium')) {
        $key="HKCU:\Software\$browser\NativeMessagingHosts\$testName"
        if (Test-Path -LiteralPath $key) {throw 'Test host collision'}
        New-Item -Path $key -Force | Out-Null
        $registered+=$key
        Set-Item -LiteralPath $key -Value $nativeFile
    }
    $mode=if ($RealCodex) {'live'} else {'test'}
    & $cli tests/native.mjs $root $mode
    if ($LASTEXITCODE -ne 0) {throw 'Native browser test failed.'}
} finally {
    foreach ($key in $registered) {
        $check=Get-Item -LiteralPath $key
        if ($check.GetValue('') -eq $nativeFile -and $check.SubKeyCount -eq 0 -and $check.ValueCount -eq 1) { Remove-Item -LiteralPath $key }
    }
}

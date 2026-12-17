[CmdletBinding()]
param(
    [string]$InstallRoot = (Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'StudyDesk'),
    [string]$DataRoot,
    [string]$CodexPath,
    [string]$ClaudePath,
    [switch]$NoRegister
)
$ErrorActionPreference = 'Stop'
$utf8 = [Text.UTF8Encoding]::new($false)
$name = 'org.studydesk.local'
$source = $PSScriptRoot
if (-not (Test-Path -LiteralPath (Join-Path $source 'extension\manifest.json'))) {
    $source = Join-Path (Split-Path $PSScriptRoot -Parent) 'dist'
}
$manifestPath = Join-Path $source 'extension\manifest.json'
if (-not (Test-Path -LiteralPath $manifestPath)) { throw 'Download the release ZIP, or run npm ci and npm run build in the source folder first.' }
$node = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$major = (& $node --version).TrimStart("v").Split(".")[0]
if ([int]$major -lt 24) { throw 'Node.js 24+ is required.' }
$manifest = [IO.File]::ReadAllText($manifestPath,$utf8) | ConvertFrom-Json
$sha = [Security.Cryptography.SHA256]::Create()
try {
    $digest = $sha.ComputeHash([Convert]::FromBase64String($manifest.key))
    $extensionId = -join ($digest[0..15] | ForEach-Object { [char](97+($_ -shr 4)); [char](97+($_ -band 15)) })
} finally { $sha.Dispose() }
if ($extensionId -cnotmatch '^[a-p]{32}$') {throw 'Invalid extension key.'}
function Resolve-StudyCli([string]$Tool,[string]$Explicit) {
    if ($Explicit) {
        $exe = (Resolve-Path -LiteralPath $Explicit).Path
        if ([IO.Path]::GetExtension($exe) -ine '.exe') {throw 'Expected an executable file.'}
        return [ordered]@{file=$exe;args=@()}
    }
    $npm = Join-Path ([Environment]::GetFolderPath('ApplicationData')) 'npm\node_modules'
    if ($Tool -eq 'codex') {
        $files = @(Get-ChildItem -Path "$npm\@openai\codex\node_modules\@openai\codex-win32-*\vendor\*\bin\codex.exe" -ErrorAction SilentlyContinue)
        if ($files.Count) { return [ordered]@{file=$files[0].FullName;args=@()} }
    }
    $cli = Get-Command "$Tool.exe" -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cli) { return [ordered]@{file=$cli.Source;args=@()} }
    $entry = if ($Tool -eq 'codex') {'@openai\codex\bin\codex.js'} else {'@anthropic-ai\claude-code\cli.js'}
    $script = Join-Path $npm $entry
    if (Test-Path -LiteralPath $script) {return [ordered]@{file=$node;args=@($script)}}
    if ($Tool -eq 'claude') {
        $local = [Environment]::GetFolderPath('LocalApplicationData')
        $desktop = Get-ChildItem -Path "$local\Claude-Data\*\claude-code\*\*\claude.exe" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if ($desktop) {return [ordered]@{file=$desktop.FullName;args=@()}}
    }
    return $null
}
$codex = Resolve-StudyCli 'codex' $CodexPath
$claude = Resolve-StudyCli 'claude' $ClaudePath
if (-not ($codex -or $claude)) {throw 'Install and sign in to Codex CLI OR Claude Code first. For an offline demo open extension\index.html.'}
$root = [IO.Path]::GetFullPath($InstallRoot)
$app = Join-Path $root 'app'
$ext = Join-Path $app 'extension'
$bridge = Join-Path $app 'host'
$settings = Join-Path $bridge 'config.local.json'
if (-not $DataRoot) {
    if (Test-Path -LiteralPath $settings) { $DataRoot = ([IO.File]::ReadAllText($settings,$utf8) | ConvertFrom-Json).folder }
    else { $DataRoot = Join-Path $root 'Learning' }
}
$folder=[IO.Path]::GetFullPath($DataRoot)
if (($folder+'\').StartsWith(($app+'\'),[StringComparison]::OrdinalIgnoreCase)) { throw 'Keep data outside the app folder.' }
$key="HKCU:\Software\Google\Chrome\NativeMessagingHosts\$name"
$nativeFile=Join-Path $bridge "$name.json"
if (-not $NoRegister -and (Test-Path -LiteralPath $key) -and ((Get-Item -LiteralPath $key).GetValue('') -ne $nativeFile)) {
    throw 'Another Study Desk installation is registered. Reuse its InstallRoot or unregister it first.'
}
foreach ($dir in $root,$app,$ext,$bridge,$folder) {
    [void][IO.Directory]::CreateDirectory($dir)
    if ((Get-Item -LiteralPath $dir -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Use a regular, non-linked application and data folder.'}
}
foreach ($f in 'index.html','app.js','styles.css','manifest.json','worker.js','icon16.png','icon32.png','icon48.png','icon128.png') {
    Copy-Item -LiteralPath (Join-Path $source "extension\$f") -Destination (Join-Path $ext $f) -Force
}
Copy-Item -LiteralPath (Join-Path $source 'host\desk.cjs') -Destination (Join-Path $bridge 'desk.cjs') -Force
foreach ($f in 'THIRD-PARTY.txt','LICENSE','README.md') {
    $from=Join-Path $source $f
    if (Test-Path -LiteralPath $from) {Copy-Item -LiteralPath $from -Destination (Join-Path $app $f) -Force}
}
$coach=Join-Path $folder 'coach'
[void][IO.Directory]::CreateDirectory($coach)
if ((Get-Item -LiteralPath $coach -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Use a regular coach directory.'}
Copy-Item -LiteralPath (Join-Path $source 'host\coach.cjs') -Destination (Join-Path $coach 'coach.cjs') -Force
$config=[ordered]@{extensionId=$extensionId;folder=$folder;codex=$codex;claude=$claude}
[IO.File]::WriteAllText($settings,($config | ConvertTo-Json -Depth 5),$utf8)
$launcher=Join-Path $bridge 'launch.cmd'
if ($node.Contains('%')) {throw 'The Node.js path must not include a percent sign.'}
$body="@echo off`r`nchcp 65001 >nul`r`n"+'"'+$node+'" --no-warnings "%~dp0desk.cjs" "%~1"'+"`r`n"
[IO.File]::WriteAllText($launcher,$body,$utf8)
$registration=[ordered]@{name=$name;description='Study Desk local host';path=$launcher;type='stdio';allowed_origins=@("chrome-extension://$extensionId/")}
[IO.File]::WriteAllText($nativeFile,($registration|ConvertTo-Json -Depth 4),$utf8)
if (-not $NoRegister) {
    if (-not (Test-Path -LiteralPath $key)) { New-Item -Path $key -Force | Out-Null }
    Set-Item -LiteralPath $key -Value $nativeFile
    if ((Get-Item -LiteralPath $key).GetValue('') -ne $nativeFile) { throw 'Native host registration failed.' }
}
Write-Output "Study Desk $($manifest.version) | Codex: $([bool]$codex) | Claude: $([bool]$claude)"
Write-Output "Data: $folder"
Write-Output "Chrome > chrome://extensions > Developer mode > Load unpacked:"
Write-Output $ext
Write-Output "Open: chrome-extension://$extensionId/index.html"

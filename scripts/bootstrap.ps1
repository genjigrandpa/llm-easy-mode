# First-run check and launcher for Windows (started by Start-Windows.bat).
#
# What it does, in order:
#   1. Looks for Node.js (the small program that runs the chat page). If it is missing or too
#      old, downloads a private copy into app-data\node. Nothing is installed system-wide and
#      no administrator rights are needed.
#   2. Starts llm-chat\server.js in easy mode. That program downloads the AI engine
#      (llama.cpp) on first use, opens the browser, and shows progress in the chat page.
#
# Keep this file plain ASCII: Windows PowerShell 5.1 misreads other characters.

$ErrorActionPreference = 'Stop'
$NodeVersion = 'v24.23.0'   # private copy fetched only when no suitable Node.js is installed
$MinNodeMajor = 20

$Root = Split-Path -Parent $PSScriptRoot
$Data = if ($env:LLM_DATA_DIR) { $env:LLM_DATA_DIR } else { Join-Path $Root 'app-data' }
Set-Location -LiteralPath $Root

function Stop-WithProblem([string]$Problem, [string[]]$Steps) {
  Write-Host ''
  Write-Host "PROBLEM: $Problem" -ForegroundColor Red
  Write-Host ''
  Write-Host 'What to do next:'
  foreach ($s in $Steps) { Write-Host "  $s" }
  exit 1
}

function Test-Node([string]$Exe) {
  try {
    & $Exe -e "process.exit(Number(process.versions.node.split('.')[0]) >= $MinNodeMajor ? 0 : 1)" 2>$null | Out-Null
    return ($LASTEXITCODE -eq 0)
  } catch {
    return $false
  }
}

function Get-File([string]$Url, [string]$Dest) {
  $curl = Join-Path $env:SystemRoot 'System32\curl.exe'
  if (Test-Path -LiteralPath $curl) {
    & $curl -fL --progress-bar -o $Dest $Url
    if ($LASTEXITCODE -ne 0) { throw "download failed (curl code $LASTEXITCODE)" }
  } else {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -Uri $Url -OutFile $Dest -UseBasicParsing
  }
}

function Install-Node {
  $cpu = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
  $arch = switch ($cpu) { 'AMD64' { 'x64' } 'ARM64' { 'arm64' } default { $null } }
  if (-not $arch) { throw "this app needs a 64-bit version of Windows (found: $cpu)" }

  $dir = Join-Path $Data 'node'
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $tmp = Join-Path $dir 'node.exe.download'
  $base = "https://nodejs.org/dist/$NodeVersion"

  Write-Host "  Downloading Node.js $NodeVersion (about 90 MB, one time only)..."
  Get-File "$base/win-$arch/node.exe" $tmp

  $sums = Join-Path $dir 'SHASUMS256.txt'
  Get-File "$base/SHASUMS256.txt" $sums
  $line = Select-String -LiteralPath $sums -Pattern "  win-$arch/node.exe" -SimpleMatch | Select-Object -First 1
  $got = (Get-FileHash -LiteralPath $tmp -Algorithm SHA256).Hash.ToLower()
  if (-not $line -or ($line.Line.Split(' ')[0].ToLower() -ne $got)) {
    Remove-Item -LiteralPath $tmp -Force
    throw 'the download did not match its published checksum, so it was thrown away'
  }
  Remove-Item -LiteralPath $sums -Force
  $exe = Join-Path $dir 'node.exe'
  Move-Item -LiteralPath $tmp -Destination $exe -Force
  return $exe
}

Write-Host '=============================================='
Write-Host '  Local AI Chat - easy mode'
Write-Host '=============================================='
Write-Host ''
Write-Host 'Step 1 of 2: Checking for Node.js (the small program that runs the chat page)...'

$Node = $null
$private = Join-Path $Data 'node\node.exe'
$installed = Join-Path $env:ProgramFiles 'nodejs\node.exe'
if (Test-Node 'node') {
  $Node = 'node'
  Write-Host '  Found on this computer.'
} elseif ((Test-Path -LiteralPath $installed) -and (Test-Node $installed)) {
  $Node = $installed
  Write-Host '  Found on this computer.'
} elseif ((Test-Path -LiteralPath $private) -and (Test-Node $private)) {
  $Node = $private
  Write-Host '  Found the private copy in app-data\node.'
} else {
  Write-Host "  Not found (or older than version $MinNodeMajor). Getting a private copy for this app."
  Write-Host '  It goes into the app-data folder only; nothing else on the computer changes.'
  try {
    $Node = Install-Node
    if (-not (Test-Node $Node)) { throw 'the downloaded copy did not run' }
    Write-Host '  Done.'
  } catch {
    Stop-WithProblem "Node.js could not be downloaded automatically ($($_.Exception.Message))." @(
      '1. Check that this computer is connected to the internet, then double-click Start-Windows.bat again.',
      '2. If that does not help: open https://nodejs.org in your browser, download the',
      '   installer marked "LTS", run it, then double-click Start-Windows.bat again.'
    )
  }
}

New-Item -ItemType Directory -Force -Path (Join-Path $Root 'llm-models') | Out-Null

Write-Host ''
Write-Host 'Step 2 of 2: Starting the chat. Your browser will open in a moment.'
Write-Host '  (The first start also downloads the AI engine; the browser page shows the progress.)'

& $Node (Join-Path $Root 'llm-chat\server.js') --easy
$code = $LASTEXITCODE
if ($code -ne 0) {
  Stop-WithProblem "The chat app stopped with an error (code $code)." @(
    '1. Read the messages above this line; they usually name the cause.',
    '2. Double-click Start-Windows.bat again.',
    '3. If it keeps failing, see the Troubleshooting section of README.md.'
  )
}
exit 0

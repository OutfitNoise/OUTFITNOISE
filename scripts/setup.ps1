# Writes the .env for docker-compose.yml, with its own random values for each installation. For Windows PowerShell 5.1 and PowerShell 7.
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Image ghcr.io/account/outfitnoise:1.2.3 [-Url https://clothes.example.org] [-Port 3000] [-Dir folder]
# An existing .env always stays as it is. If something is missing in it, the script stops and creates nothing new:
# With a new key, stored photos and API keys would be lost.
param([string]$Image = $env:GARDEROBE_IMAGE, [string]$Url = '', [string]$Port = '3000', [string]$Dir = '')
Set-StrictMode -Version 2
# Paths with special characters in messages, also in the console of Windows PowerShell 5.1.
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$ErrorActionPreference = 'Stop'

function Stop-Setup([string[]]$Lines) { foreach ($line in $Lines) { [Console]::Error.WriteLine($line) }; exit 1 }

if (-not $Dir) { $Dir = Split-Path -Parent $PSScriptRoot }
if (-not (Test-Path -LiteralPath $Dir -PathType Container)) { Stop-Setup "The folder $Dir does not exist." }
$Dir = (Resolve-Path -LiteralPath $Dir).ProviderPath
$target = Join-Path $Dir '.env'
$required = 'GARDEROBE_IMAGE', 'BETTER_AUTH_URL', 'BETTER_AUTH_SECRET', 'SETUP_TOKEN', 'ENCRYPTION_KEY', 'MEDIA_ENCRYPTION_KEY', 'DB_PASSWORD', 'AUTH_DB_PASSWORD', 'POSTGRES_USER', 'POSTGRES_PASSWORD'

if (Test-Path -LiteralPath $target) {
  try { $lines = [IO.File]::ReadAllLines($target) } catch { Stop-Setup "$target cannot be read. Nothing was changed." }
  $missing = @($required | Where-Object { $name = $_; -not ($lines -cmatch "^\s*(export\s+)?$name=[`"']?[^`"'\s]") })
  if ($missing.Count) {
    Stop-Setup "$target is incomplete. Missing: $($missing -join ' ')",
      'Nothing was changed. Enter the old values from your backup, see docs/installation-docker-compose.md, section Restore.',
      'New keys would make existing photos and API keys unreadable, so this script creates none.'
  }
  Write-Output "$target is complete. Nothing was changed."
  exit 0
}

if (-not $Image) { Stop-Setup 'Name the image, for example: scripts\setup.ps1 -Image ghcr.io/account/outfitnoise:1.2.3' }
if ($Image -notmatch '\A[A-Za-z0-9._:/@-]+\z') { Stop-Setup 'This is not a valid image reference.' }
if ($Port -notmatch '\A[0-9]{1,5}\z' -or [int]$Port -lt 1 -or [int]$Port -gt 65535) { Stop-Setup 'The port must be between 1 and 65535.' }
if (-not $Url) { $Url = "http://localhost:$Port" }
if ($Url -notmatch '\Ahttps?://[A-Za-z0-9._-]+(:[0-9]+)?\z') { Stop-Setup 'The address must look like https://clothes.example.org, without a path.' }

# Volumes without .env mean: an installation ran here before, and its keys are not here now.
if (Get-Command docker -ErrorAction SilentlyContinue) {
  $project = $env:COMPOSE_PROJECT_NAME
  if (-not $project) { $project = ((Split-Path -Leaf $Dir).ToLowerInvariant() -replace '[^a-z0-9_-]', '') -replace '^[_-]*', '' }
  foreach ($volume in 'postgresql-data', 'garderobe-media') {
    # Docker reports a missing volume on stderr. PowerShell 5.1 must not take that for a failure.
    $ErrorActionPreference = 'SilentlyContinue'
    $null = & docker volume inspect "${project}_$volume" 2>&1
    $found = $LASTEXITCODE -eq 0
    $ErrorActionPreference = 'Stop'
    if ($found) {
      Stop-Setup "The volume ${project}_$volume already exists, but there is no $target.",
        'Nothing was changed. Restore the old .env from your backup, see docs/installation-docker-compose.md, section Restore.'
    }
  }
}

$random = [Security.Cryptography.RandomNumberGenerator]::Create()
function Get-Bytes([int]$Count) { $bytes = New-Object byte[] $Count; $random.GetBytes($bytes); return , $bytes }
function New-Secret([int]$Count = 32) { $bytes = Get-Bytes $Count; return -join ($bytes | ForEach-Object { $_.ToString('x2') }) }
function New-Key { $bytes = Get-Bytes 32; return [Convert]::ToBase64String($bytes) }

$content = @(
  '# Created by scripts/setup.ps1. This file contains every secret of the installation and does not belong in Git.'
  '# Back up ENCRYPTION_KEY and MEDIA_ENCRYPTION_KEY separately from the volumes: without them, API keys and photos are lost.'
  "GARDEROBE_IMAGE=$Image"
  "BETTER_AUTH_URL=$Url"
  'GARDEROBE_BIND=127.0.0.1'
  "GARDEROBE_PORT=$Port"
  "BETTER_AUTH_SECRET=$(New-Secret)"
  "SETUP_TOKEN=$(New-Secret)"
  "ENCRYPTION_KEY=$(New-Key)"
  "MEDIA_ENCRYPTION_KEY=$(New-Key)"
  "DB_PASSWORD=$(New-Secret)"
  "AUTH_DB_PASSWORD=$(New-Secret)"
  "POSTGRES_USER=admin_$(New-Secret 6)"
  "POSTGRES_PASSWORD=$(New-Secret)"
) -join "`n"

$temporary = Join-Path $Dir ".env.new.$PID"
try {
  # First restrict the empty file, then write the secrets into it.
  [IO.File]::Open($temporary, 'CreateNew').Dispose()
  if ([Environment]::OSVersion.Platform -eq 'Win32NT') {
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $null = & icacls.exe $temporary /inheritance:r /grant:r "*${user}:F" '*S-1-5-18:F' '*S-1-5-32-544:F'
  } else {
    & chmod 600 $temporary
  }
  if ($LASTEXITCODE -ne 0) { throw 'permissions' }
  [IO.File]::WriteAllText($temporary, "$content`n", (New-Object Text.UTF8Encoding $false))
  # Move never replaces an existing file. So .env exists either completely or not at all, even with two runs at once.
  [IO.File]::Move($temporary, $target)
} catch {
  Stop-Setup "$target could not be created. Nothing was changed."
} finally {
  if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
}

Write-Output "$target was created."
Write-Output '1. Save ENCRYPTION_KEY and MEDIA_ENCRYPTION_KEY in your password manager now.'
Write-Output '2. Start with: docker compose up -d --wait'
Write-Output "3. Open $Url. The setup code is in .env, under SETUP_TOKEN."

# Schreibt die .env für docker-compose.yml, mit eigenen Zufallswerten für jede Installation. Für Windows PowerShell 5.1 und PowerShell 7.
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Image ghcr.io/konto/outfitnoise:1.2.3 [-Url https://kleider.example.org] [-Port 3000] [-Dir Ordner]
# Eine vorhandene .env bleibt immer unverändert. Fehlt darin etwas, bricht das Skript ab und erzeugt nichts neu:
# Mit einem neuen Schlüssel wären gespeicherte Fotos und API-Keys verloren.
param([string]$Image = $env:GARDEROBE_IMAGE, [string]$Url = '', [string]$Port = '3000', [string]$Dir = '')
Set-StrictMode -Version 2
# Umlaute in Meldungen, auch in der Konsole von Windows PowerShell 5.1.
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$ErrorActionPreference = 'Stop'

function Stop-Setup([string[]]$Lines) { foreach ($line in $Lines) { [Console]::Error.WriteLine($line) }; exit 1 }

if (-not $Dir) { $Dir = Split-Path -Parent $PSScriptRoot }
if (-not (Test-Path -LiteralPath $Dir -PathType Container)) { Stop-Setup "Den Ordner $Dir gibt es nicht." }
$Dir = (Resolve-Path -LiteralPath $Dir).ProviderPath
$target = Join-Path $Dir '.env'
$required = 'GARDEROBE_IMAGE', 'BETTER_AUTH_URL', 'BETTER_AUTH_SECRET', 'SETUP_TOKEN', 'ENCRYPTION_KEY', 'MEDIA_ENCRYPTION_KEY', 'DB_PASSWORD', 'AUTH_DB_PASSWORD', 'POSTGRES_USER', 'POSTGRES_PASSWORD'

if (Test-Path -LiteralPath $target) {
  try { $lines = [IO.File]::ReadAllLines($target) } catch { Stop-Setup "$target lässt sich nicht lesen. Es wurde nichts geändert." }
  $missing = @($required | Where-Object { $name = $_; -not ($lines -cmatch "^\s*(export\s+)?$name=[`"']?[^`"'\s]") })
  if ($missing.Count) {
    Stop-Setup "$target ist unvollständig. Es fehlt: $($missing -join ' ')",
      'Es wurde nichts geändert. Trage die alten Werte aus deiner Sicherung ein, siehe docs/installation-docker-compose.md, Abschnitt Wiederherstellen.',
      'Neue Schlüssel würden vorhandene Fotos und API-Keys unlesbar machen, deshalb erzeugt das Skript keine.'
  }
  Write-Output "$target ist vollständig. Es wurde nichts geändert."
  exit 0
}

if (-not $Image) { Stop-Setup 'Gib das Image an, zum Beispiel: scripts\setup.ps1 -Image ghcr.io/konto/outfitnoise:1.2.3' }
if ($Image -notmatch '\A[A-Za-z0-9._:/@-]+\z') { Stop-Setup 'Das ist keine gültige Image-Angabe.' }
if ($Port -notmatch '\A[0-9]{1,5}\z' -or [int]$Port -lt 1 -or [int]$Port -gt 65535) { Stop-Setup 'Der Port muss zwischen 1 und 65535 liegen.' }
if (-not $Url) { $Url = "http://localhost:$Port" }
if ($Url -notmatch '\Ahttps?://[A-Za-z0-9._-]+(:[0-9]+)?\z') { Stop-Setup 'Die Adresse muss wie https://kleider.example.org aussehen, ohne Pfad.' }

# Volumes ohne .env heißen: Hier lief schon eine Installation, und ihre Schlüssel sind gerade nicht da.
if (Get-Command docker -ErrorAction SilentlyContinue) {
  $project = $env:COMPOSE_PROJECT_NAME
  if (-not $project) { $project = ((Split-Path -Leaf $Dir).ToLowerInvariant() -replace '[^a-z0-9_-]', '') -replace '^[_-]*', '' }
  foreach ($volume in 'postgresql-data', 'garderobe-media') {
    # Ein fehlendes Volume meldet docker auf stderr. Unter PowerShell 5.1 darf das nicht als Abbruch zählen.
    $ErrorActionPreference = 'SilentlyContinue'
    $null = & docker volume inspect "${project}_$volume" 2>&1
    $found = $LASTEXITCODE -eq 0
    $ErrorActionPreference = 'Stop'
    if ($found) {
      Stop-Setup "Es gibt schon das Volume ${project}_$volume, aber keine $target.",
        'Es wurde nichts geändert. Stelle die alte .env aus deiner Sicherung wieder her, siehe docs/installation-docker-compose.md, Abschnitt Wiederherstellen.'
    }
  }
}

$random = [Security.Cryptography.RandomNumberGenerator]::Create()
function Get-Bytes([int]$Count) { $bytes = New-Object byte[] $Count; $random.GetBytes($bytes); return , $bytes }
function New-Secret([int]$Count = 32) { $bytes = Get-Bytes $Count; return -join ($bytes | ForEach-Object { $_.ToString('x2') }) }
function New-Key { $bytes = Get-Bytes 32; return [Convert]::ToBase64String($bytes) }

$content = @(
  '# Von scripts/setup.ps1 erzeugt. Diese Datei enthält alle Geheimnisse der Installation und gehört nicht in Git.'
  '# ENCRYPTION_KEY und MEDIA_ENCRYPTION_KEY getrennt von den Volumes sichern: Ohne sie sind API-Keys und Fotos verloren.'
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

$temporary = Join-Path $Dir ".env.neu.$PID"
try {
  # Erst die leere Datei sperren, dann die Geheimnisse hineinschreiben.
  [IO.File]::Open($temporary, 'CreateNew').Dispose()
  if ([Environment]::OSVersion.Platform -eq 'Win32NT') {
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $null = & icacls.exe $temporary /inheritance:r /grant:r "*${user}:F" '*S-1-5-18:F' '*S-1-5-32-544:F'
  } else {
    & chmod 600 $temporary
  }
  if ($LASTEXITCODE -ne 0) { throw 'Rechte' }
  [IO.File]::WriteAllText($temporary, "$content`n", (New-Object Text.UTF8Encoding $false))
  # Move ersetzt nie eine vorhandene Datei. So gibt es .env entweder ganz oder gar nicht, auch bei zwei Läufen zugleich.
  [IO.File]::Move($temporary, $target)
} catch {
  Stop-Setup "$target ließ sich nicht anlegen. Es wurde nichts geändert."
} finally {
  if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
}

Write-Output "$target ist angelegt."
Write-Output '1. Sichere ENCRYPTION_KEY und MEDIA_ENCRYPTION_KEY jetzt in deinem Passwortmanager.'
Write-Output '2. Starte mit: docker compose up -d --wait'
Write-Output "3. Öffne $Url. Der Einrichtungscode steht in .env unter SETUP_TOKEN."

[CmdletBinding()]
param(
  [switch]$NoPopup
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$scriptPath = Join-Path $PSScriptRoot 'serve-apk-lan.mjs'

function Find-LanServerProcesses {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*serve-apk-lan.mjs*' }
}

function Show-Popup {
  param(
    [string]$Message,
    [string]$Title,
    [string]$Buttons = 'OK',
    [string]$Icon = 'Information'
  )
  Add-Type -AssemblyName System.Windows.Forms
  $btnEnum = [System.Windows.Forms.MessageBoxButtons]::$Buttons
  $iconEnum = [System.Windows.Forms.MessageBoxIcon]::$Icon
  return [System.Windows.Forms.MessageBox]::Show($Message, $Title, $btnEnum, $iconEnum)
}

$running = @(Find-LanServerProcesses)
if ($running.Count -gt 0) {
  foreach ($proc in $running) {
    Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
  }
  Write-Output 'STATUS=STOPPED'
  if (-not $NoPopup) {
    [void](Show-Popup -Message "Servidor Wi-Fi DESACTIVADO.`n`nYa no consume recursos ni acepta conexiones en tu red local." -Title 'Compartir Wi-Fi' -Buttons 'OK' -Icon 'Information')
  }
  exit 0
}

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
$nodeExe = if ($nodeCmd) { $nodeCmd.Source } else { 'C:\Program Files\nodejs\node.exe' }
if (-not (Test-Path $nodeExe)) {
  $msg = "No se encontró Node.js en $nodeExe"
  Write-Error $msg
  if (-not $NoPopup) {
    [void](Show-Popup -Message $msg -Title 'Compartir Wi-Fi · Error' -Buttons 'OK' -Icon 'Error')
  }
  exit 1
}

$null = Start-Process -FilePath $nodeExe -ArgumentList "`"$scriptPath`"" -WorkingDirectory $repoRoot -WindowStyle Hidden

$status = $null
$deadline = (Get-Date).AddSeconds(5)
while ((Get-Date) -lt $deadline -and -not $status) {
  Start-Sleep -Milliseconds 150
  for ($p = 8088; $p -le 8098; $p++) {
    try {
      $resp = Invoke-RestMethod "http://127.0.0.1:$p/api/status" -TimeoutSec 1 -ErrorAction Stop
      if ($resp -and $resp.running) {
        $status = $resp
        break
      }
    }
    catch {
      # keep polling
    }
  }
}

if (-not $status) {
  $errMsg = 'El servidor no respondió tras iniciar. Revisa que no esté bloqueado.'
  Write-Output 'STATUS=ERROR'
  if (-not $NoPopup) {
    [void](Show-Popup -Message $errMsg -Title 'Compartir Wi-Fi · Error' -Buttons 'OK' -Icon 'Error')
  }
  exit 1
}

try {
  Set-Clipboard -Value $status.primaryUrl
}
catch {
  # ignore clipboard failure
}

Write-Output "STATUS=STARTED URL=$($status.primaryUrl) PORT=$($status.port) PID=$($status.pid)"

if (-not $NoPopup) {
  $text = @(
    'Servidor Wi-Fi ACTIVADO'
    ''
    "Móvil (Wi-Fi): $($status.primaryUrl)"
    "Subir archivos desde PC: $($status.localUrl)"
    ''
    'El enlace para el móvil ya se copió al portapapeles.'
    'Vuelve a abrir este acceso directo para desactivarlo.'
    ''
    '¿Quieres abrir el panel de archivos en tu navegador ahora?'
  ) -join "`n"

  $answer = Show-Popup -Message $text -Title 'Compartir Wi-Fi' -Buttons 'YesNo' -Icon 'Information'
  if ($answer -eq [System.Windows.Forms.DialogResult]::Yes) {
    Start-Process $status.localUrl
  }
}

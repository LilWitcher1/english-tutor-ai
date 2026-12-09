[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$InstallDir = if ($env:KOKORO_TTS_HOME -and $env:KOKORO_TTS_HOME.Trim()) {
  $env:KOKORO_TTS_HOME.Trim()
} else {
  Join-Path $env:LOCALAPPDATA 'EnglishTutorKokoro'
}

$ModelsDir = Join-Path $InstallDir 'models'
$VenvDir = Join-Path $InstallDir 'venv'
$VenvPython = Join-Path $VenvDir 'Scripts\python.exe'
$WorkerDest = Join-Path $InstallDir 'kokoro_worker.py'
$ModelDest = Join-Path $ModelsDir 'kokoro-v1.0.onnx'
$VoicesDest = Join-Path $ModelsDir 'voices-v1.0.bin'

$WorkerFallbackUrl = 'https://raw.githubusercontent.com/LilWitcher1/english-tutor-ai/main/desktop/scripts/kokoro_worker.py'
$ModelFallbackUrl = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx'
$VoicesFallbackUrl = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin'
$PythonInstallerUrl = 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-amd64.exe'

function Write-Step {
  param([string]$Message)
  Write-Host "`n$Message" -ForegroundColor Cyan
}

function Invoke-DownloadFile {
  param(
    [string]$Url,
    [string]$Destination
  )
  $curl = Get-Command curl.exe -ErrorAction SilentlyContinue
  if ($curl) {
    & $curl.Source -L --fail --retry 3 --progress-bar $Url -o $Destination
    if ($LASTEXITCODE -eq 0 -and (Test-Path $Destination) -and ((Get-Item $Destination).Length -gt 0)) {
      return
    }
  }
  Invoke-WebRequest -Uri $Url -OutFile $Destination -UseBasicParsing
}

function Copy-Or-DownloadAsset {
  param(
    [string]$Label,
    [string]$LocalSource,
    [string]$Destination,
    [string]$FallbackUrl
  )
  if ((Test-Path $LocalSource) -and ((Get-Item $LocalSource).Length -gt 0)) {
    $srcLen = (Get-Item $LocalSource).Length
    if ((Test-Path $Destination) -and ((Get-Item $Destination).Length -eq $srcLen)) {
      Write-Host "  - $Label ya está actualizado en destino." -ForegroundColor DarkGray
      return
    }
    Write-Host "  - Copiando $Label desde el paquete local..."
    Copy-Item -Path $LocalSource -Destination $Destination -Force
    return
  }

  if ((Test-Path $Destination) -and ((Get-Item $Destination).Length -gt 0)) {
    Write-Host "  - $Label ya existe en destino." -ForegroundColor DarkGray
    return
  }

  Write-Host "  - Descargando $Label..."
  Invoke-DownloadFile -Url $FallbackUrl -Destination $Destination
}

function Test-Python312Exe {
  param([string]$ExePath)
  if (-not $ExePath -or -not (Test-Path $ExePath)) {
    return $false
  }
  try {
    $out = & $ExePath -c "import sys, struct; print('OK' if sys.version_info[:2]==(3,12) and struct.calcsize('P')==8 else 'NO')" 2>$null
    return ($LASTEXITCODE -eq 0 -and ($out -join '').Trim() -eq 'OK')
  } catch {
    return $false
  }
}

function Find-Python312 {
  $pyCmd = Get-Command py.exe -ErrorAction SilentlyContinue
  if ($pyCmd) {
    try {
      $resolved = & $pyCmd.Source -3.12 -c "import sys, struct; print(sys.executable) if sys.version_info[:2]==(3,12) and struct.calcsize('P')==8 else sys.exit(1)" 2>$null
      if ($LASTEXITCODE -eq 0 -and $resolved) {
        $candidate = ($resolved | Select-Object -First 1).ToString().Trim()
        if (Test-Python312Exe $candidate) {
          return $candidate
        }
      }
    } catch {
      # continue searching
    }
  }

  $candidates = @(
    (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python312\python.exe'),
    'C:\Python312\python.exe',
    (Join-Path $env:ProgramFiles 'Python312\python.exe')
  )
  foreach ($candidate in $candidates) {
    if (Test-Python312Exe $candidate) {
      return $candidate
    }
  }

  $pythonCmds = Get-Command python.exe -All -ErrorAction SilentlyContinue
  foreach ($cmd in $pythonCmds) {
    if (Test-Python312Exe $cmd.Source) {
      return $cmd.Source
    }
  }

  return $null
}

function Ensure-Python312 {
  $found = Find-Python312
  if ($found) {
    Write-Host "  - Python 3.12 (64-bit) encontrado en: $found" -ForegroundColor Green
    return $found
  }

  Write-Host '  - Python 3.12 (64-bit) no detectado. Instalando automáticamente...' -ForegroundColor Yellow

  $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
  if ($winget) {
    Write-Host '  - Probando instalación con winget (Python 3.12)...'
    & $winget.Source install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements
    $found = Find-Python312
    if ($found) {
      Write-Host "  - Python 3.12 instalado correctamente en: $found" -ForegroundColor Green
      return $found
    }
  }

  $installerPath = Join-Path $env:TEMP 'python-3.12.10-amd64.exe'
  Write-Host '  - Descargando instalador oficial de Python 3.12.10 (64-bit)...'
  Invoke-DownloadFile -Url $PythonInstallerUrl -Destination $installerPath

  Write-Host '  - Ejecutando instalador silencioso de Python 3.12.10...'
  $proc = Start-Process -FilePath $installerPath -ArgumentList '/quiet InstallAllUsers=0 PrependPath=1 Include_test=0' -Wait -PassThru
  if ($proc.ExitCode -ne 0) {
    throw "El instalador de Python 3.12 devolvió el código $($proc.ExitCode)."
  }

  $found = Find-Python312
  if (-not $found) {
    throw 'Se instaló Python, pero no se encontró python.exe 3.12 (64-bit). Cierra esta ventana, abre otra y vuelve a ejecutar Instalar-Kokoro.bat.'
  }

  Write-Host "  - Python 3.12 listo en: $found" -ForegroundColor Green
  return $found
}

try {
  Write-Host '============================================================' -ForegroundColor Cyan
  Write-Host '   Instalador automático de Kokoro TTS (English Tutor AI)   ' -ForegroundColor Cyan
  Write-Host '============================================================' -ForegroundColor Cyan

  Write-Step '[1/5] Preparando carpeta de destino...'
  New-Item -ItemType Directory -Force -Path $ModelsDir | Out-Null
  Write-Host "  - Carpeta: $InstallDir"

  Write-Step '[2/5] Copiando worker y modelos de voz Kokoro v1.0...'
  Copy-Or-DownloadAsset -Label 'kokoro_worker.py' -LocalSource (Join-Path $PSScriptRoot 'kokoro_worker.py') -Destination $WorkerDest -FallbackUrl $WorkerFallbackUrl
  Copy-Or-DownloadAsset -Label 'kokoro-v1.0.onnx (310 MB)' -LocalSource (Join-Path $PSScriptRoot 'models\kokoro-v1.0.onnx') -Destination $ModelDest -FallbackUrl $ModelFallbackUrl
  Copy-Or-DownloadAsset -Label 'voices-v1.0.bin (27 MB)' -LocalSource (Join-Path $PSScriptRoot 'models\voices-v1.0.bin') -Destination $VoicesDest -FallbackUrl $VoicesFallbackUrl

  Write-Step '[3/5] Verificando Python 3.12 (64-bit)...'
  $python312 = Ensure-Python312

  Write-Step '[4/5] Creando entorno virtual e instalando kokoro-onnx...'
  if (-not (Test-Python312Exe $VenvPython)) {
    if (Test-Path $VenvDir) {
      Write-Host '  - Recreando entorno virtual anterior...' -ForegroundColor Yellow
      Remove-Item -Path $VenvDir -Recurse -Force
    }
    Write-Host '  - Creando venv limpio...'
    & $python312 -m venv $VenvDir
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $VenvPython)) {
      throw 'No se pudo crear el entorno virtual de Python en venv\.'
    }
  } else {
    Write-Host '  - Entorno virtual venv ya existe y funciona con Python 3.12.' -ForegroundColor DarkGray
  }

  Write-Host '  - Actualizando pip...'
  & $VenvPython -m pip install --upgrade pip
  if ($LASTEXITCODE -ne 0) {
    throw 'Falló la actualización de pip. Comprueba tu conexión a Internet.'
  }

  Write-Host '  - Instalando kokoro-onnx (y dependencias onnxruntime/espeak)...'
  & $VenvPython -m pip install kokoro-onnx
  if ($LASTEXITCODE -ne 0) {
    throw 'Falló la instalación de kokoro-onnx. Comprueba tu conexión a Internet e inténtalo de nuevo.'
  }

  Write-Step '[5/5] Probando síntesis real de audio con Kokoro...'
  $testScript = @'
import sys
from kokoro_onnx import Kokoro

model_path, voices_path = sys.argv[1], sys.argv[2]
kokoro = Kokoro(model_path, voices_path)
samples, sr = kokoro.create("Hello, Kokoro is ready.", voice="af_heart", speed=1.0, lang="en-us")
print(f"OK samples={len(samples)} sample_rate={sr}")
'@
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $verifyOut = $testScript | & $VenvPython - $ModelDest $VoicesDest 2>&1
  $verifyCode = $LASTEXITCODE
  $ErrorActionPreference = $prevEap
  if ($verifyCode -ne 0) {
    $detail = ($verifyOut | Out-String).Trim()
    throw "Kokoro falló al cargar o generar audio: $detail"
  }
  $verifyLine = ($verifyOut | Select-Object -Last 1).ToString().Trim()
  Write-Host "  - Verificación completada: $verifyLine" -ForegroundColor Green

  Write-Host ''
  Write-Host '============================================================' -ForegroundColor Green
  Write-Host ' LISTO: Kokoro TTS quedó instalado y verificado en:' -ForegroundColor Green
  Write-Host " $InstallDir" -ForegroundColor Green
  Write-Host '' -ForegroundColor Green
  Write-Host ' Ya puedes abrir o reiniciar EnglishTutorAI-Windows-1.1.0.exe' -ForegroundColor Green
  Write-Host ' y activar Kokoro en Ajustes.' -ForegroundColor Green
  Write-Host '============================================================' -ForegroundColor Green
  exit 0
}
catch {
  Write-Host ''
  Write-Host '============================================================' -ForegroundColor Red
  Write-Host ' ERROR DURANTE LA INSTALACIÓN DE KOKORO TTS' -ForegroundColor Red
  Write-Host " $($_.Exception.Message)" -ForegroundColor Red
  Write-Host '' -ForegroundColor Red
  Write-Host ' Pistas rápidas:' -ForegroundColor Yellow
  Write-Host '  1. Necesitas conexión a Internet para descargar kokoro-onnx (pip).' -ForegroundColor Yellow
  Write-Host '  2. Si menciona error de DLL/onnxruntime, instala Microsoft' -ForegroundColor Yellow
  Write-Host '     Visual C++ Redistributable 2015-2022 (x64) desde microsoft.com.' -ForegroundColor Yellow
  Write-Host '============================================================' -ForegroundColor Red
  exit 1
}

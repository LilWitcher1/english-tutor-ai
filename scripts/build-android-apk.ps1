[CmdletBinding()]
param(
  [ValidateSet('share', 'preview')]
  [string]$Mode = 'share',

  [switch]$SkipPrebuild,

  [string]$Archs = 'arm64-v8a,armeabi-v7a'
)

$ErrorActionPreference = 'Stop'

function Resolve-Jdk17Path {
  $candidates = @()
  if ($env:JAVA_HOME) { $candidates += $env:JAVA_HOME }
  $candidates += (Get-ChildItem 'C:\Program Files\Eclipse Adoptium\jdk-17*' -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -ExpandProperty FullName)
  $candidates += (Get-ChildItem 'C:\Program Files\Java\jdk-17*' -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -ExpandProperty FullName)
  $candidates += (Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Java\jdk-17*') -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -ExpandProperty FullName)

  foreach ($dir in ($candidates | Where-Object { $_ } | Select-Object -Unique)) {
    $javaExe = Join-Path $dir 'bin\java.exe'
    if (Test-Path $javaExe) {
      $verOut = (& cmd /c "`"$javaExe`" -version 2>&1") -join "`n"
      if ($verOut -match '"17\.') {
        return $dir
      }
    }
  }
  throw 'No se encontró JDK 17 en el sistema. Instala Eclipse Temurin JDK 17 antes de compilar.'
}

function Resolve-AndroidSdkPath {
  $candidates = @(
    $env:ANDROID_HOME,
    $env:ANDROID_SDK_ROOT,
    (Join-Path $env:LOCALAPPDATA 'Android\Sdk'),
    'C:\Android\Sdk'
  ) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique

  foreach ($dir in $candidates) {
    if (Test-Path (Join-Path $dir 'platforms')) {
      return $dir
    }
  }
  throw 'No se encontró Android SDK. Verifica Android Studio o ANDROID_HOME.'
}

function Ensure-SigningConfig {
  param([string]$Jdk17Dir)

  $androidUserDir = Join-Path $env:USERPROFILE '.android'
  New-Item -ItemType Directory -Path $androidUserDir -Force | Out-Null

  $keystorePath = Join-Path $androidUserDir 'english-tutor-release.keystore'
  $propsPath = Join-Path $androidUserDir 'english-tutor-signing.properties'
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)

  if (-not (Test-Path $keystorePath) -or -not (Test-Path $propsPath)) {
    if (Test-Path $keystorePath) { Remove-Item $keystorePath -Force }
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
    $bytes = New-Object byte[] 28
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $pass = -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })

    $keytool = Join-Path $Jdk17Dir 'bin\keytool.exe'
    & $keytool -genkeypair `
      -storetype PKCS12 `
      -keystore $keystorePath `
      -alias 'english-tutor-key' `
      -keyalg RSA `
      -keysize 2048 `
      -validity 10000 `
      -storepass $pass `
      -keypass $pass `
      -dname 'CN=English Tutor AI, OU=Personal, O=Witcher, L=Local, C=ES' | Out-Null

    if ($LASTEXITCODE -ne 0) {
      throw "keytool falló al generar el keystore local (código $LASTEXITCODE)."
    }

    $escapedStore = $keystorePath.Replace('\', '/')
    $content = @(
      "storeFile=$escapedStore"
      "storePassword=$pass"
      'keyAlias=english-tutor-key'
      "keyPassword=$pass"
    ) -join "`n"
    [System.IO.File]::WriteAllText($propsPath, $content + "`n", $utf8NoBom)
    $pass = $null
    Write-Host "[APK] Keystore release generado en $keystorePath"
  }
  else {
    $raw = Get-Content $propsPath -Raw
    if ($raw.Length -gt 0 -and $raw[0] -eq [char]0xFEFF) {
      [System.IO.File]::WriteAllText($propsPath, $raw.TrimStart([char]0xFEFF), $utf8NoBom)
    }
  }
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

if (-not (Test-Path (Join-Path $repoRoot 'node_modules'))) {
  throw 'Falta node_modules. Ejecuta primero npm.cmd install en la raíz del proyecto.'
}

$jdk17 = Resolve-Jdk17Path
$sdkDir = Resolve-AndroidSdkPath

$env:JAVA_HOME = $jdk17
$env:ANDROID_HOME = $sdkDir
$env:ANDROID_SDK_ROOT = $sdkDir
$env:PATH = "$jdk17\bin;$sdkDir\platform-tools;$sdkDir\cmdline-tools\latest\bin;$env:PATH"

Ensure-SigningConfig -Jdk17Dir $jdk17

$pkg = Get-Content (Join-Path $repoRoot 'package.json') -Raw | ConvertFrom-Json
$appVersion = if ($pkg.version) { $pkg.version } else { '1.0.0' }

if ($Mode -eq 'share') {
  $env:CLEAN_BUILD_NO_KEYS = '1'
  Write-Host '[APK] Modo SHARE: APK limpio SIN claves API embebidas (CLEAN_BUILD_NO_KEYS=1)'
}
else {
  Remove-Item Env:CLEAN_BUILD_NO_KEYS -ErrorAction SilentlyContinue
  Write-Host '[APK] Modo PREVIEW (personal): incluye configuración de .env si existe'
}

$androidDir = Join-Path $repoRoot 'android'
if (-not $SkipPrebuild -or -not (Test-Path $androidDir)) {
  Write-Host '[APK] Ejecutando expo prebuild --platform android --clean...'
  $prevCi = $env:CI
  $env:CI = '1'
  try {
    Push-Location $repoRoot
    & npx.cmd expo prebuild --platform android --clean --no-install
    if ($LASTEXITCODE -ne 0) {
      throw "expo prebuild falló con código $LASTEXITCODE"
    }
  }
  finally {
    Pop-Location
    if ($null -eq $prevCi) {
      Remove-Item Env:CI -ErrorAction SilentlyContinue
    }
    else {
      $env:CI = $prevCi
    }
  }
}

# Write android/local.properties with forward slashes for Java Properties compatibility
$localPropsPath = Join-Path $androidDir 'local.properties'
$sdkNormalized = $sdkDir.Replace('\', '/')
[System.IO.File]::WriteAllText($localPropsPath, "sdk.dir=$sdkNormalized`n", $utf8NoBom)

# Configure android/gradle.properties for local architectures, adequate JVM memory, and Windows CMake/Ninja long-path safety
$gradlePropsPath = Join-Path $androidDir 'gradle.properties'
$gradleLines = Get-Content $gradlePropsPath
$updatedLines = New-Object System.Collections.Generic.List[string]
$sawJvmArgs = $false
$sawArchs = $false
$sawCmakeVersion = $false
$sawObjectPathMax = $false

foreach ($line in $gradleLines) {
  if ($line -match '^org\.gradle\.jvmargs=') {
    $updatedLines.Add('org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m')
    $sawJvmArgs = $true
  }
  elseif ($line -match '^reactNativeArchitectures=') {
    $updatedLines.Add("reactNativeArchitectures=$Archs")
    $sawArchs = $true
  }
  elseif ($line -match '^android\.cmakeVersion=') {
    $updatedLines.Add('android.cmakeVersion=3.31.6')
    $sawCmakeVersion = $true
  }
  elseif ($line -match '^expo\.android\.cmakeObjectPathMax=') {
    $updatedLines.Add('expo.android.cmakeObjectPathMax=180')
    $sawObjectPathMax = $true
  }
  else {
    $updatedLines.Add($line)
  }
}
if (-not $sawJvmArgs) { $updatedLines.Add('org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m') }
if (-not $sawArchs) { $updatedLines.Add("reactNativeArchitectures=$Archs") }
if (-not $sawCmakeVersion) { $updatedLines.Add('android.cmakeVersion=3.31.6') }
if (-not $sawObjectPathMax) { $updatedLines.Add('expo.android.cmakeObjectPathMax=180') }
[System.IO.File]::WriteAllText($gradlePropsPath, ($updatedLines -join "`n") + "`n", $utf8NoBom)

# Inject release signingConfig into android/app/build.gradle idempotently
$appGradlePath = Join-Path $androidDir 'app\build.gradle'
$gradleText = Get-Content $appGradlePath -Raw
if ($gradleText -notmatch 'english-tutor-signing\.properties') {
  $debugSigningRegex = '(?s)(signingConfigs\s*\{\s*debug\s*\{.*?\}\s*)'
  $releaseSigningBlock = @'
$1    release {
            def signingPropsFile = new File(System.getProperty("user.home"), ".android/english-tutor-signing.properties")
            if (signingPropsFile.exists()) {
                def signingProps = new Properties()
                signingPropsFile.withInputStream { signingProps.load(it) }
                storeFile file(signingProps.getProperty("storeFile"))
                storePassword signingProps.getProperty("storePassword")
                keyAlias signingProps.getProperty("keyAlias")
                keyPassword signingProps.getProperty("keyPassword")
            } else {
                throw new GradleException("Falta el archivo de firma ~/.android/english-tutor-signing.properties")
            }
        }
    
'@
  if ($gradleText -notmatch $debugSigningRegex) {
    throw 'No se encontró el bloque signingConfigs.debug en android/app/build.gradle'
  }
  $gradleText = [regex]::Replace($gradleText, $debugSigningRegex, $releaseSigningBlock, 1)
}

$releaseBuildTypeRegex = '(?s)(buildTypes\s*\{.*?release\s*\{.*?)signingConfig\s+signingConfigs\.debug'
if ($gradleText -match $releaseBuildTypeRegex) {
  $gradleText = [regex]::Replace($gradleText, $releaseBuildTypeRegex, '${1}signingConfig signingConfigs.release', 1)
}
[System.IO.File]::WriteAllText($appGradlePath, $gradleText, $utf8NoBom)

# Avoid Windows spaces and CMake/Ninja MAX_PATH issues on the SAME drive letter (C:\):
# Using an NTFS junction under %USERPROFILE%\.et\p keeps the exact same drive root as realpath (required by Gradle relativize),
# removes all spaces from the build path, and avoids Expo's drive-root package.json bug.
$mountWrapper = $null
$buildRoot = $repoRoot
if ($repoRoot -match '\s' -or $repoRoot.Length -gt 35) {
  $repoRootDrive = [System.IO.Path]::GetPathRoot($repoRoot)
  $baseParent = Join-Path $env:USERPROFILE '.et'
  if ([System.IO.Path]::GetPathRoot($baseParent) -ieq $repoRootDrive) {
    New-Item -ItemType Directory -Path $baseParent -Force | Out-Null
    $junctionPath = Join-Path $baseParent 'p'
    if (Test-Path $junctionPath) {
      & cmd /c "rmdir `"$junctionPath`"" | Out-Null
    }
    & cmd /c "mklink /J `"$junctionPath`" `"$repoRoot`"" | Out-Null
    if ($LASTEXITCODE -eq 0 -and (Test-Path (Join-Path $junctionPath 'android\gradlew.bat'))) {
      $mountWrapper = $baseParent
      $buildRoot = $junctionPath
      Write-Host "[APK] Ruta corta montada (misma unidad): $buildRoot -> $repoRoot"
    }
  }
}

try {
  $buildAndroidDir = Join-Path $buildRoot 'android'
  Push-Location $buildAndroidDir
  try {
    Write-Host "[APK] Compilando :app:assembleRelease (arquitecturas: $Archs)..."
    & cmd /c 'gradlew.bat :app:assembleRelease --no-daemon'
    if ($LASTEXITCODE -ne 0) {
      throw "Gradle :app:assembleRelease falló con código $LASTEXITCODE"
    }
  }
  finally {
    Pop-Location
  }
}
finally {
  if ($mountWrapper) {
    $j = Join-Path $mountWrapper 'p'
    if (Test-Path $j) { & cmd /c "rmdir `"$j`"" | Out-Null }
    if ((Get-ChildItem $mountWrapper -Force -ErrorAction SilentlyContinue | Measure-Object).Count -eq 0) {
      Remove-Item $mountWrapper -Force -ErrorAction SilentlyContinue
    }
  }
}

$builtApk = Join-Path $androidDir 'app\build\outputs\apk\release\app-release.apk'
if (-not (Test-Path $builtApk)) {
  throw "No se encontró el APK compilado en $builtApk"
}

$distDir = Join-Path $repoRoot 'dist-apk'
New-Item -ItemType Directory -Path $distDir -Force | Out-Null

$outFileName = if ($Mode -eq 'share') {
  "EnglishTutorAI-share-$appVersion.apk"
}
else {
  "EnglishTutorAI-personal-$appVersion.apk"
}
$outApkPath = Join-Path $distDir $outFileName
Copy-Item -Path $builtApk -Destination $outApkPath -Force

$info = Get-Item $outApkPath
$sizeMb = [math]::Round($info.Length / 1MB, 2)
Write-Host ""
Write-Host "[APK] OK -> $outApkPath ($sizeMb MB)"
Write-Host "[APK] Certificado de firma:"
$apksigner = Get-ChildItem (Join-Path $sdkDir 'build-tools') -Directory -ErrorAction SilentlyContinue |
  Sort-Object Name -Descending |
  ForEach-Object { Join-Path $_.FullName 'apksigner.bat' } |
  Where-Object { Test-Path $_ } |
  Select-Object -First 1

if ($apksigner) {
  & $apksigner verify --print-certs $outApkPath | Select-Object -First 8
}
else {
  $keytool = Join-Path $jdk17 'bin\keytool.exe'
  & $keytool -printcert -jarfile $outApkPath | Select-Object -First 12
}

@echo off
setlocal
chcp 65001 >nul
title Instalador de Kokoro TTS - English Tutor AI

if not exist "%~dp0install-kokoro.ps1" (
  echo.
  echo ============================================================
  echo   PRIMERO EXTRAE EL ARCHIVO ZIP
  echo ============================================================
  echo.
  echo   Parece que abriste Instalar-Kokoro.bat directamente desde
  echo   dentro del .zip comprimido.
  echo.
  echo   Haz clic derecho sobre el .zip -^> "Extraer todo..."
  echo   y luego haz doble clic en Instalar-Kokoro.bat dentro de la
  echo   carpeta extraida.
  echo.
  pause
  exit /b 1
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-kokoro.ps1"
set "EXIT_CODE=%ERRORLEVEL%"

echo.
if not "%EXIT_CODE%"=="0" (
  echo La instalacion termino con errores ^(codigo %EXIT_CODE%^).
)
pause
exit /b %EXIT_CODE%

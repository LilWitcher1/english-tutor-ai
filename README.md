# English Tutor AI

Tutor conversacional de inglés (*voice-first*) con currículum CEFR A0–C2, roleplays interactivos, mini-historias con giro final, repaso espaciado SRS, historial diario en SQLite local y 5 temas visuales.

Funciona en **Android (Expo / React Native)** y **Windows Desktop (Electron + React/Vite)** usando almacenamiento 100 % local (SQLite + SecureStore / DPAPI) y tus propias claves de **Gemini API** (BYOK) + voz local **Kokoro TTS**.

## Requisitos rápidos

- **Node.js 20+**
- **Opcional Android APK local**: JDK 17 + Android SDK
- **Opcional voz local Kokoro en Windows**: Python 3 con `kokoro-onnx` / trabajador local

## Puesta en marcha

1. Instalar dependencias de la app principal:
   ```powershell
   npm install
   ```
2. Instalar dependencias de la app de escritorio Windows:
   ```powershell
   cd desktop
   npm install
   ```
3. Configurar claves API (dos opciones):
   - **Recomendado**: abrir la app y pegar tu clave de Gemini en **Ajustes -> Claves API** (se cifra en local, sin tocar archivos).
   - **Opcional por entorno**: copiar `.env.example` a `.env` (`.env` está excluido en `.gitignore`).

## Comandos útiles

Desde la raíz del proyecto:
- `npm run typecheck` — comprobación TypeScript
- `npm test` — batería de tests offline (`node --test`, 0 llamadas reales a la API)
- `npm run start` — iniciar Metro / Expo
- `npm run apk:share` — compilar APK compartible sin claves en `dist-apk/`
- `npm run apk:serve` — levantar portal web Wi-Fi para descargar/subir archivos desde el móvil

Desde `desktop/`:
- `npm run typecheck` — comprobación TypeScript Desktop
- `npm test` — tests offline del backend Electron (`DesktopBackendService`)
- `npm run dev` — modo desarrollo Electron + Vite
- `npm run build` — compilar renderer y procesos Electron

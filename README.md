<div align="center">

# 🎙️ English Tutor AI

**Tutor conversacional de inglés (*voice-first*) con IA multimodal real para Windows y Android**

[![Platform Android](https://img.shields.io/badge/Android-Expo%20%2F%20React%20Native-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/LilWitcher1/english-tutor-ai/releases/latest)
[![Platform Windows](https://img.shields.io/badge/Windows-Electron%20%2B%20Vite-0078D6?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/LilWitcher1/english-tutor-ai/releases/latest)
[![AI Gemini](https://img.shields.io/badge/IA-Gemini%20Multimodal%20Audio-818CF8?style=for-the-badge&logo=google&logoColor=white)](#funcionalidades-principales)
[![Storage SQLite](https://img.shields.io/badge/Datos-SQLite%20100%25%20Local-34D399?style=for-the-badge&logo=sqlite&logoColor=white)](#privacidad-y-tu-propia-clave-byok)
[![TypeScript](https://img.shields.io/badge/Code-TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](#para-desarrolladores-y-colaboradores)

*Habla inglés de verdad desde el primer día: tu voz real viaja directamente a Gemini para evaluar pronunciación, ritmo y gramática, con currículum CEFR A0–C2, roleplays con personajes, mini-historias con giro final y voz neuronal local a coste 0 €.*

[⬇️ Descargar v1.0.0 (Windows + Android)](https://github.com/LilWitcher1/english-tutor-ai/releases/latest) · [📖 Guía clave Gemini](./GUIA_CLAVE_GEMINI.md) · [🛠️ Guía para colaboradores](#para-desarrolladores-y-colaboradores)

</div>

---

## Descarga rápida (sin programar)

Si solo quieres **instalar y probar la aplicación**, entra en la última versión publicada en GitHub:

👉 **[Ir a Releases -> English Tutor AI v1.0.0](https://github.com/LilWitcher1/english-tutor-ai/releases/latest)**

| Plataforma | Archivo a descargar | Cómo instalar y usar |
| :--- | :--- | :--- |
| **Windows (64-bit)** | `EnglishTutorAI-Windows-1.0.0.exe` (~82.9 MB) | Ejecutable portable: doble clic y listo (no requiere instalación). |
| **Android** | `EnglishTutorAI-share-1.0.0.apk` (~46.0 MB) | Descárgalo en el móvil, acepta *"Instalar aplicaciones desconocidas"* e instálalo. |

### Cómo empezar en 3 pasos
1. Abre la aplicación (en Windows o Android).
2. Ve a **Ajustes -> Claves API** y pega tu clave gratuita de Google Gemini (sin tarjetas ni suscripciones; consulta [GUIA_CLAVE_GEMINI.md](./GUIA_CLAVE_GEMINI.md) si necesitas ayuda).
3. Completa la breve prueba de nivel inicial o salta directamente a **Tutor**, **Roleplays** o **Mini-Historias**.

---

## Funcionalidades principales

### 1. Tutor conversacional por voz (Audio Multimodal Real)
- **El modelo te escucha de verdad**: tu grabación (`m4a` en Android / `webm` Opus en Windows) se envía directamente como audio multimodal a Gemini, sin transcripción intermedia que pierda tu acento o entonación.
- **Evaluación real**: corrige pronunciación, ritmo, gramática y te sugiere formas naturales de nativo (*natural native way*).
- **Modo "Oído primero"**: oculta el texto inglés del tutor hasta que quieras leerlo para entrenar primero el *listening*.
- **Control total de velocidad y ayudas**: velocidad ajustable (`0.75x`, `0.85x`, `1.0x`, `1.15x`), avatar 2D expresivo que reacciona en vivo y botones de rescate (*"Repite más fácil"*, *"Dame una pista"* y traducción completa al español).
- **Shadowing guiado**: practica frases clave con marcas de *connected speech*, graba tu intento y compáralo con la pronunciación modelo.

### 2. Ruta estructurada CEFR A0–C2 (70 unidades)
- **Prueba de nivel inicial** oral y escrita para ubicarte automáticamente en tu nivel real (`A0` hasta `C2`).
- **Progresión en 70 unidades**: cada unidad incluye gramática clave, vocabulario objetivo, dominio progresivo y misiones finales para desbloquear la siguiente banda.
- **Repaso guiado**: vuelve a practicar cualquier unidad ya dominada manteniendo el diálogo calibrado a su nivel CEFR exacto.

### 3. 10 Roleplays interactivos por escenas
- Practica situaciones reales y divertidas con **personajes que tienen voz, personalidad e icono propio** (cafetería de Nueva York, aduana en Londres, fiesta en Los Ángeles con *Zoe*, entrevista técnica, mercadillo, hotel, restaurante, etc.).
- Cada escena tiene **misión concreta** (*user goal*), progreso guardado en SQLite para **continuar donde lo dejaste** y botón **Repasar** para reiniciar cuando quieras.

### 4. 14 Mini-historias con giro final (*plot twist*)
- Historias cortas divididas en pasos interactivos con narrador y personajes:
  - Escucha el diálogo paso a paso con control de velocidad y traducción opcional.
  - Supera **quizzes de comprensión, escucha y expresiones clave** integrados.
  - Completa el **reto final de emparejamiento de vocabulario**, práctica de **shadowing** y **reflexión libre en inglés** con corrección de la IA y dato curioso final.

### 5. Correcciones interactivas y Banco de Errores (SRS)
- **Burbuja interactiva**: los errores detectados en tus frases aparecen subrayados directamente en tu propio mensaje; al tocar una palabra ves al instante qué dijiste, cómo decirlo natural y por qué.
- **Botón "Explicar mi respuesta"**: pide al tutor un desglose detallado de tu frase con alternativas naturales.
- **Repetición Espaciada (SRS)**: tus errores recurrentes pasan al banco de repaso con intervalos crecientes (`1 -> 3 -> 7 -> 14 -> 30 días`) y ejercicios rápidos de **Recuerdo oral**.

### 6. Voz neuronal local a coste 0 € (Híbrida)
- **Windows Desktop**: motor neuronal **Kokoro TTS v1.0** ejecutándose 100 % en local sin gastar API ni internet para reproducir voces US/UK (con caché en disco), y respaldo automático con la voz de Windows.
- **Android**: síntesis local en el dispositivo (`en-US` / `en-GB`) con prioridad de voces de alta calidad.
- **Gemini TTS opcional**: si prefieres voces neuronales de Gemini API, incluye modo Free-first y bloqueo estricto de gasto de pago por defecto (`allow_paid_tts = false`).

### 7. 5 Temas visuales intercambiables en vivo
Cambia la apariencia completa de Windows y Android al instante desde **Ajustes -> Tema y entorno gráfico**:
- **Oscuro** *(predeterminado — Midnight Studio)*
- **Claro** *(Clean Light)*
- **Claro Cálido** *(Warm Editorial)*
- **Azul** *(Neo-Audio Midnight Blue)*
- **Classic Old** *(diseño clásico original)*

---

## Privacidad y tu propia clave (BYOK)

- **100 % local**: tu progreso, historial diario de chats, roleplays, mini-historias y errores SRS viven en **SQLite** dentro de tu propio dispositivo (Windows o móvil).
- **Claves API protegidas**: se cifran localmente mediante **DPAPI** (Windows) o **SecureStore** (Android). Ninguna clave viaja en el código ni en las compilaciones compartibles.
- **Copias de seguridad y Google Drive**: exporta/importa todo tu progreso en `.json` o activa la sincronización privada con tu propio Google Drive mediante Apps Script.

---

## Para desarrolladores y colaboradores

### Requisitos
- **Node.js 20+**
- **Opcional (Android APK local)**: JDK 17 + Android SDK
- **Opcional (Kokoro TTS en Windows)**: Python 3

### 1. Clonar e instalar dependencias

```powershell
git clone https://github.com/LilWitcher1/english-tutor-ai.git
cd english-tutor-ai

# Dependencias núcleo / Android
npm install

# Dependencias aplicación Windows Desktop (Electron + Vite)
cd desktop
npm install
cd ..
```

### 2. Ejecutar tests y verificación (100 % offline, sin gastar API)

```powershell
# Raíz (TypeScript + 14 suites offline)
npm run typecheck
npm test

# Desktop Windows (TypeScript + tests Electron backend + build)
cd desktop
npm run typecheck
npm test
npm run build
```

### 3. Desarrollo, compilación y transferencia Wi-Fi

- **Abrir Desktop en desarrollo**: `cd desktop && npm run dev`
- **Iniciar Expo / Android**: `npm run start`
- **Compilar APK limpia sin claves embebidas (`dist-apk/`)**: `npm run apk:share`
- **Compartir archivos y APKs por Wi-Fi con el móvil**: `npm run apk:serve` (o usar el acceso directo ON/OFF en Windows).

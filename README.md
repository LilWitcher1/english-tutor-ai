<div align="center">

# 🎙️ English Tutor AI (v1.1.0)

**Tutor conversacional de inglés (*voice-first*) con IA multimodal real para Windows y Android**

[![Platform Android](https://img.shields.io/badge/Android-Expo%20%2F%20React%20Native-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/LilWitcher1/english-tutor-ai/releases/latest)
[![Platform Windows](https://img.shields.io/badge/Windows-Electron%20%2B%20Vite-0078D6?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/LilWitcher1/english-tutor-ai/releases/latest)
[![AI Gemini](https://img.shields.io/badge/IA-Gemini%20Multimodal%20Audio-7E22CE?style=for-the-badge&logo=google&logoColor=white)](#funcionalidades-principales)
[![Voice Kokoro](https://img.shields.io/badge/Voz%20Local-Kokoro--82M%20ONNX-006C49?style=for-the-badge)](#por-qué-instalar-kokoro-tts-en-windows)
[![Storage SQLite](https://img.shields.io/badge/Datos-SQLite%20100%25%20Local-34D399?style=for-the-badge&logo=sqlite&logoColor=white)](#privacidad-y-tu-propia-clave-byok)

*Habla inglés de verdad desde el primer día: tu voz real viaja directamente a Gemini para evaluar pronunciación, ritmo y gramática, con currículum CEFR A0–C2, plan diario personalizado de 10 minutos, rutina específica de pronunciación, creador de roleplays con IA, mini-historias y voz neuronal local a coste 0 €.*

[⬇️ Descargar v1.1.0 (Windows + Android + Kokoro)](https://github.com/LilWitcher1/english-tutor-ai/releases/latest) · [📖 Guía clave Gemini](./GUIA_CLAVE_GEMINI.md) · [🛠️ Guía para colaboradores](#para-desarrolladores-y-colaboradores)

</div>

---

## Vista previa de la aplicación

| Inicio (Windows · Diseño Stitch Claro) | Inicio (Windows · Diseño Stitch Oscuro) |
| :---: | :---: |
| ![Inicio Windows Claro](./docs/screenshots/home-desktop-light.png) | ![Inicio Windows Oscuro](./docs/screenshots/home-desktop-dark.png) |

| Tutor IA + Avatar interactivo animado | Roleplays + Creador de escenarios IA |
| :---: | :---: |
| ![Tutor IA Oscuro](./docs/screenshots/tutor-dark.png) | ![Roleplays Claro](./docs/screenshots/roleplays-light.png) |

| Práctica específica de pronunciación y SRS | Vista compacta / móvil (Diseño Stitch Claro) |
| :---: | :---: |
| ![Pronunciación y SRS](./docs/screenshots/pronunciation-dark.png) | ![Inicio Móvil Claro](./docs/screenshots/home-mobile-light.png) |

---

## Descarga rápida (v1.1.0 · sin programar)

Entra en la última versión publicada en GitHub Releases:

👉 **[Ir a Releases -> English Tutor AI v1.1.0](https://github.com/LilWitcher1/english-tutor-ai/releases/latest)**

| Plataforma / Paquete | Archivo a descargar | Cómo instalar y usar |
| :--- | :--- | :--- |
| **Windows (64-bit)** | `EnglishTutorAI-Windows-1.1.0.exe` | Ejecutable portable: doble clic y listo (no requiere instalación). |
| **Android** | `EnglishTutorAI-share-1.1.0.apk` | Descárgalo en el móvil, acepta *"Instalar aplicaciones desconocidas"* e instálalo (APK limpio sin claves API embebidas). |
| **Voz Neuronal Windows (Recomendado)** | `Kokoro-Instalador-Windows.zip` | Extrae el ZIP y haz doble clic en `Instalar-Kokoro.bat` para activar voces neuronales humanas offline a coste 0 €. |

### Cómo empezar en 3 pasos
1. Abre **English Tutor AI** (en Windows o Android).
2. Ve a **Ajustes -> Claves API** y pega tu clave gratuita de Google Gemini (sin tarjetas ni suscripciones; consulta [GUIA_CLAVE_GEMINI.md](./GUIA_CLAVE_GEMINI.md)).
3. Elige tu **objetivo personal**, completa la breve prueba de nivel inicial o arranca directamente desde **Inicio** con tu **Plan diario de ~10 min**.

---

## Novedades en v1.1.0

### Rediseño completo con los 2 estilos de Google Stitch (`Claro` y `Oscuro`)
- **Pantalla de Inicio nueva y amigable** en Windows y Android: saludo claro, acceso de 1 toque al **Plan diario**, selector de **objetivo personal**, botones grandes táctiles (**Charla libre**, **Situaciones reales**, **Pronunciación y SRS**, **Mini-historias**), tarjeta Hero de llamada al tutor y cambio instantáneo entre **Claro** (alabastro limpio con acentos ciruela y menta) y **Oscuro** (pizarra cómoda con lavanda y menta).
- **Avatares rediseñados en sintonía con Stitch**: nuevos retratos 3D estilizados para **Alex**, **Maya** y **Nova** con **animaciones vivas en tiempo real** (parpadeo, respiración, expresiones faciales, halo reactivo y ecualizador menta al hablar/pensar/escuchar), coherencia estricta entre miniatura, nombre y persona de roleplay e iconos *squircle* actualizados.

### 6 nuevas mejoras educativas y de experiencia
1. **Plan diario personalizado (~10 min)**: secuencia concreta de 4 actividades reales adaptada a tu nivel CEFR, objetivo personal, unidad en curso, errores pendientes del SRS y actividad del día, con progreso en tiempo real y respaldo local sin conexión.
2. **Resumen accionable al cerrar sesión**: resume qué hiciste bien, 1–2 puntos concretos de mejora, expresiones/errores para repasar y recomendación para la siguiente sesión, usando solo métricas reales de sesión (sin inventar puntuaciones sintéticas) y opción de guardado local si falla la IA.
3. **Control «Pulsar para hablar» fiable, detección de silencio y corrección instantánea**: micrófono ubicado cómodamente a la derecha (*Mantén para hablar* / *Toque manual*), protección contra audios vacíos o inentendibles (`🔇 No hay audio detectado`) sin respuestas inventadas, traducción bajo demanda en cada burbuja y tarjeta interactiva de **oración completa corregida** debajo de tus mensajes con errores para escucharla y repetirla al instante.
4. **Práctica específica de pronunciación evaluada por la IA**: rutina que prioriza errores recurrentes de `mistake_bank` y patrones fonéticos de tu unidad para escuchar modelo (`1.0x`/`0.8x`), revisar guía práctica, grabar tu voz y reproducir `Escuchar mi voz` sin fallos; al detener la grabación, **Gemini evalúa automáticamente** el audio, explica en español por qué quedó bien o qué corregir exactamente y manda repetir hasta aprobar (sumando `+5 XP` y avanzando el SRS solo cuando la IA aprueba).
5. **Objetivos del alumno y ruta personalizada**: elige tu meta (*Conversación cotidiana*, *Viajar*, *Entrevistas de trabajo*, *Inglés profesional*, *Exámenes* o *Inglés general*) al inicio o en Ajustes para adaptar ejemplos, plan diario y ranking de roleplays sin perder tu nivel CEFR como referencia.
6. **Creador de roleplays propios**: diseña escenarios a medida indicando contexto, objetivo e interlocutor (+ dificultad CEFR, acento y tono), validados por esquema estructurado de Gemini y listos para jugar, guardar, continuar, reiniciar o eliminar.
- Además: navegación directa corregida a **Ruta CEFR A0 → C2** y **Mini-historias** en Android, pausas flexibles en medio de cualquier rol para preguntar dudas de pronunciación o uso real del inglés, y cierre inmediato de tooltips al tocar fuera.

---

## ¿Por qué instalar Kokoro TTS en Windows?

Aunque Windows incluye voces locales integradas (Microsoft SAPI), suelen sonar robóticas y ofrecen muy poca variedad para distinguir personajes de roleplay, acento británico vs americano o matices de entonación en inglés.

**Kokoro-82M Neural TTS** resuelve esto por completo en PC:
- **Voz humana natural y expresiva (US y UK)**: entonación y ritmo mucho más realistas para entrenar el oído y hacer *shadowing*.
- **100 % local, privado y coste 0 €**: una vez instalado, genera las voces en tu propio equipo con `kokoro-onnx`, sin consumir cuota ni gastar dinero en Gemini TTS y **funcionando incluso sin conexión a Internet**.
- **Caché instantánea en disco**: las frases ya reproducidas se guardan en WAV local para repetirse al instante a `0.75x`, `0.85x`, `1.0x` o `1.15x`.
- **Voces diferenciadas por personaje**: cada interlocutor de los roleplays y narrador de las mini-historias usa su propia voz masculina/femenina US o UK.

### Cómo instalar Kokoro TTS en Windows en 1 clic
1. Descarga **`Kokoro-Instalador-Windows.zip`** desde la página de [Releases v1.1.0](https://github.com/LilWitcher1/english-tutor-ai/releases/latest) *(o usa directamente [`desktop/scripts/Instalar-Kokoro.bat`](./desktop/scripts/Instalar-Kokoro.bat) si clonaste el repositorio)*.
2. **Extrae todo el ZIP** en una carpeta normal (no lo ejecutes sin descomprimir).
3. Haz **doble clic en `Instalar-Kokoro.bat`**: el instalador prepara Python 3.12 si hace falta, crea el entorno virtual en `%LOCALAPPDATA%\EnglishTutorKokoro`, instala `kokoro-onnx`, copia los modelos y verifica una síntesis de audio real.
4. Abre `EnglishTutorAI-Windows-1.1.0.exe` y confirma en **Ajustes -> Voz** que **Kokoro-82M Neural Local** aparece activo.

---

## Funcionalidades principales

- **Tutor conversacional por voz (Audio Multimodal Real)**: tu audio (`m4a` en Android / `webm` en Windows) se envía directamente a Gemini al soltar el micrófono para corregir pronunciación, ritmo, gramática y alternativas naturales.
- **Currículum CEFR A0–C2 (70 unidades)**: examen de nivel inicial, desbloqueo progresivo, misiones finales y repaso guiado calibrado al nivel de cada unidad.
- **Roleplays interactivos + Creador propio**: 10 escenas integradas con personajes y memoria en SQLite + creador de escenarios propios con IA.
- **14 Mini-historias con giro final**: lectura y escucha paso a paso, quizzes, emparejamiento de vocabulario, shadowing y reflexión libre.
- **Correcciones interactivas y SRS**: burbujas con explicación por palabra, *"Explicar mi respuesta"* y repaso espaciado (`1 -> 3 -> 7 -> 14 -> 30 días`).

---

## Privacidad y tu propia clave (BYOK)

- **100 % local**: perfil, progreso CEFR, plan diario, historial por días, roleplays propios, mini-historias y logs de pronunciación se almacenan en **SQLite** local.
- **Claves API protegidas**: cifradas mediante **DPAPI** (Windows) o **SecureStore** (Android). **No hay claves API en el código fuente, ni en el `.exe`, ni en el `.apk`.**
- **Copias de seguridad y Google Drive**: exporta e importa copias `.json` compatibles entre v4–v11 y sincroniza con tu propio Google Drive mediante Apps Script.

---

## Para desarrolladores y colaboradores

### Requisitos
- **Node.js 20+**
- **Opcional (Android APK local)**: JDK 17 + Android SDK
- **Opcional (Kokoro TTS en Windows)**: Python 3.12 (instalable automáticamente con `desktop/scripts/Instalar-Kokoro.bat`)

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
# Raíz (TypeScript + 15 suites offline / 73 tests)
npm run typecheck
npm test

# Desktop Windows (TypeScript + tests Electron backend + build)
cd desktop
npm run typecheck
npm test
npm run build
```

### 3. Desarrollo y compilación local (sin claves embebidas)

- **Abrir Desktop en desarrollo**: `cd desktop && npm run dev`
- **Generar `.exe` portable Windows**: `cd desktop && npm run dist:win`
- **Iniciar Expo / Android**: `npm run start`
- **Compilar APK limpia sin claves (`dist-apk/`)**: `npm run apk:share`
- **Compartir archivos y APKs por Wi-Fi con el móvil**: `npm run apk:serve`

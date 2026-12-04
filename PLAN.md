# Plan de Arquitectura y Diseño — Tutor Personal de Inglés con IA (A0 → C2)

> **Estado:** Fase 3 en curso (Mejoras pedagógicas + Preferencias V3 + Examen adaptativo + `tutor.tsx`).  
> **Última actualización:** 2026-11-30

---

## 1. Visión General y Decisiones Técnicas Clave

### 1.1 Objetivo del Sistema
Construir una aplicación móvil personal, offline-first en datos y progreso, que actúe como tutora de inglés por voz desde nivel **A0 (cero absoluto)** hasta **C2 (dominio nativo)** para un aprendiz hispanohablante. La aplicación prioriza:
- **Inicio automático por voz:** al abrir la app (tras el examen de nivel inicial), entra directamente a una sesión de conversación hablada sin menús intermedios.
- **Evaluación acústica real:** envía el audio grabado del usuario directamente a Gemini (`inline_data` / contenido `audio` nativo) para corregir no solo gramática y vocabulario, sino también **pronunciación, ritmo y entonación**.
- **Memoria persistente sin repeticiones:** SQLite local (`expo-sqlite`) almacena el currículo completo, el banco de errores con repetición espaciada (SRS) y resúmenes compactos de sesión para inyectar contexto mínimo por turno y **nunca repetir unidades ya dominadas**.
- **Control estricto de costes:** arquitectura optimizada para mantenerse ampliamente por debajo de **10 €/mes** mediante historial acotado (máximo 8 turnos en texto), resúmenes de cierre y telemetría local de tokens.

### 1.2 Sustitución de Modelo (Aviso de Deprecación)
> **Nota técnica importante:** El modelo `gemini-2.5-flash` está **deprecado** en la API actual de Google Gemini y ha sido retirado de Google AI Studio.  
> En su lugar, la aplicación utilizará **`gemini-3.8-flash`** como modelo por defecto a través del SDK oficial `@google/genai` (`>= 2.29.1`) y la **Interactions API** (`client.interactions.create`), que ofrece mejor razonamiento multimodal sobre audio, soporte nativo de `response_format` JSON estricto y menor consumo de turnos.  
> Adicionalmente, en **Ajustes** se ofrecerá la opción de cambiar a **`gemini-3.5-flash-lite` ("Modo Eco / Ahorro")** para reducir aún más el coste por token en prácticas ligeras.

### 1.3 Stack Técnico Confirmado (Solo Android · Expo SDK 58)
| Capa | Tecnología elegida | Justificación y notas de arquitectura |
| :--- | :--- | :--- |
| **Framework UI / App** | **Expo (React Native, SDK 58) + TypeScript + Expo Router** | Configurada **exclusivamente para Android** (`platforms: ['android']`, permiso `android.permission.RECORD_AUDIO`, package `com.personal.englishtutor`) con navegación tipada basada en archivos. Toda la lógica pedagógica, SQLite DDL, currículo JSON, SRS y `geminiService` están desacoplados de la UI. |
| **Persistencia local** | **`expo-sqlite`** | 100% local, offline-first, modo `WAL` y `PRAGMA foreign_keys = ON`, con migraciones versionadas. |
| **IA Multimodal** | **`@google/genai` (`>= 2.29.1`)** | Uso de `ai.interactions.create` con `store: false`, entrada multimodal `{ type: 'audio', data, mime_type }` y salida estructurada `response_format` (`application/json`). |
| **Entrada de voz (Mic)** | **`expo-audio`** tras `AudioRecorderAdapter` | Grabación **estrictamente manual** ("Tocar para hablar / parar" o "Mantener pulsado", **sin detección automática continua VAD** para evitar ruido ambiente, cortes al pensar y llamadas innecesarias a la API) en formato ligero optimizado para voz **M4A/AAC a 16 kHz mono** (`audio/m4a`). |
| **Salida de voz (TTS)** | **`expo-speech`** | Síntesis de voz local gratuita (0 tokens/coste) con acento base americano (`en-US`) o británico (`en-GB`) y presets de velocidad **`0.75x`, `1.0x`, `1.15x`** ajustables desde el tutor y Ajustes. |
| **Sistema de archivos y config** | `expo-file-system`, `expo-constants`, `expo-sharing`, `expo-document-picker`, `zod` | Lectura de audio a base64, inyección segura de `GEMINI_API_KEY`, exportación/importación de backups SQLite y validación estricta en runtime de respuestas JSON. |

---

## 2. Arquitectura y Estructura de Carpetas

```text
ia-profe-ingles/
├── PLAN.md                              # Documento de arquitectura (Fase 0)
├── curriculum_a0_c2.json                # Temario completo A0→C2 (70 unidades) (Fase 0)
├── .env                                 # GEMINI_API_KEY (ignorado por Git)
├── .env.example                         # Plantilla sin secretos
├── .gitignore                           # Excluye .env, node_modules, builds, *.db
├── app.config.ts                        # Lee process.env.GEMINI_API_KEY hacia extra
├── package.json
├── tsconfig.json
├── app/                                 # Rutas Expo Router
│   ├── _layout.tsx                      # Bootloader SQLite, migraciones, seed idempotente y carga de .env
│   ├── index.tsx                        # Router inicial: /env-setup -> /placement -> /(tabs)/tutor
│   ├── env-setup.tsx                    # Pantalla de diagnóstico/instrucciones si falta GEMINI_API_KEY
│   ├── placement.tsx                    # Examen adaptativo de nivel inicial (10 pasos: 7 + 3 voz)
│   └── (tabs)/
│       ├── _layout.tsx                  # Barra de pestañas principal (4 secciones)
│       ├── tutor.tsx                    # Pantalla Principal: Tutor de Voz automático
│       ├── roadmap.tsx                  # Mapa de Progreso A0 → C2
│       ├── mistakes.tsx                 # Banco de Errores (SRS) + "Practicar este error ahora"
│       └── settings.tsx                 # Ajustes, TTS, Backup SQLite y Monitor de Consumo (€)
└── src/
    ├── config/
    │   ├── env.ts                       # Acceso seguro a GEMINI_API_KEY y modelo activo
    │   └── pricing.ts                   # Tarifas oficiales USD/EUR para gemini-3.8-flash y gemini-3.5-flash-lite
    ├── db/
    │   ├── client.ts                    # Singleton expo-sqlite (WAL + foreign_keys)
    │   ├── schema.ts                    # DDL exacto + migraciones versionadas
    │   ├── seed.ts                      # Carga idempotente de curriculum_a0_c2.json y user_profile
    │   ├── backup.ts                    # Exportación/importación segura de la base de datos SQLite
    │   └── repositories/
    │       ├── profileRepo.ts           # CRUD user_profile, XP, racha y speech_rate
    │       ├── curriculumRepo.ts        # Consultas de unidad actual, últimas 10 dominadas y desbloqueos
    │       ├── mistakeRepo.ts           # Upsert deduplicado, cola SRS vencida y resolución
    │       ├── sessionRepo.ts           # active_session_turns (ventana max 8) + session_summaries
    │       └── usageRepo.ts             # Registro api_usage_log y agregados mensuales en €
    ├── domain/
    │   ├── types.ts                     # Tipos TypeScript compartidos (CEFR, Units, Mistakes, TutorTurn)
    │   ├── schemas.ts                   # Esquemas Zod + JSON Schema para Gemini response_format
    │   ├── placementEngine.ts           # Motor adaptativo de 10 pasos y cálculo de unidad inicial
    │   └── progressionEngine.ts         # Compuerta determinista de dominio (>= 80/100 en mini-reto)
    ├── services/
    │   ├── geminiService.ts             # Cliente @google/genai (Interactions API + audio + JSON estricto)
    │   ├── promptBuilder.ts             # Constructor del System Instruction compacto (< 500 tokens)
    │   ├── audioService.ts              # AudioRecorderAdapter (expo-av, M4A 16kHz mono, metering)
    │   ├── ttsService.ts                # Cola de reproducción expo-speech por idioma/velocidad
    │   └── srsService.ts                # Planificador de intervalos (1d → 3d → 7d → 14d → 30d → resolved)
    ├── components/
    │   ├── MicButton.tsx                # Botón central (mantener pulsado o manos libres)
    │   ├── AudioWaveform.tsx            # Ondas reactivas al nivel de micrófono y TTS
    │   ├── ChatBubble.tsx               # Burbuja con botón colapsable "Ver traducción"
    │   ├── CorrectionCard.tsx           # Tarjeta visual: dijiste / correcto / versión nativa / explicación
    │   ├── UnitProgressBar.tsx          # Barra de dominio 0-100 y estado de mini-reto
    │   └── BudgetGauge.tsx              # Medidor de gasto mensual frente al límite de 10 €
    └── __tests__/
        ├── curriculum.test.ts
        ├── progressionEngine.test.ts
        ├── srsService.test.ts
        ├── promptBuilder.test.ts
        └── geminiService.test.ts
```

---

## 3. Esquema Completo de Base de Datos SQLite (DDL Exacto)

Al inicializar la conexión en `src/db/client.ts`, se ejecutan siempre los pragmas de integridad y rendimiento:

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
```

### 3.1 Tablas Obligatorias y Auxiliares

```sql
-- Control de versiones del esquema para migraciones futuras sin pérdida de datos
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);

-- 1. PERFIL DEL USUARIO (fila única id = 1)
CREATE TABLE IF NOT EXISTS user_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  cefr_level TEXT NOT NULL DEFAULT 'A0'
    CHECK (cefr_level IN ('A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  current_unit_id TEXT REFERENCES curriculum_units(id),
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  streak_days INTEGER NOT NULL DEFAULT 0 CHECK (streak_days >= 0),
  speech_rate REAL NOT NULL DEFAULT 0.75
    CHECK (speech_rate >= 0.75 AND speech_rate <= 1.15),
  placement_completed INTEGER NOT NULL DEFAULT 0
    CHECK (placement_completed IN (0, 1)),
  last_session_at TEXT,

  -- Campos de configuración local y preferencias editables (Migración V3)
  tts_voice_id TEXT,
  preferred_model TEXT NOT NULL DEFAULT 'gemini-3.8-flash'
    CHECK (preferred_model IN ('gemini-3.8-flash', 'gemini-3.5-flash-lite')),
  monthly_budget_eur REAL NOT NULL DEFAULT 10.0 CHECK (monthly_budget_eur > 0),
  hands_free_mode INTEGER NOT NULL DEFAULT 0 CHECK (hands_free_mode IN (0, 1)),
  speech_rate_manual_override INTEGER NOT NULL DEFAULT 0
    CHECK (speech_rate_manual_override IN (0, 1)),
  base_accent TEXT NOT NULL DEFAULT 'en-US'
    CHECK (base_accent IN ('en-US', 'en-GB')),
  uk_notes_enabled INTEGER NOT NULL DEFAULT 1
    CHECK (uk_notes_enabled IN (0, 1)),
  correction_strictness TEXT NOT NULL DEFAULT 'balanced'
    CHECK (correction_strictness IN ('gentle', 'balanced', 'strict')),
  audio_first_mode INTEGER NOT NULL DEFAULT 1
    CHECK (audio_first_mode IN (0, 1)),
  extra_tutor_instructions TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 2. UNIDADES DEL TEMARIO (precargadas desde curriculum_a0_c2.json, mínimo 60; diseñadas 70)
CREATE TABLE IF NOT EXISTS curriculum_units (
  id TEXT PRIMARY KEY,
  cefr_level TEXT NOT NULL
    CHECK (cefr_level IN ('A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  order_index INTEGER NOT NULL UNIQUE CHECK (order_index >= 1),
  title TEXT NOT NULL,
  grammar_focus TEXT NOT NULL,
  vocabulary_target TEXT NOT NULL,       -- JSON array serializado de vocabulario objetivo
  status TEXT NOT NULL DEFAULT 'locked'
    CHECK (status IN ('locked', 'in_progress', 'mastered')),
  mastery_score INTEGER NOT NULL DEFAULT 0
    CHECK (mastery_score >= 0 AND mastery_score <= 100),
  completed_at TEXT,

  -- Metadatos pedagógicos del JSON
  phonetics_focus TEXT NOT NULL,
  speaking_scenario TEXT NOT NULL,
  mini_challenge_prompt TEXT NOT NULL,
  estimated_minutes INTEGER NOT NULL DEFAULT 15
);

-- 3. BANCO DE ERRORES CON REPETICIÓN ESPACIADA (SRS)
CREATE TABLE IF NOT EXISTS mistake_bank (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_said TEXT NOT NULL,
  corrected TEXT NOT NULL,
  natural_native_version TEXT NOT NULL,
  explanation_es TEXT NOT NULL,
  category TEXT NOT NULL
    CHECK (category IN ('pronunciation', 'grammar', 'vocabulary')),
  times_seen INTEGER NOT NULL DEFAULT 1 CHECK (times_seen >= 1),
  next_review_date TEXT NOT NULL,        -- ISO-8601 UTC date/timestamp
  resolved INTEGER NOT NULL DEFAULT 0 CHECK (resolved IN (0, 1)),

  -- Soporte SRS y deduplicación determinista
  unit_id TEXT REFERENCES curriculum_units(id),
  normalized_key TEXT NOT NULL UNIQUE,   -- p.ej. "grammar::i went to london"
  srs_interval_days INTEGER NOT NULL DEFAULT 1 CHECK (srs_interval_days >= 1),
  consecutive_correct INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_correct >= 0),
  last_seen_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- 4. RESÚMENES COMPACTOS DE SESIÓN (máximo 100 palabras generadas por Gemini al cerrar)
CREATE TABLE IF NOT EXISTS session_summaries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  unit_id TEXT REFERENCES curriculum_units(id),
  cefr_level TEXT NOT NULL
    CHECK (cefr_level IN ('A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  summary_text TEXT NOT NULL,
  understood_well TEXT,
  pending_topics TEXT,
  turns_count INTEGER NOT NULL DEFAULT 0 CHECK (turns_count >= 0),
  duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  created_at TEXT NOT NULL
);

-- 5. REGISTRO DE CONSUMO Y PRESUPUESTO API
CREATE TABLE IF NOT EXISTS api_usage_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  call_type TEXT NOT NULL
    CHECK (call_type IN (
      'tutor_greeting',
      'tutor_turn',
      'placement',
      'session_summary',
      'mistake_drill',
      'health_check'
    )),
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  thought_tokens INTEGER NOT NULL DEFAULT 0 CHECK (thought_tokens >= 0),
  audio_duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (audio_duration_ms >= 0),
  estimated_cost_usd REAL NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
  estimated_cost_eur REAL NOT NULL DEFAULT 0 CHECK (estimated_cost_eur >= 0),
  created_at TEXT NOT NULL
);

-- 6. TABLA AUXILIAR: TURNOS DE LA SESIÓN ACTIVA (buffer efímero local)
-- Permite recuperar la conversación si la app se cierra y resumirla en session_summaries.
-- Nunca se envían más de los últimos 8 turnos (solo en texto) a la API.
CREATE TABLE IF NOT EXISTS active_session_turns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_uid TEXT NOT NULL,
  turn_index INTEGER NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'tutor')),
  text_content TEXT NOT NULL,
  tutor_es_hint TEXT,
  pronunciation_feedback TEXT,
  corrections_json TEXT,
  created_at TEXT NOT NULL
);

-- ÍNDICES PARA CONSULTAS CALIENTES
CREATE INDEX IF NOT EXISTS idx_curriculum_status_order
  ON curriculum_units (status, order_index);

CREATE INDEX IF NOT EXISTS idx_mistakes_due
  ON mistake_bank (resolved, next_review_date, times_seen DESC);

CREATE INDEX IF NOT EXISTS idx_summaries_created
  ON session_summaries (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_usage_month
  ON api_usage_log (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_active_turns_session
  ON active_session_turns (session_uid, turn_index DESC);
```

---

## 4. Integración Gemini API (`@google/genai`), Audio Nativo y JSON Estructurado

### 4.1 Patrón de Llamada Multimodal con `@google/genai`
Se utiliza `ai.models.generateContent` del SDK oficial `@google/genai` con `responseMimeType: 'application/json'`, `responseSchema` nativo (`Type`/`Schema`), audio nativo en `inlineData` y estrategia **Free-first con fallback automático a Paid ante HTTP 429 (`RESOURCE_EXHAUSTED`)**:

> **Regla importante de `gemini-3.8-flash`:** Se utiliza `thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }` para mantener baja latencia en voz y mínimo consumo de tokens de pensamiento.

```typescript
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

// 1. Intenta primero con GEMINI_API_KEY_FREE; solo ante HTTP 429 (RESOURCE_EXHAUSTED)
//    reintenta automáticamente con GEMINI_API_KEY_PAID (si está configurada).
const ai = new GoogleGenAI({ vertexai: false, apiKey: activeKey });

const response = await ai.models.generateContent({
  model: activeModel, // 'gemini-3.8-flash' por defecto o 'gemini-3.5-flash-lite'
  contents: slidingWindowContents, // Máx 7 turnos previos (SOLO texto) + 1 actual (inlineData audio/m4a)
  config: {
    systemInstruction: compactSystemInstruction,
    responseMimeType: 'application/json',
    responseSchema: TUTOR_TURN_RESPONSE_SCHEMA,
    maxOutputTokens: 1024,
    thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
  },
});

const parsed = TutorTurnResponseZodSchema.parse(JSON.parse(response.text ?? '{}'));
// Métricas reales en response.usageMetadata (promptTokenCount, candidatesTokenCount, thoughtsTokenCount)
```

### 4.2 Contrato JSON Estructurado (`responseSchema` + Validación Zod) y Mejoras Pedagógicas
`TUTOR_TURN_RESPONSE_SCHEMA` (en `src/domain/tutorSchemas.ts`) utiliza la sintaxis nativa `Type` / `Schema` de `@google/genai`, y `TutorTurnResponseZodSchema` valida y acota los rangos numéricos en TypeScript inmediatamente después de `JSON.parse`:
- **Conversación primero, corrección aparte:** `tutor_reply_en` (`STRING`, acento americano estándar por defecto y charla natural sin sermones), `tutor_reply_es_hint` (`STRING`), `transcription_user` (`STRING`), `has_errors` (`BOOLEAN`).
- **Correcciones y tips desplegables (máx. 1–2 errores clave):**
  - `corrections` (`ARRAY` de `{ original, corrected, native_way, explanation_es, category }`, acotado a máx. 2 correcciones prioritarias calibradas por `correction_strictness`).
  - `pronunciation_feedback` (`STRING`) + **`pronunciation_tip`** (`STRING | null`, detecta fallos reales de hispanohablantes sobre audio nativo: vocales `ship/sheep`, `/h/` aspirada, `s` líquida como `school`, `-ed`, ritmo).
  - **`uk_difference`** (`STRING | null`, solo si `uk_notes_enabled = true` y aparece diferencia relevante US/UK como `elevator/lift` o `apartment/flat`).
  - **`connected_speech_tip`** (`STRING | null`, ocasional cuando encaje de forma natural, ej. `"going to" -> "gonna"`).
  - **`turn_8_mini_summary`** (`STRING | null`, mini resumen de cierre al completar el turno 8 de la ventana).
- **Progresión y SRS:** `unit_progress_delta` (`INTEGER`, `0..25`), `unit_mastered` (`BOOLEAN`), `mini_challenge_score` (`INTEGER`, `0..100`), `resolved_mistake_ids` (`ARRAY` de `INTEGER`).
- **Esquemas adicionales:** `SHADOWING_PHRASE_RESPONSE_SCHEMA`, `SHADOWING_EVAL_RESPONSE_SCHEMA` (evaluación enfocada en ritmo y entonación), `REPHRASE_SIMPLER_RESPONSE_SCHEMA` ("Repite más fácil" en inglés sencillo sin pasar al español), `SPEAKING_HINT_RESPONSE_SCHEMA` ("Dame una pista" con 2–3 inicios sugeridos) y `PLACEMENT_SPEAKING_EVAL_RESPONSE_SCHEMA`.

### 4.3 Paquete Compacto de Contexto en `system_instruction`
Antes de cada llamada, `promptBuilder.ts` consulta SQLite y serializa un bloque compacto (~350–550 tokens) que incluye:
- `nivel_actual`, `politica_idioma`, `unidad_en_curso`, `ultimas_10_unidades_dominadas_NO_REPETIR`.
- **`errores_objetivo_silenciosos_mistake_bank`:** hasta los **3 errores pendientes** más prioritarios/frecuentes de `mistake_bank` inyectados de forma silenciosa para que el tutor guíe la charla hacia esas estructuras sin avisar explícitamente al alumno.
- `preferencias_tutor`: `base_accent`, `uk_notes_enabled`, `correction_strictness`, `extra_tutor_instructions` (instrucciones libres del usuario desde Ajustes).
- `turno_actual_en_ventana` (`1..8`), `is_turn_8_wrapup`, `resumen_ultima_sesion` y `modo_practica` (`'normal_unit' | 'mistake_drill' | 'shadowing'`).

---

## 5. Reglas Pedagógicas, Onboarding, Progresión y SRS

### 5.1 Examen de Nivel Inicial (Onboarding Adaptativo de 10 Pasos)
Se lanza automáticamente si `user_profile.placement_completed = 0`:
1. **Atajo A0 opcional:** en la pantalla introductoria se ofrece el botón *"Empiezo desde cero absoluto (A0)"* para usuarios sin base previa, o iniciar el test adaptativo de 10 pasos.
2. **Pasos 1–7 (Comprensión, gramática y vocabulario adaptativos):**
   - Comienza en banda **A2**; aciertos suben dificultad (`A2 → B1 → B2 → C1 → C2`) y fallos bajan (`A2 → A1 → A0`) mediante un algoritmo escalonado en `placementEngine.ts`.
   - Contenido precargado en local + verificación contextual ligera cuando haga falta, evitando latencia innecesaria.
3. **Pasos 8–10 (3 respuestas habladas por micrófono):**
   - Tres prompts de dificultad calibrada a la banda provisional tras el paso 7.
   - El audio grabado se envía a Gemini (`call_type = 'placement'`) para evaluar fluidez, inteligibilidad fonética, precisión gramatical y riqueza léxica real.
4. **Resolución del examen (transacción SQLite atómica):**
   - Determina `cefr_level` real y `start_unit_id` (p. ej. si el usuario domina A1 pero falla en Present Perfect, entra en `A2-01` o `A2-04`).
   - Marca automáticamente todas las unidades con `order_index < start_unit.order_index` como `status = 'mastered'`, `mastery_score = 100`, `completed_at = now()`.
   - Marca `start_unit` como `status = 'in_progress'`, `mastery_score = 0`.
   - Inicializa `speech_rate` acorde al nivel asignado y guarda `placement_completed = 1`.

### 5.2 Inicio Automático por Voz al Abrir la App
Cuando `placement_completed = 1`:
1. `app/index.tsx` redirige directamente a `/(tabs)/tutor`.
2. La pantalla solicita permiso de micrófono (si no se concedió aún), lee el contexto compacto de SQLite y ejecuta una llamada ligera `call_type = 'tutor_greeting'` (sin audio de entrada).
3. El tutor saluda automáticamente en voz alta usando `expo-speech` (`speech_rate` del perfil), hace referencia breve a `resumen_ultima_sesion` o a uno de los `top_5_errores_pendientes_de_repasar`, y formula una pregunta inicial abierta sobre el `speaking_scenario` de la unidad `in_progress`.

### 5.3 Progresión Estricta hasta C2 sin Repeticiones
- **Una unidad a la vez:** Existe siempre como máximo una fila con `status = 'in_progress'`.
- **Prohibición explícita de repetición:** El `system_instruction` incluye `ultimas_10_unidades_dominadas_NO_REPETIR` (y el filtro SQL excluye cualquier unidad `mastered` como lección activa). El tutor **tiene estrictamente prohibido** volver a dar clase sobre un tema `mastered`, salvo una micro-corrección puntual si el fallo reaparece en `mistake_bank`.
- **Acumulación de dominio y Mini-reto obligatorio (>= 80/100):**
  - En turnos normales (`challenge_mode = false`), `unit_progress_delta` (acotado a `0..25`) suma puntos a `mastery_score` hasta un **techo máximo de 75/100**.
  - Al alcanzar `mastery_score >= 75`, la UI muestra el indicador *"Mini-reto final desbloqueado"* y activa `challenge_mode = true` usando el `mini_challenge_prompt` de la unidad.
  - En `progressionEngine.ts`, la unidad solo pasa a `mastered` si **`challenge_mode === true` y `mini_challenge_score >= 80`** (independientemente de si el modelo devolvió `unit_mastered: true` antes de tiempo).
  - Al aprobar (`>= 80/100`):
    1. Unidad actual → `status = 'mastered'`, `mastery_score = 100`, `completed_at = now()`.
    2. Siguiente unidad (`order_index + 1`) → `status = 'in_progress'`, `mastery_score = 0`.
    3. Actualiza `user_profile.current_unit_id`, `cefr_level` (si cambia de banda), `xp += 100`, `streak_days`, y ajusta `speech_rate` automáticamente si `speech_rate_manual_override = 0`.

### 5.4 Política de Idioma Progresivo y Velocidad TTS
| Nivel CEFR | `speech_rate` por defecto | Proporción Inglés / Español | Política de Feedback |
| :--- | :--- | :--- | :--- |
| **A0 – A1** | `0.75` – `0.80` | Frases muy cortas en inglés + apoyo guiado en español | Explicaciones claras en español; pronunciación silábica sencilla. |
| **A2 – B1** | `0.85` – `0.90` | ~70–80% inglés conversacional | Correcciones y `explanation_es` en español; se fomenta pensar en inglés. |
| **B2 – C2** | `0.95` – `1.00` | 100% inglés (incluido feedback de error) | `explanation_es` se mantiene disponible solo si el usuario pulsa *"Ver explicación / traducción en español"*. |

### 5.5 Banco de Errores y Repetición Espaciada (`mistake_bank` + SRS)
- **Deduplicación:** Cada error genera una clave normalizada `normalized_key = "${category}::${normalize(corrected)}"`. Si ya existe en `mistake_bank`, incrementa `times_seen`, reinicia `consecutive_correct = 0`, fija `srs_interval_days = 1`, `resolved = 0` y programa `next_review_date = +1 día`.
- **Curva de intervalos (`srsService.ts`):** `1 día → 3 días → 7 días → 14 días → 30 días`.
- **Resolución automática:** Cuando `resolved_mistake_ids` confirma que el usuario aplicó correctamente un error en conversación real o en práctica dedicada, `consecutive_correct++` y avanza al siguiente intervalo; al llegar a `consecutive_correct >= 3` (o superar el intervalo de 14/30 días sin recaída), marca `resolved = 1`.
- **Modo "Practicar este error ahora":** Desde la pestaña Banco de Errores, lanza una micro-sesión focalizada de 3 a 5 turnos en el Tutor sobre ese fallo concreto sin modificar el progreso de la unidad `in_progress` actual.

### 5.6 Métodos de Adquisición Oral Avanzada (Fase 5)
1. **Enfoque Léxico (`Chunking` Conversacional):**
   - Al abrir una unidad o iniciar una sesión en `tutor.tsx`, el modelo propone exactamente **3 "chunks"** nativos reales (bloques/colocaciones multipalabra como *"I'm about to..."*, *"It turns out that..."*, *"Would you mind..."*) en `session_chunks`.
   - `ChunksGoalBar.tsx` los muestra en una barra colapsable arriba del chat con la meta **"Usa al menos 2 en esta charla"** y va marcando en verde cada chunk devuelto en `chunks_used_correctly` (normalizado vía `acquisitionHelpers.ts`).
2. **Aprendizaje Basado en Tareas (`TBLT` — Roleplay con Misión en Mini-reto Final):**
   - Al alcanzar el techo `mastery_score >= 75` en una unidad, el mini-reto final (compuerta `>= 80/100`) se convierte en un **Roleplay realista de 6 a 8 turnos** en el que el tutor adopta un personaje cotidiano acorde al nivel (camarero, compañero de trabajo, recepcionista, soporte técnico, amigo) y el alumno debe resolver una misión concreta en inglés antes del turno 8.
   - `MissionCard.tsx` presenta `"Tu misión"` (`roleplay_mission`: `tutor_persona`, `user_mission_es`, `success_criteria_es`) al activar el mini-reto.
3. **Recuerdo Activo Oral Rápido (Estilo Pimsleur en `mistakes.tsx` → `mistake_drill`):**
   - Al pulsar **"Practicar este error ahora"** en `mistakes.tsx`, `geminiService.startMistakeDrill()` lanza una ronda rápida de **3 a 5 turnos cortos** donde el tutor plantea situaciones reales cotidianas que obligan al usuario a producir la estructura corregida en voz alta desde su memoria **sin revelar la respuesta escrita por adelantado** (`hide_target_before_attempt: true`, evaluado mediante `drill_turn_passed` + `srsService.ts`).

### 5.7 Avatar Expresivo 2D Opcional y Humor Natural (0 € extra)
- **Emociones y humor en `tutorSchemas.ts` y `promptBuilder.ts`:** `tutor_emotion` (`neutral | happy | playful | laughing | encouraging | proud | surprised | thinking`) sincronizado con bromas ligeras, guiños y humor cotidiano en inglés americano comprensible para `nivel_actual`.
- **`TutorAvatar.tsx` (`react-native-svg`, coste 0 €):** avatar compacto 2D encima del chat con 4 estados en tiempo real (`idle` con parpadeo periódico, `listening` reactivo al nivel del micrófono, `thinking` con gesto pensativo, y `speaking` con animación de boca sincronizada a `subscribeTtsSpeaking` de `ttsService.ts`).
- **Migración SQLite V5 y `settings.tsx`:** `avatar_enabled` (por defecto activado) y `avatar_style` (`alex | maya | nova`) editables desde Ajustes con vista previa interactiva.

### 5.8 Claves API por Dispositivo (BYOK con `expo-secure-store`) y Perfil APK Limpio (`share`)
- **`src/config/apiKeyStore.ts` + `expo-secure-store`:** guarda las claves `GEMINI_API_KEY_FREE` y `GEMINI_API_KEY_PAID` cifradas en el almacenamiento seguro del teléfono del usuario y las hidrata al arrancar en `DbProvider.tsx` (`subscribeApiKeyChanges` actualiza todas las pantallas al instante).
- **Prioridad en `src/config/env.ts`:** `secure_store` > `expo_extra` > `process_env` > `missing`. Las copias de seguridad SQLite JSON jamás exportan claves API.
- **UI en `app/env-setup.tsx` y `app/(tabs)/settings.tsx`:** `ApiKeyManagerCard.tsx` guía paso a paso para obtener una clave gratuita en `aistudio.google.com/apikey` (`AIza` / `AQ.`), permite pegarla, cambiarla o borrarla del teléfono.
- **Perfil `share` en `eas.json` (`CLEAN_BUILD_NO_KEYS=1` en `app.config.ts`):** genera un `.apk` limpio sin claves incrustadas listo para compartir con cualquier persona, manteniendo intacto el perfil `preview` personal.

---

## 6. Seguridad (`.env`) y Control de Costes (Presupuesto 10 €/mes)

### 6.1 Gestión de Credenciales (`.env`) y Estrategia Dual Free/Paid
- Las claves `GEMINI_API_KEY_FREE` (obligatoria) y `GEMINI_API_KEY_PAID` (opcional) viven **únicamente** en `.env` en la raíz del proyecto (incluido en `.gitignore`). Se aceptan prefijos `AQ.` o `AIza`.
- Se versiona únicamente `.env.example` sin secretos reales.
- `app.config.ts` inyecta ambas claves en `expo.extra`, leídas por `src/config/env.ts` tanto en runtime Android (`expo-constants`) como en Node (`process.env`).
- Toda petición en `geminiService.ts` intenta primero `GEMINI_API_KEY_FREE`; solo ante HTTP 429 (`RESOURCE_EXHAUSTED`) reintenta con `GEMINI_API_KEY_PAID`. En `api_usage_log` se registra `key_tier` (`'free' | 'paid'`) y **solo las llamadas `paid` suman coste al presupuesto mensual de 10 €**.

### 6.2 Compresión de Historial y Reglas de Ahorro de Tokens
1. **Ventana máxima de 8 turnos:** Solo los últimos 7 turnos anteriores (únicamente en texto) + el turno actual del usuario se envían a Gemini.
2. **Audio de un solo uso:** El binario base64 del micrófono **jamás** se reenvía en turnos posteriores; a partir del turno siguiente solo viaja su `transcription_user`.
3. **Tope de grabación:** Límite suave de 45 segundos por turno hablado (~1.440 tokens de audio como máximo por mensaje).
4. **Cierre compacto de sesión:** Al salir de la app (`AppState` background) o cambiar de sesión, se genera un resumen de máximo 100 palabras (`session_summaries`) y se limpian los `active_session_turns` antiguos.

### 6.3 Tarifas Oficiales y Proyección frente a 10 €/mes
Según la documentación oficial vigente de Gemini Developer API:

| Modelo | Nivel | Input (por 1M tokens) | Output incl. thinking (por 1M tokens) | Notas |
| :--- | :--- | :--- | :--- | :--- |
| **`gemini-3.8-flash`** (Default) | Free Tier | Gratis | Gratis | Sujeto a límites de peticiones por minuto/día. |
| **`gemini-3.8-flash`** (Default) | Paid Standard | **$0.75** (hasta 31/12/2026) / **$1.50** (desde 01/01/2027) | **$3.75** (hasta 31/12/2026) / **$7.50** (desde 01/01/2027) | Modelo por defecto para mejor precisión fonética y pedagógica. |
| **`gemini-3.5-flash-lite`** (Modo Eco) | Paid Standard | **$0.30** | **$2.50** | Opción de ahorro en Ajustes. |
| **`gemini-3.8-flash-lite-tts`** (Voz IA por defecto) | Paid Standard | **$0.50** (2026) / **$1.00** (2027+) | **$6.00** (2026) / **$12.00** (2027+, ~25 tok/s audio) | Voz nativa americana en Fase 4; `0 €` en Free Tier y con caché local en repeticiones. |
| **`gemini-3.8-flash-tts`** (Alta fidelidad) | Paid Standard | **$0.50** (2026) / **$1.00** (2027+) | **$9.00** (2026) / **$18.00** (2027+, ~25 tok/s audio) | Opción de estudio expresivo si se solicita en override. |

- **Tokens de audio:** ~32 tokens por segundo de audio (10 s ≈ 320 tokens; 60 s ≈ 1.920 tokens).
- **Estimación de turno típico de voz (`gemini-3.8-flash` Paid 2026):**
  - Input: ~900 tokens texto (system + 7 turnos texto) + ~320 tokens audio (10 s) = ~1.220 tokens → ~$0.000915 USD.
  - Output (JSON + low thinking): ~420 tokens → ~$0.001575 USD.
  - Total por turno: **~$0.00249 USD (≈ 0,0023 €)** → **~4.300 turnos de voz al mes dentro de 10 €** (~140 turnos diarios).
- **Telemetría en `api_usage_log`:** Cada llamada registra `total_input_tokens`, `total_output_tokens` y `total_thought_tokens` reales de `interaction.usage` (calculando el coste USD según fecha y convirtiendo a EUR con tasa configurable en `src/config/pricing.ts`), mostrando barras de alerta al 80% y bloqueo opcional de seguridad al 95% del presupuesto mensual.

### 6.4 Regla Estricta de Costes y Pruebas Offline (Obligatoria)
1. **Queda PROHIBIDO ejecutar llamadas reales (live tests)** a la API de Google Gemini de forma automática durante el desarrollo o las verificaciones.
2. **100 % mocks/stubs en tests:** Todos los tests unitarios y de integración de `geminiService.ts`, `promptBuilder.ts`, fallback `429` y demás motores deben ejecutarse en local usando mocks/stubs simulados y SQLite en memoria, sin consumir cuota real (ni `free` ni `paid`).
3. **Autorización explícita:** Solo se podrá ejecutar una única petición real cuando el usuario lo autorice explícitamente.
4. **Prohibido relanzar `test:gemini`:** No ejecutar ni repetir el script de verificación en vivo; validar todo únicamente con `npm.cmd run typecheck` y `npm.cmd test`.

---

## 7. Especificación de Pantallas (UI Limpia y Moderna)

1. **`/(tabs)/tutor` — Tutor de Voz, Listening y Speaking (Pantalla Principal):**
   - Cabecera compacta: badge de nivel CEFR (`A0`..`C2`), título de la unidad `in_progress`, barra `UnitProgressBar` (0–100) e indicador de mini-reto final, selector rápido de velocidad **`0.75x` | `1.0x` | `1.15x`**, botón **"Repetir último"** y botón **"Shadowing"**.
   - **Modo "Oído primero" (`audio_first_mode`):** reproduce el audio pero oculta/difumina por defecto `tutor_reply_en` para entrenar el oído antes que la vista. Debajo de cada burbuja del tutor ofrece **"Escuchar"**, **"Ver texto"** y **"Traducir"**.
   - **Tarjeta desplegable `FeedbackCard`:** muestra de forma limpia y colapsable las 1–2 correcciones gramaticales, `pronunciation_tip`, `uk_difference`, `connected_speech_tip` y el `turn_8_mini_summary` solo cuando existan en la respuesta.
   - **Botones de rescate rápido junto al micrófono:** **"Repite más fácil"** (reformula en inglés sencillo sin pasar al español) y **"Dame una pista"** (2–3 inicios de frase o palabras sugeridas).
   - **Modo Shadowing integrado:** genera frase natural acorde a la unidad actual, reproduce audio en `0.75x / 1.0x / 1.15x` y evalúa entonación y ritmo.
   - **Captura de audio manual (Fase 4 - `expo-audio`):** botón manual **"Tocar para hablar / parar"** o **"Mantener pulsado"** (sin VAD continuo) grabando en **M4A/AAC a 16 kHz mono**.
2. **`/(tabs)/roadmap` — Mapa de Progreso (A0 → C2):**
   - Camino vertical agrupado por bandas MCER (`A0` a `C2`) con las 70 unidades.
   - Estados visuales diferenciados: **Dominada** (verde + puntuación `mastery_score` y fecha), **En curso** (destacada + progreso actual), **Bloqueada** (candado + vista previa de objetivos).
   - Al pulsar una unidad muestra su `grammar_focus`, `vocabulary_target`, `phonetics_focus` y `mini_challenge_prompt`.
3. **`/(tabs)/mistakes` — Banco de Errores (SRS):**
   - Filtros por categoría (`Todos`, `Pronunciación`, `Gramática`, `Vocabulario`) y estado (`Pendientes de repaso`, `Activos`, `Resueltos`).
   - Cada tarjeta muestra frecuencia (`times_seen`), próxima fecha SRS (`next_review_date`), contraste `user_said` vs `corrected` vs `natural_native_version`, y botón **"Practicar este error ahora"** que abre el Tutor en `modo_practica = 'mistake_drill'`.
4. **`/(tabs)/settings` — Ajustes Editables y Consumo:**
   - **Voz Híbrida del Tutor (Fase 4):** selector de motor (**Voz IA Nativa (Recomendada)** vía `gemini-3.8-flash-lite-tts` con fallback 429 + caché WAV local de 0 llamadas en repetición/velocidad, vs **Voz local gratuita (Offline)** vía `expo-speech` seleccionando la mejor voz `en-US` instalada), selector de voz contextual (`Kore`, `Zephyr`, `Puck`, `Achird`, `Sulafat`, `Charon`, `Aoede`, `Iapetus` o voces `en-US` del dispositivo) y botón **"Probar voz actual"**.
   - Acento base (`Americano en-US` / `Británico en-GB`) + interruptor de notas británicas (`uk_difference`).
   - Nivel de exigencia en correcciones (`Suave` / `Equilibrado` / `Estricto`).
   - Presets de velocidad TTS (**`0.75x`**, **`1.0x`**, **`1.15x`**) + prueba de voz.
   - Interruptor **Modo "Oído primero"** y campo de texto libre **"Instrucciones extra para el tutor"**.
   - **Monitor de Consumo (`BudgetGauge`):** tokens y llamadas Free vs Paid (incluyendo `call_type = 'tts'`), sumando gasto al presupuesto de 10 €/mes únicamente cuando se usa `paid`.
   - Botón **Rehacer examen de nivel** y exportación/importación SQLite (Fase 5).

---

## 8. Plan de Implementación por Fases (Fases 1 a 5)

| Fase | Alcance y Entregables | Criterio de Verificación |
| :--- | :--- | :--- |
| **Fase 0 (Actual)** | `PLAN.md` y `curriculum_a0_c2.json` (70 unidades A0–C2). | Validación sintáctica/estructural de JSON (70 unidades, 10 por nivel, `order_index` 1..70) y aprobación del usuario. |
| **Fase 1** | Inicialización Expo + TypeScript + Expo Router, `.gitignore`, `.env.example`, `app.config.ts`, `expo-sqlite` (`schema.ts`, `seed.ts` cargando las 70 unidades, repositorios base) y pantalla `env-setup.tsx`. | Compilación TypeScript limpia, tests unitarios de DB/seed pasando, arranque en Expo verificando las 70 unidades cargadas en SQLite. |
| **Fase 2** | `src/services/geminiService.ts` (`@google/genai` Interactions API + audio inline `audio/m4a` + `response_format` JSON estricto + `zod` + logging en `api_usage_log`) y `promptBuilder.ts`. | Pruebas unitarias con mocks de `geminiService` y `promptBuilder` + prueba real de conexión/health-check con `.env`. |
| **Fase 3** | Examen de nivel adaptativo de 10 pasos (`placementEngine.ts` + `app/placement.tsx`), 3 turnos hablados y lógica de desbloqueo/marcado automático de unidades inferiores como `mastered`, más `progressionEngine.ts`. | Tests de `placementEngine` y `progressionEngine` (verificando techo 75/100 y compuerta `>= 80/100`), flujo completo en dispositivo/emulador. |
| **Fase 4** | Grabación manual con `expo-audio` en M4A/AAC 16 kHz mono sin VAD (`audioService.ts` + `AudioWaveform.tsx`), envío de audio nativo `inlineData` en Tutor, Shadowing y Placement, motor `srsService.ts`, resúmenes automáticos en `session_summaries` (`sessionLifecycle.ts`), Migración SQLite V4 (`tts_engine`, `gemini_tts_voice`, `api_usage_log` `'tts'`) y TTS Híbrido (`gemini-3.8-flash-lite-tts` Free/429 Paid + caché WAV local + respaldo automático `expo-speech`). | Validación 100 % offline con `npm.cmd run typecheck` y tests locales con mocks (`phase4.voice_srs.test.ts`), cero llamadas reales a Gemini. |
| **Fase 5** | 3 métodos de adquisición oral (`Chunking` + `ChunksGoalBar`, `TBLT` Roleplay + `MissionCard`, Recuerdo Activo Oral Pimsleur vía `startMistakeDrill`), Mapa interactivo de 70 unidades A0–C2 (`roadmap.tsx`) con filtros CEFR y acceso directo/repaso, Banco de Errores completo (`mistakes.tsx`) con filtros y *"Practicar este error ahora"*, Ajustes (`settings.tsx`) con `BudgetGauge` (€10/mes Free vs Paid/TTS) y Exportación/Importación SQLite JSON (`backupService.ts`). | Validación 100 % offline con `npm.cmd run typecheck` y tests locales con mocks (`phase5.acquisition_backup.test.ts`), cero llamadas reales a Gemini. |

---

## 9. Riesgos Técnicos y Mitigaciones

1. **Variables `.env` en Expo (`GEMINI_API_KEY` vs `EXPO_PUBLIC_*`):** Expo solo expone automáticamente variables con prefijo `EXPO_PUBLIC_`. **Mitigación:** `app.config.ts` leerá `process.env.GEMINI_API_KEY` en tiempo de empaquetado (vía `dotenv`) y la expondrá únicamente en memoria a `Constants.expoConfig?.extra?.geminiApiKey`, respetando el nombre exacto `GEMINI_API_KEY` en `.env`.
2. **Ciclo de vida de `expo-av` en SDKs recientes de Expo:** Expo ha ido introduciendo `expo-audio` como sucesor de `expo-av`. **Mitigación:** Toda la grabación se aísla detrás de la interfaz `AudioRecorderAdapter` en `src/services/audioService.ts`, permitiendo intercambiar el driver sin tocar pantallas ni `geminiService.ts`.
3. **Políticas de ejecución en PowerShell (Windows):** En entornos Windows con `ExecutionPolicy` restrictiva, `npm` o `npx` pueden fallar al invocar `.ps1`. **Mitigación:** Documentar y utilizar `npm.cmd` / `npx.cmd` o `node` en scripts locales.
4. **Cierre abrupto de sesión móvil:** El usuario puede minimizar o cerrar la app sin pulsar "Finalizar sesión". **Mitigación:** Cada turno se persiste al instante en `active_session_turns`; un listener de `AppState` dispara la generación de `session_summaries` al pasar a segundo plano (y si falla por red, se resume al iniciar la siguiente sesión).
5. **Promoción prematura de unidades por parte del LLM:** Un modelo podría devolver `unit_mastered: true` tras un solo turno bueno. **Mitigación:** `progressionEngine.ts` aplica reglas deterministas en local: `unit_mastered` se ignora salvo que `challenge_mode === true` y `mini_challenge_score >= 80`.

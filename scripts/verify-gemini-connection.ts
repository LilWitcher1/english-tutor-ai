import 'dotenv/config';
import { getEnvStatus, getGeminiKeys } from '../src/config/env';
import { VALID_GEMINI_MODELS } from '../src/config/pricing';
import { createGeminiService } from '../src/services/geminiService';
import type { TutorContextPacket } from '../src/services/promptBuilder';

async function verifyLiveModels(freeKey: string): Promise<string[]> {
  const res = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
    {
      headers: { 'x-goog-api-key': freeKey },
    }
  );

  if (!res.ok) {
    throw new Error(`Models endpoint returned HTTP ${res.status}`);
  }

  const payload = (await res.json()) as {
    models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
  };

  const availableNames = new Set(
    (payload.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => (m.name ?? '').replace(/^models\//, ''))
  );

  const missing = VALID_GEMINI_MODELS.filter((id) => !availableNames.has(id));
  if (missing.length > 0) {
    throw new Error(`Missing models in live API: ${missing.join(', ')}`);
  }

  return [...VALID_GEMINI_MODELS];
}

async function main() {
  const status = getEnvStatus();
  console.log('ENV_STATUS', {
    configured: status.configured,
    free: {
      configured: status.free.configured,
      maskedKey: status.free.maskedKey,
      source: status.free.source,
    },
    paid: {
      configured: status.paid.configured,
      maskedKey: status.paid.maskedKey,
      source: status.paid.source,
    },
    activeModel: status.activeModel,
  });

  const { freeKey, paidKey } = getGeminiKeys();
  const primaryKey = freeKey ?? paidKey;
  if (!primaryKey) {
    throw new Error('No Gemini API key configured.');
  }
  const verifiedModels = await verifyLiveModels(primaryKey);
  console.log('VERIFIED_MODELS_OK', verifiedModels);

  const service = createGeminiService({ requestTimeoutMs: 15_000 });

  const healthDefault = await service.checkConnection('gemini-3.8-flash');
  console.log('HEALTH_CHECK_DEFAULT', {
    requestedModel: 'gemini-3.8-flash',
    servedModel: healthDefault.model,
    ok: healthDefault.data.ok,
    reply: healthDefault.data.reply,
    keyTier: healthDefault.keyTier,
    usage: healthDefault.usage,
  });

  const healthLite = await service.checkConnection('gemini-3.5-flash-lite');
  console.log('HEALTH_CHECK_LITE', {
    requestedModel: 'gemini-3.5-flash-lite',
    servedModel: healthLite.model,
    ok: healthLite.data.ok,
    reply: healthLite.data.reply,
    keyTier: healthLite.keyTier,
    usage: healthLite.usage,
  });

  const samplePacket: TutorContextPacket = {
    nivel_actual: 'A0',
    politica_idioma:
      'Nivel A0-A1: Usa frases muy cortas y pausadas en inglés. Da explicaciones, ánimos y correcciones en español claro.',
    preferencias_tutor: {
      base_accent: 'en-US',
      uk_notes_enabled: true,
      correction_strictness: 'balanced',
      extra_tutor_instructions: '',
      avatar_style: 'alex',
      tutor_name: 'Alex',
      learning_goal: 'daily_conversation',
    },
    unidad_en_curso: {
      id: 'A0-01',
      title: 'English Sounds, Vowel Basics & Alphabet Survival',
      grammar_focus:
        'Spelling names aloud and recognizing core letter-to-sound patterns.',
      vocabulary_target: ['spell', 'letter', 'name', 'email', 'dot', 'at'],
      phonetics_focus: 'Aspirated /h/ and s+consonant without epenthetic e.',
      speaking_scenario: 'Hotel front-desk check-in spelling your name.',
      mastery_score: 0,
      challenge_mode: false,
      mini_challenge_prompt: 'Spell your first name and email aloud.',
    },
    ultimas_10_unidades_dominadas_NO_REPETIR: [],
    errores_objetivo_silenciosos_mistake_bank: [],
    resumen_ultima_sesion: 'Primera sesión del alumno.',
    modo_practica: 'normal_unit',
    turno_actual_en_ventana: 1,
    is_turn_8_wrapup: false,
  };

  const greeting = await service.generateGreeting(samplePacket);
  console.log('LIVE_GREETING_OK', {
    requestedModel: 'gemini-3.8-flash',
    servedModel: greeting.model,
    keyTier: greeting.keyTier,
    usage: greeting.usage,
    tutor_reply_en: greeting.data.tutor_reply_en,
    tutor_reply_es_hint: greeting.data.tutor_reply_es_hint,
    unit_progress_delta: greeting.data.unit_progress_delta,
    unit_mastered: greeting.data.unit_mastered,
  });
}

main().catch((err) => {
  console.error('VERIFY_GEMINI_FAILED', err instanceof Error ? err.message : err);
  process.exit(1);
});

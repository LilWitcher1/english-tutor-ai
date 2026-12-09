import {
  GoogleGenAI,
  ThinkingLevel,
  type Content,
  type GenerateContentConfig,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type Part,
  type Schema,
} from '@google/genai';
import type { z } from 'zod';
import { getGeminiKeys, type GeminiKeyPair } from '../config/env';
import {
  DEFAULT_GEMINI_TTS_MODEL,
  type GeminiModelId,
  type GeminiTtsModelId,
} from '../config/envCore';
import { ensurePlayableWavBase64 } from './audioUtils';
import {
  isUnintelligibleAudioResponse,
} from '../domain/audioTurnHelpers';
import {
  AVATAR_STYLE_OPTIONS,
  getAvatarStyleMeta,
  getOtherAvatarNames,
} from '../domain/avatarConfig';
import {
  enforceSpeakerIdentity,
  sanitizeRoleplayMissionPersona,
} from '../domain/identityGuard';
import {
  buildCustomRoleplayScenarioFromGenerated,
  validateCustomRoleplayDraft,
  type CustomRoleplayDraftInput,
} from '../domain/customRoleplay';
import { getLearningGoalMeta } from '../domain/learningGoals';
import { extractSessionFacts } from '../domain/sessionSummaryHelpers';
import type { AvatarStyle, BaseAccent, LearningGoal } from '../domain/types';
import { logApiUsage } from '../db/repositories/usageRepo';
import type { SqlDatabase } from '../db/types';
import {
  CUSTOM_ROLEPLAY_GEN_RESPONSE_SCHEMA,
  CustomRoleplayGenZodSchema,
  EXPLAIN_ANSWER_RESPONSE_SCHEMA,
  ExplainAnswerZodSchema,
  HEALTH_CHECK_RESPONSE_SCHEMA,
  HealthCheckResponseZodSchema,
  PLACEMENT_SPEAKING_EVAL_RESPONSE_SCHEMA,
  PlacementSpeakingEvalZodSchema,
  REPHRASE_SIMPLER_RESPONSE_SCHEMA,
  RephraseSimplerZodSchema,
  ROLEPLAY_TURN_RESPONSE_SCHEMA,
  RoleplayTurnResponseZodSchema,
  SESSION_SUMMARY_RESPONSE_SCHEMA,
  SessionSummaryResponseZodSchema,
  SHADOWING_EVAL_RESPONSE_SCHEMA,
  SHADOWING_PHRASE_RESPONSE_SCHEMA,
  ShadowingEvalZodSchema,
  ShadowingPhraseZodSchema,
  SPEAKING_HINT_RESPONSE_SCHEMA,
  SpeakingHintZodSchema,
  STORY_REFLECTION_RESPONSE_SCHEMA,
  StoryReflectionResponseZodSchema,
  TUTOR_TURN_RESPONSE_SCHEMA,
  TutorTurnResponseZodSchema,
  type ExplainAnswerResponse,
  type GeneratedSessionSummary,
  type HealthCheckResponse,
  type PlacementSpeakingEvalResponse,
  type RephraseSimplerResponse,
  type RoleplayTurnResponse,
  type ShadowingEvalResponse,
  type ShadowingPhraseResponse,
  type SpeakingHintResponse,
  type StoryReflectionResponse,
  type TutorCorrection,
  type TutorTurnResponse,
} from '../domain/tutorSchemas';
import type { MiniStory } from '../domain/miniStories';
import type { RoleplayScenario } from '../domain/roleplayScenarios';
import type {
  ActiveSessionTurn,
  ApiCallType,
  ApiKeyMode,
  ApiKeyTier,
  CEFRLevel,
  CurriculumUnit,
} from '../domain/types';
import {
  buildSlidingWindowContents,
  buildTutorSystemInstruction,
  MAX_HISTORY_TURNS,
  type SupportedAudioMimeType,
  type TutorContextPacket,
} from './promptBuilder';

export interface InteractionTtsParams {
  model: GeminiTtsModelId | string;
  input: Array<{
    type: 'user_input';
    content: Array<{
      type: 'text';
      text: string;
      annotations?: Array<{
        type: 'speech_metadata';
        style?: string;
      }>;
    }>;
  }>;
  response_format: {
    type: 'audio';
    mime_type: 'audio/wav';
  };
  generation_config: {
    speech_config: Array<{
      voice: string;
      language?: string;
    }>;
  };
}

export interface InteractionTtsResponseLike {
  output_audio?: {
    data?: string;
    mime_type?: string;
  };
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      data?: string;
      mime_type?: string;
    }>;
  }>;
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
    total_thought_tokens?: number;
    total_tokens?: number;
  };
}

export interface GeminiClientLike {
  models: {
    generateContent(
      params: GenerateContentParameters
    ): Promise<Pick<GenerateContentResponse, 'text' | 'usageMetadata'>>;
  };
  interactions?: {
    create(
      params: InteractionTtsParams,
      options?: {
        timeout_ms?: number;
        fetch_options?: { signal?: AbortSignal };
        retry_config?: { strategy: 'none' };
      }
    ): Promise<InteractionTtsResponseLike>;
  };
}

export interface SynthesizeSpeechResult {
  audioBase64: string;
  mimeType: 'audio/wav';
  keyTier: ApiKeyTier;
  model: GeminiTtsModelId;
  usage: GeminiUsageSnapshot;
  audioDurationMs: number;
}

export type GeminiClientFactory = (apiKey: string) => GeminiClientLike;

export interface GeminiUsageSnapshot {
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  totalTokens: number;
}

export interface GeminiCallResult<T> {
  data: T;
  keyTier: ApiKeyTier;
  model: GeminiModelId;
  usage: GeminiUsageSnapshot;
}

export class GeminiRateLimitError extends Error {
  public readonly status = 429;
  public readonly attemptedPaidFallback: boolean;

  constructor(message: string, attemptedPaidFallback: boolean) {
    super(message);
    this.name = 'GeminiRateLimitError';
    this.attemptedPaidFallback = attemptedPaidFallback;
  }
}

export interface GeminiServiceOptions {
  defaultModel?: GeminiModelId;
  requestTimeoutMs?: number;
  ttsTimeoutMs?: number;
  free429CooldownMs?: number;
  keyMode?: ApiKeyMode;
  allowPaidTts?: boolean;
  transientFallbackModel?: GeminiModelId | null;
  db?: SqlDatabase | null;
  keysProvider?: () => GeminiKeyPair;
  clientFactory?: GeminiClientFactory;
}

const DEFAULT_REQUEST_TIMEOUT_MS = 45_000;
const DEFAULT_TTS_TIMEOUT_MS = 10_000;
const DEFAULT_FREE_429_COOLDOWN_MS = 10 * 60_000;

const freeKeyCooldownUntil = new Map<string, number>();

export function resetFreeKeyCooldownForTests(): void {
  freeKeyCooldownUntil.clear();
}

const TRANSIENT_HTTP_STATUSES = [408, 502, 503, 504] as const;

function defaultClientFactory(apiKey: string): GeminiClientLike {
  return new GoogleGenAI({
    vertexai: false,
    apiKey,
    httpOptions: {
      apiVersion: 'v1beta',
      retryOptions: { attempts: 1 },
    },
  }) as unknown as GeminiClientLike;
}

function readNumericProp(obj: unknown, key: string): number | null {
  if (!obj || typeof obj !== 'object') return null;
  const val = (obj as Record<string, unknown>)[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function readStringProp(obj: unknown, key: string): string | null {
  if (!obj || typeof obj !== 'object') return null;
  const val = (obj as Record<string, unknown>)[key];
  return typeof val === 'string' ? val : null;
}

export function isResourceExhausted429(error: unknown): boolean {
  if (!error) return false;

  if (typeof error === 'string') {
    const upper = error.toUpperCase();
    return upper.includes('RESOURCE_EXHAUSTED') || /\b429\b/.test(error);
  }

  if (typeof error !== 'object') return false;

  const candidates: unknown[] = [
    error,
    (error as Record<string, unknown>).error,
    (error as Record<string, unknown>).cause,
    (error as Record<string, unknown>).response,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    const statusNum =
      readNumericProp(candidate, 'status') ??
      readNumericProp(candidate, 'code') ??
      readNumericProp(candidate, 'statusCode');
    if (statusNum === 429) {
      return true;
    }

    const statusStr = (
      readStringProp(candidate, 'status') ??
      readStringProp(candidate, 'code') ??
      ''
    ).toUpperCase();
    if (statusStr === 'RESOURCE_EXHAUSTED' || statusStr === '429') {
      return true;
    }

    const message = readStringProp(candidate, 'message') ?? '';
    const upperMsg = message.toUpperCase();
    if (
      upperMsg.includes('RESOURCE_EXHAUSTED') ||
      /\b429\b/.test(message) ||
      upperMsg.includes('RATE_LIMIT')
    ) {
      return true;
    }
  }

  return false;
}

function isTransientMessageText(raw: string): boolean {
  const upper = raw.toUpperCase();
  return (
    upper.includes('UNAVAILABLE') ||
    upper.includes('TIMEOUT') ||
    upper.includes('ABORT') ||
    upper.includes('CANCELED') ||
    upper.includes('CANCELLED') ||
    upper.includes('FETCH FAILED') ||
    upper.includes('NETWORK REQUEST FAILED') ||
    upper.includes('DEADLINE_EXCEEDED') ||
    /\b(408|502|503|504)\b/.test(raw)
  );
}

export function isTransientUnavailableError(error: unknown): boolean {
  if (!error || isResourceExhausted429(error)) return false;

  if (typeof error === 'string') {
    return isTransientMessageText(error);
  }

  if (typeof error !== 'object') return false;

  const candidates: unknown[] = [
    error,
    (error as Record<string, unknown>).error,
    (error as Record<string, unknown>).cause,
    (error as Record<string, unknown>).response,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;

    const statusNum =
      readNumericProp(candidate, 'status') ??
      readNumericProp(candidate, 'code') ??
      readNumericProp(candidate, 'statusCode');
    if (
      statusNum !== null &&
      TRANSIENT_HTTP_STATUSES.includes(
        statusNum as (typeof TRANSIENT_HTTP_STATUSES)[number]
      )
    ) {
      return true;
    }

    const name = (readStringProp(candidate, 'name') ?? '').toUpperCase();
    if (name === 'ABORTERROR' || name === 'TIMEOUTERROR') {
      return true;
    }

    const statusStr = (
      readStringProp(candidate, 'status') ??
      readStringProp(candidate, 'code') ??
      ''
    ).toUpperCase();
    if (
      statusStr === 'UNAVAILABLE' ||
      statusStr === 'DEADLINE_EXCEEDED' ||
      statusStr === '408' ||
      statusStr === '502' ||
      statusStr === '503' ||
      statusStr === '504'
    ) {
      return true;
    }

    const message = readStringProp(candidate, 'message') ?? '';
    if (message && isTransientMessageText(message)) {
      return true;
    }
  }

  return false;
}

function normalizeTransientErrorMessage(
  err: unknown,
  timedOut: boolean,
  timeoutMs: number
): Error {
  if (timedOut) {
    const timeoutErr = new Error(
      `La respuesta de Gemini tardó más de ${Math.round(timeoutMs / 1000)}s y se canceló automáticamente. Vuelve a intentarlo.`
    );
    timeoutErr.name = 'TimeoutError';
    return timeoutErr;
  }

  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  const lower = rawMessage.toLowerCase();
  if (
    lower.includes('fetch request has been canceled') ||
    lower.includes('fetch failed') ||
    lower.includes('network request failed')
  ) {
    const netErr = new Error(
      'La conexión con Gemini se interrumpió o tardó demasiado. Comprueba tu señal y vuelve a intentarlo.'
    );
    netErr.name = 'NetworkError';
    return netErr;
  }

  return err instanceof Error ? err : new Error(rawMessage);
}

function createTimeoutController(timeoutMs: number): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`Request timeout after ${timeoutMs}ms`));
  }, timeoutMs);
  return {
    signal: controller.signal,
    cleanup: () => clearTimeout(timer),
  };
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return trimmed;
}

function extractUsage(
  response: Pick<GenerateContentResponse, 'usageMetadata'>
): GeminiUsageSnapshot {
  const meta = response.usageMetadata;
  const inputTokens = meta?.promptTokenCount ?? 0;
  const outputTokens = meta?.candidatesTokenCount ?? 0;
  const thoughtTokens = meta?.thoughtsTokenCount ?? 0;
  const totalTokens =
    meta?.totalTokenCount ?? inputTokens + outputTokens + thoughtTokens;

  return {
    inputTokens,
    outputTokens,
    thoughtTokens,
    totalTokens,
  };
}

function extractInteractionAudio(
  interaction: InteractionTtsResponseLike
): { data: string; mimeType?: string } | null {
  if (interaction.output_audio?.data) {
    return {
      data: interaction.output_audio.data,
      mimeType: interaction.output_audio.mime_type,
    };
  }

  const steps = interaction.steps ?? [];
  for (let s = steps.length - 1; s >= 0; s -= 1) {
    const step = steps[s];
    if (step?.type && step.type !== 'model_output') continue;
    const contents = step?.content ?? [];
    for (let c = contents.length - 1; c >= 0; c -= 1) {
      const item = contents[c];
      if (item?.type === 'audio' && item.data) {
        return { data: item.data, mimeType: item.mime_type };
      }
    }
  }

  return null;
}

function extractInteractionUsage(
  interaction: InteractionTtsResponseLike
): GeminiUsageSnapshot {
  const usage = interaction.usage;
  const inputTokens = usage?.total_input_tokens ?? 0;
  const outputTokens = usage?.total_output_tokens ?? 0;
  const thoughtTokens = usage?.total_thought_tokens ?? 0;
  const totalTokens =
    usage?.total_tokens ?? inputTokens + outputTokens + thoughtTokens;

  return {
    inputTokens,
    outputTokens,
    thoughtTokens,
    totalTokens,
  };
}

export class GeminiService {
  private readonly defaultModel: GeminiModelId;
  private readonly defaultTtsModel: GeminiTtsModelId;
  private readonly requestTimeoutMs: number;
  private readonly ttsTimeoutMs: number;
  private readonly free429CooldownMs: number;
  private readonly keyMode: ApiKeyMode;
  private readonly allowPaidTts: boolean;
  private readonly transientFallbackModel: GeminiModelId | null;
  private readonly db: SqlDatabase | null;
  private readonly keysProvider: () => GeminiKeyPair;
  private readonly clientFactory: GeminiClientFactory;

  constructor(options: GeminiServiceOptions = {}) {
    this.defaultModel = options.defaultModel ?? 'gemini-3.8-flash';
    this.defaultTtsModel = DEFAULT_GEMINI_TTS_MODEL;
    this.requestTimeoutMs =
      options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    this.ttsTimeoutMs = options.ttsTimeoutMs ?? DEFAULT_TTS_TIMEOUT_MS;
    this.free429CooldownMs =
      options.free429CooldownMs ?? DEFAULT_FREE_429_COOLDOWN_MS;
    this.keyMode = options.keyMode ?? 'free_first';
    this.allowPaidTts = options.allowPaidTts ?? true;
    this.transientFallbackModel =
      options.transientFallbackModel === undefined
        ? 'gemini-3.5-flash-lite'
        : options.transientFallbackModel;
    this.db = options.db ?? null;
    this.keysProvider = options.keysProvider ?? getGeminiKeys;
    this.clientFactory = options.clientFactory ?? defaultClientFactory;
  }

  private async invokeWithKeyFallback<TResponse>(
    keys: GeminiKeyPair,
    invoker: (client: GeminiClientLike, signal: AbortSignal) => Promise<TResponse>,
    callOpts?: { timeoutMs?: number; allowPaid?: boolean; keyMode?: ApiKeyMode }
  ): Promise<{ rawResponse: TResponse; keyTier: ApiKeyTier }> {
    const timeoutMs = callOpts?.timeoutMs ?? this.requestTimeoutMs;
    const allowPaid = callOpts?.allowPaid ?? true;
    const effectiveMode = callOpts?.keyMode ?? this.keyMode;

    const invokeWithKey = async (apiKey: string) => {
      const timeout = createTimeoutController(timeoutMs);
      try {
        const client = this.clientFactory(apiKey);
        return await invoker(client, timeout.signal);
      } catch (err) {
        if (timeout.signal.aborted) {
          throw normalizeTransientErrorMessage(err, true, timeoutMs);
        }
        throw err;
      } finally {
        timeout.cleanup();
      }
    };

    const callPaidOrThrow = async (): Promise<{
      rawResponse: TResponse;
      keyTier: ApiKeyTier;
    }> => {
      if (!keys.paidKey) {
        throw new Error(
          'No hay GEMINI_API_KEY_PAID configurada en Ajustes → Claves API.'
        );
      }
      if (!allowPaid) {
        throw new GeminiRateLimitError(
          'El uso de clave Paid para Voz IA está desactivado en Ajustes. Usando voz local gratuita.',
          false
        );
      }
      try {
        const rawResponse = await invokeWithKey(keys.paidKey);
        return { rawResponse, keyTier: 'paid' };
      } catch (paidError) {
        if (isResourceExhausted429(paidError)) {
          throw new GeminiRateLimitError(
            'GEMINI_API_KEY_PAID devolvió HTTP 429 (RESOURCE_EXHAUSTED).',
            true
          );
        }
        throw paidError;
      }
    };

    if (effectiveMode === 'free_only') {
      if (!keys.freeKey) {
        throw new Error(
          'Modo "Solo Free" activo pero no hay GEMINI_API_KEY_FREE configurada.'
        );
      }
      const rawResponse = await invokeWithKey(keys.freeKey);
      return { rawResponse, keyTier: 'free' };
    }

    if (effectiveMode === 'paid_only' || (!keys.freeKey && keys.paidKey)) {
      return callPaidOrThrow();
    }

    if (!keys.freeKey) {
      throw new Error(
        'No hay ninguna clave API de Gemini configurada en Ajustes → Claves API.'
      );
    }

    const freeKey = keys.freeKey;
    const now = Date.now();
    const cooldownUntil = freeKeyCooldownUntil.get(freeKey) ?? 0;

    if (cooldownUntil > now) {
      if (keys.paidKey) {
        if (!allowPaid) {
          throw new GeminiRateLimitError(
            'Cuota gratuita en enfriamiento (429) y Voz IA de pago desactivada en Ajustes. Usando voz local gratuita.',
            false
          );
        }
        return callPaidOrThrow();
      }
      freeKeyCooldownUntil.delete(freeKey);
    }

    try {
      const rawResponse = await invokeWithKey(freeKey);
      freeKeyCooldownUntil.delete(freeKey);
      return { rawResponse, keyTier: 'free' };
    } catch (freeError) {
      if (!isResourceExhausted429(freeError)) {
        throw freeError;
      }

      if (this.free429CooldownMs > 0) {
        freeKeyCooldownUntil.set(freeKey, Date.now() + this.free429CooldownMs);
      }

      if (!keys.paidKey) {
        throw new GeminiRateLimitError(
          'Se agotó la cuota gratuita (HTTP 429 RESOURCE_EXHAUSTED) y no hay GEMINI_API_KEY_PAID configurada.',
          false
        );
      }

      if (!allowPaid) {
        throw new GeminiRateLimitError(
          'Cuota gratuita agotada (HTTP 429) y Voz IA de pago desactivada en Ajustes. Usando voz local gratuita.',
          false
        );
      }

      try {
        const rawResponse = await invokeWithKey(keys.paidKey);
        return { rawResponse, keyTier: 'paid' };
      } catch (paidError) {
        if (isResourceExhausted429(paidError)) {
          throw new GeminiRateLimitError(
            'Tanto GEMINI_API_KEY_FREE como GEMINI_API_KEY_PAID devolvieron HTTP 429 (RESOURCE_EXHAUSTED).',
            true
          );
        }
        throw paidError;
      }
    }
  }

  private async callModelWithKeyFallback(params: {
    model: GeminiModelId;
    contents: Content[] | string;
    systemInstruction?: string;
    responseSchema: Schema;
    maxOutputTokens: number;
    keys: GeminiKeyPair;
  }): Promise<{
    rawResponse: Pick<GenerateContentResponse, 'text' | 'usageMetadata'>;
    keyTier: ApiKeyTier;
  }> {
    return this.invokeWithKeyFallback(params.keys, async (client, signal) => {
      const config: GenerateContentConfig = {
        abortSignal: signal,
        responseMimeType: 'application/json',
        responseSchema: params.responseSchema,
        maxOutputTokens: params.maxOutputTokens,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
        ...(params.systemInstruction
          ? { systemInstruction: params.systemInstruction }
          : {}),
      };

      return await client.models.generateContent({
        model: params.model,
        contents: params.contents,
        config,
      });
    });
  }

  private async executeWithFallback<T>(params: {
    callType: ApiCallType;
    model?: GeminiModelId;
    contents: Content[] | string;
    systemInstruction?: string;
    responseSchema: Schema;
    zodSchema: z.ZodType<T>;
    maxOutputTokens?: number;
    audioDurationMs?: number;
  }): Promise<GeminiCallResult<T>> {
    const requestedModel = params.model ?? this.defaultModel;
    const keys = this.keysProvider();
    const maxOutputTokens = params.maxOutputTokens ?? 1450;

    let servedModel: GeminiModelId = requestedModel;
    let outcome: {
      rawResponse: Pick<GenerateContentResponse, 'text' | 'usageMetadata'>;
      keyTier: ApiKeyTier;
    };

    try {
      outcome = await this.callModelWithKeyFallback({
        model: requestedModel,
        contents: params.contents,
        systemInstruction: params.systemInstruction,
        responseSchema: params.responseSchema,
        maxOutputTokens,
        keys,
      });
    } catch (err) {
      if (isTransientUnavailableError(err)) {
        const fallbackModel =
          requestedModel === 'gemini-3.8-flash' &&
          this.transientFallbackModel &&
          this.transientFallbackModel !== requestedModel
            ? this.transientFallbackModel
            : requestedModel;
        servedModel = fallbackModel;
        try {
          outcome = await this.callModelWithKeyFallback({
            model: servedModel,
            contents: params.contents,
            systemInstruction: params.systemInstruction,
            responseSchema: params.responseSchema,
            maxOutputTokens,
            keys,
          });
        } catch (retryErr) {
          if (isTransientUnavailableError(retryErr)) {
            throw normalizeTransientErrorMessage(
              retryErr,
              retryErr instanceof Error && retryErr.name === 'TimeoutError',
              this.requestTimeoutMs
            );
          }
          throw retryErr;
        }
      } else {
        throw err;
      }
    }

    const rawText = outcome.rawResponse.text;
    if (!rawText || !rawText.trim()) {
      throw new Error(
        `Gemini devolvió una respuesta vacía para callType=${params.callType}.`
      );
    }

    const parsedJson: unknown = JSON.parse(stripJsonFences(rawText));
    const data = params.zodSchema.parse(parsedJson);
    const usage = extractUsage(outcome.rawResponse);

    if (this.db) {
      await logApiUsage(this.db, {
        callType: params.callType,
        model: servedModel,
        keyTier: outcome.keyTier,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        thoughtTokens: usage.thoughtTokens,
        audioDurationMs: params.audioDurationMs ?? 0,
      });
    }

    return {
      data,
      keyTier: outcome.keyTier,
      model: servedModel,
      usage,
    };
  }

  async checkConnection(
    modelOverride?: GeminiModelId
  ): Promise<GeminiCallResult<HealthCheckResponse>> {
    return this.executeWithFallback({
      callType: 'health_check',
      model: modelOverride,
      contents:
        'Confirm API connectivity by returning ok=true and a brief 3-word English confirmation.',
      responseSchema: HEALTH_CHECK_RESPONSE_SCHEMA,
      zodSchema: HealthCheckResponseZodSchema,
      maxOutputTokens: 160,
    });
  }

  async generateGreeting(
    packet: TutorContextPacket,
    modelOverride?: GeminiModelId
  ): Promise<GeminiCallResult<TutorTurnResponse>> {
    const systemInstruction = buildTutorSystemInstruction(packet);
    const isChallenge = packet.unidad_en_curso.challenge_mode;
    const isReview = packet.modo_practica === 'unit_review';
    const tutorName = packet.preferencias_tutor.tutor_name;
    const otherNames = getOtherAvatarNames(packet.preferencias_tutor.avatar_style);
    const prompt = [
      'Start the voice session automatically now.',
      `STRICT IDENTITY: You are "${tutorName}" (matching your visible profile avatar). NEVER introduce yourself as ${otherNames.join(' or ')} or any other name, even in CHALLENGE MODE roleplay.`,
      `Greet the student naturally in English as ${tutorName} according to nivel_actual and base_accent.`,
      'Propose 3 authentic multi-word native conversational chunks/collocations in "session_chunks" (never isolated words) suited to unidad_en_curso and nivel_actual.',
      isReview
        ? `GUIDED REVIEW MODE (${packet.unidad_en_curso.id}, level ${packet.nivel_actual}): Start Turn 1 of a ${packet.review_state?.min_turns ?? 5}-${packet.review_state?.max_turns ?? 6} turn review session strictly calibrated to level ${packet.nivel_actual} (NOT a single-question recap). Briefly welcome the student back to "${packet.unidad_en_curso.title}" and ask Question 1 covering its core grammar/vocabulary.`
        : isChallenge
          ? `CHALLENGE MODE ACTIVE: Adopt your everyday TBLT Roleplay character immediately as ${tutorName} (never use ${otherNames.join(' or ')}) in tutor_reply_en, fill "roleplay_mission" (tutor_persona, user_mission_es, success_criteria_es), and present Turn 1 of the 6-8 turn mission.`
          : 'Briefly reference resumen_ultima_sesion or steer naturally toward one hidden target in errores_objetivo_silenciosos_mistake_bank WITHOUT announcing it explicitly, and ask an inviting opening question centered on unidad_en_curso.',
      'Choose a warm "tutor_emotion" (usually "happy", "encouraging", or "playful").',
      'For this greeting turn: set transcription_user="", audio_unintelligible=false, has_errors=false, corrected_full_sentence_en=null, corrections=[], pronunciation_feedback="", pronunciation_tip=null, uk_difference=null, turn_8_mini_summary=null, chunks_used_correctly=[], drill_turn_passed=null, unit_progress_delta=0, unit_mastered=false, mini_challenge_score=0, resolved_mistake_ids=[].',
    ].join(' ');

    const res = await this.executeWithFallback({
      callType: 'tutor_greeting',
      model: modelOverride,
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      responseSchema: TUTOR_TURN_RESPONSE_SCHEMA,
      zodSchema: TutorTurnResponseZodSchema,
      maxOutputTokens: 1200,
    });

    const sanitizedData: TutorTurnResponse = {
      ...res.data,
      tutor_reply_en: enforceSpeakerIdentity(
        res.data.tutor_reply_en,
        tutorName,
        otherNames
      ),
      tutor_reply_es_hint: enforceSpeakerIdentity(
        res.data.tutor_reply_es_hint,
        tutorName,
        otherNames
      ),
      roleplay_mission: res.data.roleplay_mission
        ? {
            ...res.data.roleplay_mission,
            tutor_persona: sanitizeRoleplayMissionPersona(
              res.data.roleplay_mission.tutor_persona,
              tutorName,
              otherNames
            ),
          }
        : res.data.roleplay_mission,
    };

    return { ...res, data: sanitizedData };
  }

  async startMistakeDrill(
    packet: TutorContextPacket,
    modelOverride?: GeminiModelId
  ): Promise<GeminiCallResult<TutorTurnResponse>> {
    const drillPacket: TutorContextPacket = {
      ...packet,
      modo_practica: 'mistake_drill',
      drill_state: packet.drill_state ?? {
        current_turn: 1,
        min_turns: 3,
        max_turns: 5,
        hide_target_before_attempt: true,
      },
    };
    const systemInstruction = buildTutorSystemInstruction(drillPacket);
    const focus = drillPacket.focus_mistake;
    const tutorName = drillPacket.preferencias_tutor.tutor_name;
    const otherNames = getOtherAvatarNames(
      drillPacket.preferencias_tutor.avatar_style
    );
    const prompt = [
      `Start Turn 1 of a Pimsleur-style Active Oral Recall drill (3 to 5 brisk spoken turns total) as ${tutorName} (never call yourself ${otherNames.join(' or ')}).`,
      focus
        ? `Target mistake #${focus.id} (${focus.category}): learner previously said "${focus.user_said}" instead of "${focus.corrected}".`
        : 'Guide the learner to produce the target grammar/pronunciation structure aloud from memory.',
      'Present a fast realistic everyday scenario/question that obliges the student to produce the corrected structure aloud FROM MEMORY.',
      'STRICT ANTI-SPOILER RULE: NEVER write or reveal focus_mistake.corrected or focus_mistake.natural_native_version inside tutor_reply_en or tutor_reply_es_hint.',
      'Set "tutor_emotion" to "encouraging" or "playful" to keep energy high.',
      'For Turn 1: set transcription_user="", audio_unintelligible=false, has_errors=false, corrected_full_sentence_en=null, corrections=[], pronunciation_feedback="", drill_turn_passed=null, unit_progress_delta=0, unit_mastered=false, mini_challenge_score=0, resolved_mistake_ids=[].',
    ].join(' ');

    const res = await this.executeWithFallback({
      callType: 'mistake_drill',
      model: modelOverride,
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      responseSchema: TUTOR_TURN_RESPONSE_SCHEMA,
      zodSchema: TutorTurnResponseZodSchema,
      maxOutputTokens: 1100,
    });

    const sanitizedData: TutorTurnResponse = {
      ...res.data,
      tutor_reply_en: enforceSpeakerIdentity(
        res.data.tutor_reply_en,
        tutorName,
        otherNames
      ),
      tutor_reply_es_hint: enforceSpeakerIdentity(
        res.data.tutor_reply_es_hint,
        tutorName,
        otherNames
      ),
    };
    return { ...res, data: sanitizedData };
  }

  async sendTutorTurn(params: {
    packet: TutorContextPacket;
    recentTurns: readonly ActiveSessionTurn[];
    text?: string;
    audio?: {
      base64: string;
      mimeType: SupportedAudioMimeType;
      durationMs?: number;
    };
    turnNumberInSession?: number;
    callType?: 'tutor_turn' | 'mistake_drill';
    modelOverride?: GeminiModelId;
  }): Promise<GeminiCallResult<TutorTurnResponse>> {
    const turnInWindow = Math.max(
      1,
      Math.min(
        MAX_HISTORY_TURNS,
        params.turnNumberInSession ??
          Math.min(MAX_HISTORY_TURNS, params.recentTurns.length + 1)
      )
    );

    const enrichedPacket: TutorContextPacket = {
      ...params.packet,
      turno_actual_en_ventana: turnInWindow,
      is_turn_8_wrapup: turnInWindow >= MAX_HISTORY_TURNS,
    };

    const systemInstruction = buildTutorSystemInstruction(enrichedPacket);
    const tutorName = enrichedPacket.preferencias_tutor.tutor_name;
    const otherNames = getOtherAvatarNames(
      enrichedPacket.preferencias_tutor.avatar_style
    );
    const cues: string[] = [
      `[IDENTIDAD OBLIGATORIA: Eres "${tutorName}"; NUNCA te llames ${otherNames.join(' ni ')} ni otro nombre, incluso en misión roleplay.]`,
    ];
    if (params.audio) {
      cues.push(
        '[AUDIO ESTUDIANTE ADJUNTO — REGLA ANTI-ALUCINACIÓN: Transcribe LITERALMENTE solo voz humana audible en transcription_user. Si está vacío, en silencio o ininteligible, devuelve audio_unintelligible=true, transcription_user="", unit_progress_delta=0, drill_turn_passed=false, resolved_mistake_ids=[]. Si SÍ hay habla y NO es 100% correcta/natural, rellena SIEMPRE corrected_full_sentence_en con la frase completa correcta para practicarla al instante.]'
      );
    }
    if (
      enrichedPacket.active_session_chunks &&
      enrichedPacket.active_session_chunks.length > 0
    ) {
      cues.push(
        `[CHUNKING ACTIVO — Detecta si el alumno usó bien alguno de estos chunks en este turno y devuélvelos exactos en "chunks_used_correctly"]: ${enrichedPacket.active_session_chunks.join(' | ')}`
      );
    }
    if (enrichedPacket.modo_practica === 'mistake_drill') {
      const dTurn = enrichedPacket.drill_state?.current_turn ?? turnInWindow;
      const dMax = enrichedPacket.drill_state?.max_turns ?? 5;
      cues.push(
        `[PIMSLEUR ACTIVE ORAL RECALL · Turno ${dTurn}/${dMax}]: Evalúa si el alumno produjo la estructura corregida de memoria ("drill_turn_passed": true/false y añade focus_mistake.id en "resolved_mistake_ids" si acertó). Si el turno < ${dMax}, plantea de inmediato una nueva situación rápida cotidiana sin revelar previamente la respuesta escrita.`
      );
    } else if (enrichedPacket.modo_practica === 'unit_review') {
      const rTurn = enrichedPacket.review_state?.current_turn ?? turnInWindow;
      const rMin = enrichedPacket.review_state?.min_turns ?? 5;
      const rMax = enrichedPacket.review_state?.max_turns ?? 6;
      if (rTurn < rMax) {
        cues.push(
          `[REPASO GUIADO · Unidad ${enrichedPacket.unidad_en_curso.id} · Nivel ${enrichedPacket.nivel_actual} · Turno ${rTurn}/${rMax}]: NO cierres aún el repaso. Ajusta el vocabulario estrictamente a ${enrichedPacket.nivel_actual} y plantea otra pregunta práctica distinta sobre "${enrichedPacket.unidad_en_curso.grammar_focus}" / vocabulario "${enrichedPacket.unidad_en_curso.vocabulary_target.slice(0, 4).join(', ')}" / escenario "${enrichedPacket.unidad_en_curso.speaking_scenario}" (quedan al menos ${Math.max(1, rMin - rTurn)} preguntas antes de cerrar). Pon unit_progress_delta=0.`
        );
      } else {
        cues.push(
          `[REPASO GUIADO · Unidad ${enrichedPacket.unidad_en_curso.id} · Nivel ${enrichedPacket.nivel_actual} · Turno final ${rTurn}/${rMax}]: Evalúa esta respuesta, incluye un breve balance en "turn_8_mini_summary" y pregunta al alumno si desea practicar otra ronda o volver a su unidad actual. Pon unit_progress_delta=0.`
        );
      }
    } else if (enrichedPacket.unidad_en_curso.challenge_mode) {
      const rpTurn = enrichedPacket.roleplay_state?.current_turn ?? turnInWindow;
      const rpMax = enrichedPacket.roleplay_state?.max_turns ?? 8;
      cues.push(
        `[TBLT ROLEPLAY MINI-RETO · Turno ${rpTurn}/${rpMax}]: Mantén tu personaje cotidiano en "tutor_reply_en", rellena/conserva "roleplay_mission", evalúa mini_challenge_score 0..100 y marca unit_mastered=true SOLO al cumplir la misión (idealmente turnos 6–8) con >= 80: ${enrichedPacket.unidad_en_curso.mini_challenge_prompt}`
      );
    }
    if (enrichedPacket.is_turn_8_wrapup) {
      cues.push(
        '[CIERRE TURNO 8: Incluye también un mini resumen compacto en "turn_8_mini_summary" de lo practicado en esta ronda.]'
      );
    }

    const contents = buildSlidingWindowContents(params.recentTurns, {
      text: params.text,
      audio: params.audio,
      contextCue: cues.length > 0 ? cues.join('\n') : undefined,
    });

    const callType: ApiCallType =
      params.callType ??
      (enrichedPacket.modo_practica === 'mistake_drill'
        ? 'mistake_drill'
        : 'tutor_turn');

    const res = await this.executeWithFallback({
      callType,
      model: params.modelOverride,
      systemInstruction,
      contents,
      responseSchema: TUTOR_TURN_RESPONSE_SCHEMA,
      zodSchema: TutorTurnResponseZodSchema,
      maxOutputTokens: 1450,
      audioDurationMs: params.audio?.durationMs ?? 0,
    });

    const isUnintelligible = isUnintelligibleAudioResponse({
      sentAudio: Boolean(params.audio),
      audioUnintelligible: res.data.audio_unintelligible,
      transcriptionUser: res.data.transcription_user,
    });

    const sanitized: TutorTurnResponse = {
      ...res.data,
      tutor_reply_en: enforceSpeakerIdentity(
        res.data.tutor_reply_en,
        tutorName,
        otherNames
      ),
      tutor_reply_es_hint: enforceSpeakerIdentity(
        res.data.tutor_reply_es_hint,
        tutorName,
        otherNames
      ),
      roleplay_mission: res.data.roleplay_mission
        ? {
            ...res.data.roleplay_mission,
            tutor_persona: sanitizeRoleplayMissionPersona(
              res.data.roleplay_mission.tutor_persona,
              tutorName,
              otherNames
            ),
          }
        : res.data.roleplay_mission,
      ...(isUnintelligible
        ? {
            transcription_user: '',
            audio_unintelligible: true,
            has_errors: false,
            corrected_full_sentence_en: null,
            corrections: [],
            word_corrections: [],
            drill_turn_passed:
              enrichedPacket.modo_practica === 'mistake_drill' ? false : null,
            unit_progress_delta: 0,
            unit_mastered: false,
            mini_challenge_score: 0,
            resolved_mistake_ids: [],
            chunks_used_correctly: [],
          }
        : {}),
    };

    return { ...res, data: sanitized };
  }

  async generateShadowingPhrase(
    packet: TutorContextPacket,
    modelOverride?: GeminiModelId
  ): Promise<GeminiCallResult<ShadowingPhraseResponse>> {
    const shadowingPacket: TutorContextPacket = {
      ...packet,
      modo_practica: 'shadowing',
    };
    const systemInstruction = buildTutorSystemInstruction(shadowingPacket);

    const prompt = [
      `Generate ONE natural spoken sentence in ${packet.preferencias_tutor.base_accent} aligned with unit ${packet.unidad_en_curso.id} (${packet.unidad_en_curso.title}) and CEFR level ${packet.nivel_actual}.`,
      'Make it rich for Shadowing practice (clear rhythm, intonation, and natural linking).',
    ].join(' ');

    return this.executeWithFallback({
      callType: 'tutor_turn',
      model: modelOverride,
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      responseSchema: SHADOWING_PHRASE_RESPONSE_SCHEMA,
      zodSchema: ShadowingPhraseZodSchema,
      maxOutputTokens: 450,
    });
  }

  async evaluateShadowingAttempt(params: {
    packet: TutorContextPacket;
    targetPhrase: string;
    patternFocusEs?: string;
    text?: string;
    audio?: {
      base64: string;
      mimeType: SupportedAudioMimeType;
      durationMs?: number;
    };
    modelOverride?: GeminiModelId;
  }): Promise<GeminiCallResult<ShadowingEvalResponse>> {
    const shadowingPacket: TutorContextPacket = {
      ...params.packet,
      modo_practica: 'shadowing',
    };
    const systemInstruction = buildTutorSystemInstruction(shadowingPacket);

    const parts: Part[] = [
      {
        text: [
          `SHADOWING & PRONUNCIATION VERDICT MODE. Target phrase: "${params.targetPhrase}".`,
          params.patternFocusEs
            ? `Target phonetic focus to check strictly: "${params.patternFocusEs}".`
            : '',
          params.text
            ? `Student attempt text: "${params.text}"`
            : 'Listen closely to the student audio. Transcribe LITERALLY ONLY the words actually spoken (NEVER copy targetPhrase if silent or unintelligible; instead set audio_unintelligible=true, transcription_user="", overall_score=0, passed=false and ask gently to retry).',
          'DECIDE STRICTLY whether pronunciation is good enough to pass (`passed=true`) or must be repeated (`passed=false`):',
          '- Set `passed=true` ONLY if the learner spoke all key words clearly AND produced the target sound pattern well without obvious Spanish-interference mistakes (such as epenthetic "e-stop"/"e-school", dropped final consonants, flat vowel length, or mispronounced target words).',
          '- If `passed=true`: explain clearly IN SPANISH inside `what_sounded_great` WHY their pronunciation worked (specific sounds, rhythm, stress, or linking that sounded right), and leave `retry_focus_es` empty or a tiny optional tip.',
          '- If `passed=false`: explain clearly IN SPANISH inside `retry_focus_es` (and `pronunciation_tip` if helpful) WHICH exact word/sound failed and HOW to articulate it so they can repeat until it sounds right.',
          'ALL feedback fields (`what_sounded_great`, `retry_focus_es`, `pronunciation_tip`, `connected_speech_tip`) MUST BE IN SPANISH (never English).',
        ]
          .filter(Boolean)
          .join('\n'),
      },
    ];

    if (params.audio) {
      parts.push({
        inlineData: {
          mimeType: params.audio.mimeType,
          data: params.audio.base64,
        },
      });
    }

    const res = await this.executeWithFallback({
      callType: 'tutor_turn',
      model: params.modelOverride,
      systemInstruction,
      contents: [{ role: 'user', parts }],
      responseSchema: SHADOWING_EVAL_RESPONSE_SCHEMA,
      zodSchema: ShadowingEvalZodSchema,
      maxOutputTokens: 650,
      audioDurationMs: params.audio?.durationMs ?? 0,
    });

    if (
      params.audio &&
      isUnintelligibleAudioResponse({
        sentAudio: true,
        audioUnintelligible: res.data.audio_unintelligible,
        transcriptionUser: res.data.transcription_user,
      })
    ) {
      return {
        ...res,
        data: {
          ...res.data,
          transcription_user: '',
          audio_unintelligible: true,
          overall_score: 0,
          intonation_score: 0,
          rhythm_score: 0,
          passed: false,
          what_sounded_great: '',
          retry_focus_es:
            res.data.retry_focus_es ||
            'No se detectó voz en el audio. Graba de nuevo hablando cerca del micrófono.',
        },
      };
    }

    return res;
  }

  async rephraseSimpler(params: {
    packet: TutorContextPacket;
    lastTutorMessageEn: string;
    modelOverride?: GeminiModelId;
  }): Promise<GeminiCallResult<RephraseSimplerResponse>> {
    const systemInstruction = buildTutorSystemInstruction(params.packet);
    const prompt = [
      `Rephrase this tutor message into simpler, clearer English suited for CEFR ${params.packet.nivel_actual} WITHOUT switching to Spanish in "simpler_reply_en":`,
      `"${params.lastTutorMessageEn}"`,
    ].join('\n');

    return this.executeWithFallback({
      callType: 'tutor_turn',
      model: params.modelOverride,
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      responseSchema: REPHRASE_SIMPLER_RESPONSE_SCHEMA,
      zodSchema: RephraseSimplerZodSchema,
      maxOutputTokens: 400,
    });
  }

  async generateSpeakingHint(params: {
    packet: TutorContextPacket;
    lastTutorMessageEn: string;
    modelOverride?: GeminiModelId;
  }): Promise<GeminiCallResult<SpeakingHintResponse>> {
    const systemInstruction = buildTutorSystemInstruction(params.packet);
    const prompt = [
      `The student got stuck answering this tutor prompt: "${params.lastTutorMessageEn}".`,
      'Give 2 or 3 short English sentence starters or helpful words in "starters" and a very brief cue in Spanish in "tip_es".',
    ].join('\n');

    return this.executeWithFallback({
      callType: 'tutor_turn',
      model: params.modelOverride,
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      responseSchema: SPEAKING_HINT_RESPONSE_SCHEMA,
      zodSchema: SpeakingHintZodSchema,
      maxOutputTokens: 350,
    });
  }

  async evaluatePlacementSpeaking(params: {
    provisionalLevel: CEFRLevel;
    promptsAndAnswers: Array<{
      prompt: string;
      textAnswer?: string;
      audio?: {
        base64: string;
        mimeType: SupportedAudioMimeType;
        durationMs?: number;
      };
    }>;
    modelOverride?: GeminiModelId;
  }): Promise<GeminiCallResult<PlacementSpeakingEvalResponse>> {
    const parts: Part[] = [
      {
        text: [
          `Evaluate these 3 placement speaking responses for a Spanish-speaking English learner whose written adaptive score landed provisionally at CEFR ${params.provisionalLevel}.`,
          'Determine the true CEFR level (A0..C2) and score pronunciation, fluency, and grammar (0..100). Explain briefly in Spanish in rationale_es.',
          ...params.promptsAndAnswers.map(
            (item, idx) =>
              `Task ${idx + 1} Prompt: ${item.prompt}\nAnswer text: ${item.textAnswer ?? '(see attached audio)'}`
          ),
        ].join('\n\n'),
      },
    ];

    let totalAudioMs = 0;
    for (const item of params.promptsAndAnswers) {
      if (item.audio) {
        totalAudioMs += item.audio.durationMs ?? 0;
        parts.push({
          inlineData: {
            mimeType: item.audio.mimeType,
            data: item.audio.base64,
          },
        });
      }
    }

    return this.executeWithFallback({
      callType: 'placement',
      model: params.modelOverride,
      contents: [{ role: 'user', parts }],
      responseSchema: PLACEMENT_SPEAKING_EVAL_RESPONSE_SCHEMA,
      zodSchema: PlacementSpeakingEvalZodSchema,
      maxOutputTokens: 500,
      audioDurationMs: totalAudioMs,
    });
  }

  async generateSessionSummary(params: {
    unit: CurriculumUnit | null;
    cefrLevel: CEFRLevel;
    learningGoal?: LearningGoal;
    turns: readonly ActiveSessionTurn[];
    durationSeconds: number;
    modelOverride?: GeminiModelId;
  }): Promise<GeminiCallResult<GeneratedSessionSummary>> {
    const facts = extractSessionFacts(params.turns, params.durationSeconds);
    const transcript = params.turns
      .slice(-16)
      .map((t) => `${t.role === 'user' ? 'Student' : 'Tutor'}: ${t.text_content}`)
      .join('\n');

    const correctionsText =
      facts.logged_review_items.length > 0
        ? facts.logged_review_items
            .map((r) => `- ${r.item} (${r.reason_es})`)
            .join('\n')
        : 'Ninguna corrección registrada en JSON.';

    const goalLabel = params.learningGoal
      ? getLearningGoalMeta(params.learningGoal).labelEs
      : 'Conversación cotidiana';

    const prompt = [
      `Nivel MCER: ${params.cefrLevel}. Objetivo del alumno: ${goalLabel}.`,
      `Unidad practicada: ${params.unit ? `${params.unit.id} ${params.unit.title}` : 'Práctica general'}.`,
      `Duración real: ${params.durationSeconds} segundos · Turnos alumno: ${facts.user_turns_count}.`,
      'Devuelve un resumen accionable en español basado SOLO en esta sesión (PROHIBIDO inventar notas o porcentajes numéricos):',
      '- summary_text: resumen breve (<= 90 palabras).',
      '- understood_well & strengths_es (1-3 logros concretos que hizo bien).',
      '- pending_topics & improvements_es (1-2 aspectos concretos a mejorar).',
      '- review_items (hasta 4 errores reales o expresiones clave que convenga repasar).',
      '- next_session_recommendation_es: 1 recomendación sencilla para la próxima sesión.',
      '',
      'Correcciones ya registradas:',
      correctionsText,
      '',
      'Transcripción:',
      transcript || '(Sesión sin turnos registrados)',
    ].join('\n');

    return this.executeWithFallback({
      callType: 'session_summary',
      model: params.modelOverride,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      responseSchema: SESSION_SUMMARY_RESPONSE_SCHEMA,
      zodSchema: SessionSummaryResponseZodSchema,
      maxOutputTokens: 750,
    });
  }

  async generateCustomRoleplay(params: {
    draft: CustomRoleplayDraftInput;
    cefrLevel: CEFRLevel;
    baseAccent: BaseAccent;
    learningGoal?: LearningGoal;
    modelOverride?: GeminiModelId;
  }): Promise<GeminiCallResult<RoleplayScenario>> {
    const validation = validateCustomRoleplayDraft(
      params.draft,
      params.cefrLevel,
      params.baseAccent
    );
    if (!validation.valid) {
      throw new Error(validation.errorEs ?? 'Datos del roleplay incompletos.');
    }
    const normalized = validation.normalized;
    const goalMeta = getLearningGoalMeta(params.learningGoal);

    const prompt = [
      'Design a complete, practical, natural spoken English roleplay scenario in JSON for a Spanish-speaking learner.',
      `Student CEFR level: ${normalized.cefrHint}. Accent: ${normalized.accent}. Tone: ${normalized.tone}. Category: ${normalized.category}.`,
      `Student long-term learning goal: ${goalMeta.labelEs}.`,
      `Context requested by user (ES): ${normalized.contextEs}`,
      `Learner goal in scene (ES): ${normalized.userGoalEs}`,
      `Interlocutor requested by user (ES): ${normalized.interlocutorEs}`,
      'Requirements:',
      '- Give the character a realistic English first name matching the requested interlocutor & accent (e.g. Hannah, Oliver, Rachel, David) and put "You are <name>, ..." in personality_prompt_en.',
      '- Make key_vocab 4 to 6 high-value English words or multi-word phrases likely to arise naturally in this exact scene, each with accurate Spanish translation_es.',
      '- Keep all Spanish user-facing fields (title_es, subtitle_es, user_goal_es, role_title_es, tagline_es, humor_style_es) clear and natural.',
    ].join('\n');

    const res = await this.executeWithFallback({
      callType: 'tutor_turn',
      model: params.modelOverride,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      responseSchema: CUSTOM_ROLEPLAY_GEN_RESPONSE_SCHEMA,
      zodSchema: CustomRoleplayGenZodSchema,
      maxOutputTokens: 950,
    });

    const id = `custom_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 6)}`;

    const scenario = buildCustomRoleplayScenarioFromGenerated({
      id,
      draft: normalized,
      generated: res.data,
    });

    return {
      data: scenario,
      keyTier: res.keyTier,
      model: res.model,
      usage: res.usage,
    };
  }

  private buildScenarioRoleplaySystemInstruction(params: {
    scenario: RoleplayScenario;
    cefrLevel: CEFRLevel;
    extraInstructions?: string;
    tutorAvatarStyle?: AvatarStyle;
  }): string {
    const { scenario, cefrLevel } = params;
    const tutorMeta = getAvatarStyleMeta(params.tutorAvatarStyle ?? 'alex');
    const vocabList = scenario.keyVocab
      .map((v) => `${v.word} (${v.translationEs})`)
      .join(', ');

    return [
      scenario.character.personalityPromptEn,
      `VISIBLE PROFILE AVATAR IN THIS CHAT: The learner sees your miniature/profile picture as "${scenario.character.name}" (${scenario.character.roleTitleEs}, gender: ${scenario.character.gender === 'F' ? 'female' : 'male'}).`,
      `STRICT AVATAR IDENTITY RULE: In every in-character turn ("is_coaching_pause"=false), ALWAYS stay 100% consistent with your visible profile name "${scenario.character.name}" when greeting, introducing yourself, or answering "what's your name?" — NEVER use another character's name or switch names. If you briefly pause the role ("is_coaching_pause"=true), stay transparent as ${scenario.character.name} stepping out of character to coach (and if asked about the app's main tutor, their name is ${tutorMeta.name}).`,
      `SCENARIO SETTING: ${scenario.openingContextEn}`,
      `LEARNER MISSION (ES): ${scenario.userGoalEs}`,
      `CHARACTER ACCENT: ${scenario.character.accent} · HUMOR STYLE: ${scenario.character.humorStyleEs}`,
      `LEARNER CEFR LEVEL: ${cefrLevel}. Match clarity and idioms naturally to ${cefrLevel} while sounding casual, relaxed, witty, and genuinely human (never robotic or textbook-stiff).`,
      `SCENARIO VOCABULARY TARGET: ${vocabList}`,
      '',
      'STRICT RULES:',
      '1. NORMAL FLOW vs FLEXIBLE COACHING PAUSE (CRITICAL): By default, stay smoothly in character inside "bot_reply_en" (2-4 relaxed spoken sentences with gentle humor when natural) and set "is_coaching_pause"=false. HOWEVER, if the learner steps out of the scene (in Spanish or English) to ask how to pronounce or intonate something, how to say something naturally, why a phrase works a certain way, OR explicitly asks you to evaluate their pronunciation/audio/phrase: IMMEDIATELY PAUSE the character and answer directly as a warm bilingual coach! Set "is_coaching_pause"=true, give clear English example sentences in "bot_reply_en" (and invite them to retry or resume the scene), write the FULL clear Spanish explanation with syllable stress/phonetic tips in "bot_reply_es_hint", and fill "pronunciation_tip" with concrete phonetic/intonation advice.',
      '2. In "bot_reply_es_hint", write the complete faithful Spanish translation of EVERY sentence in "bot_reply_en" (or the full Spanish coaching explanation + translation when "is_coaching_pause"=true).',
      '3. In "vocab_highlights", return up to 6 key English words or expressions from SCENARIO VOCABULARY TARGET (or super useful conversational idioms) that appear VERBATIM inside your "bot_reply_en", with natural Spanish translation.',
      '4. STRICT AUDIO ANTI-HALLUCINATION: If the learner sent audio, transcribe LITERALLY ONLY actually audible human speech in "transcription_user". NEVER guess or copy from previous turns when the audio is silent, empty, noise-only, or unintelligible; instead set "transcription_user"="", "audio_unintelligible"=true, "has_errors"=false, "word_corrections"=[], "corrections"=[], "corrected_full_sentence_en"=null, "mission_completed"=false and hold "mission_progress" steady while politely asking them to repeat. When speech IS audible, summarize practical pronunciation guidance in "pronunciation_tip" if needed.',
      '5. CORRECTIONS & COMPLETE SENTENCE PRACTICE: Whenever "transcription_user" is NOT 100% correct or natural (grammar, vocabulary, phrasing, OR pronunciation issue), set "corrected_full_sentence_en" to the COMPLETE natural corrected English sentence so the learner can listen and practice it right away (return null ONLY when completely correct or "audio_unintelligible"=true). Also set "has_errors"=true and fill "word_corrections" with the EXACT wrong word(s)/substring inside "transcription_user" ("wrong"), how it should be said naturally ("right"), and a concise Spanish "explanation_es".',
      '6. Advance "mission_progress" realistically from 0 to 100 across up to 6 turns (HOLD "mission_progress" steady and keep "mission_completed"=false while "is_coaching_pause"=true so coaching pauses never waste the scene). Set "mission_completed"=true when the learner solves the mission naturally or reaches the final normal turn, and fill "completion_feedback_es" in Spanish.',
      params.extraInstructions?.trim()
        ? `EXTRA USER PREFERENCES: ${params.extraInstructions.trim()}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  async startScenarioRoleplay(params: {
    scenario: RoleplayScenario;
    cefrLevel: CEFRLevel;
    extraInstructions?: string;
    tutorAvatarStyle?: AvatarStyle;
    modelOverride?: GeminiModelId;
  }): Promise<GeminiCallResult<RoleplayTurnResponse>> {
    const systemInstruction = this.buildScenarioRoleplaySystemInstruction({
      scenario: params.scenario,
      cefrLevel: params.cefrLevel,
      extraInstructions: params.extraInstructions,
      tutorAvatarStyle: params.tutorAvatarStyle,
    });
    const prompt = [
      `Start Turn 1/${params.scenario.maxTurns} of the interactive roleplay as ${params.scenario.character.name}.`,
      'Greet the learner in character with relaxed humor, set the scene, include 2-3 words from SCENARIO VOCABULARY TARGET naturally in "bot_reply_en" (and list them in "vocab_highlights"), and end with an engaging opening line.',
      'Set transcription_user="", has_errors=false, word_corrections=[], corrections=[], pronunciation_tip=null, is_coaching_pause=false, mission_progress=10, mission_completed=false, completion_feedback_es=null.',
    ].join(' ');

    const res = await this.executeWithFallback({
      callType: 'tutor_greeting',
      model: params.modelOverride,
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      responseSchema: ROLEPLAY_TURN_RESPONSE_SCHEMA,
      zodSchema: RoleplayTurnResponseZodSchema,
      maxOutputTokens: 1200,
    });

    const otherAvatarNames = AVATAR_STYLE_OPTIONS.map((a) => a.name).filter(
      (n) => n.toLowerCase() !== params.scenario.character.name.trim().toLowerCase()
    );
    return {
      ...res,
      data: {
        ...res.data,
        bot_reply_en: enforceSpeakerIdentity(
          res.data.bot_reply_en,
          params.scenario.character.name,
          otherAvatarNames
        ),
        bot_reply_es_hint: enforceSpeakerIdentity(
          res.data.bot_reply_es_hint,
          params.scenario.character.name,
          otherAvatarNames
        ),
      },
    };
  }

  async sendScenarioRoleplayTurn(params: {
    scenario: RoleplayScenario;
    cefrLevel: CEFRLevel;
    history: ReadonlyArray<{ role: 'user' | 'bot'; text: string }>;
    turnNumber: number;
    text?: string;
    audio?: {
      base64: string;
      mimeType: SupportedAudioMimeType;
      durationMs?: number;
    };
    extraInstructions?: string;
    tutorAvatarStyle?: AvatarStyle;
    modelOverride?: GeminiModelId;
  }): Promise<GeminiCallResult<RoleplayTurnResponse>> {
    const systemInstruction = this.buildScenarioRoleplaySystemInstruction({
      scenario: params.scenario,
      cefrLevel: params.cefrLevel,
      extraInstructions: params.extraInstructions,
      tutorAvatarStyle: params.tutorAvatarStyle,
    });

    const mappedHistory: ActiveSessionTurn[] = params.history
      .slice(-10)
      .map((item, idx) => ({
        id: idx + 1,
        session_uid: `rp_${params.scenario.id}`,
        turn_index: idx + 1,
        role: item.role === 'user' ? 'user' : 'tutor',
        text_content: item.text,
        tutor_es_hint: null,
        pronunciation_feedback: null,
        corrections_json: null,
        created_at: '',
      }));

    const otherAvatarNames = AVATAR_STYLE_OPTIONS.map((a) => a.name).filter(
      (n) => n.toLowerCase() !== params.scenario.character.name.trim().toLowerCase()
    );
    const identityCue = `[IDENTIDAD DE ROL: Eres "${params.scenario.character.name}". NUNCA uses ${otherAvatarNames.join(' ni ')} ni otro nombre distinto.]`;
    const isFinalTurn = params.turnNumber >= params.scenario.maxTurns;
    const contextCue = (
      isFinalTurn
        ? `[ROLEPLAY TURN ${params.turnNumber}/${params.scenario.maxTurns} — FINAL TURN]: ${identityCue} React in character, wrap up the scene smoothly with humor, set mission_progress=100, mission_completed=true, and write a warm personalized summary in completion_feedback_es — UNLESS audio_unintelligible=true OR the learner is asking a coaching/pronunciation/usage/evaluation question (in which case pause character, set is_coaching_pause=true, keep mission_completed=false, and answer/evaluate directly).`
        : `[ROLEPLAY TURN ${params.turnNumber}/${params.scenario.maxTurns}]: ${identityCue} React dynamically in character (is_coaching_pause=false), include scenario vocabulary inside bot_reply_en + vocab_highlights, highlight exact wrong substrings of transcription_user in word_corrections, populate corrected_full_sentence_en whenever not 100% correct, and update mission_progress (target ~${Math.min(90, params.turnNumber * 16)}). If the learner asks a direct pronunciation/intonation/usage question or asks to evaluate a phrase/audio, set is_coaching_pause=true, answer/evaluate directly, and hold mission_progress steady.`
    );

    const contents = buildSlidingWindowContents(mappedHistory, {
      text: params.text,
      audio: params.audio,
      contextCue,
    });

    const res = await this.executeWithFallback({
      callType: 'tutor_turn',
      model: params.modelOverride,
      systemInstruction,
      contents,
      responseSchema: ROLEPLAY_TURN_RESPONSE_SCHEMA,
      zodSchema: RoleplayTurnResponseZodSchema,
      maxOutputTokens: 1450,
      audioDurationMs: params.audio?.durationMs ?? 0,
    });

    const isUnintelligible = isUnintelligibleAudioResponse({
      sentAudio: Boolean(params.audio),
      audioUnintelligible: res.data.audio_unintelligible,
      transcriptionUser: res.data.transcription_user,
    });
    const keepCharacterName = !res.data.is_coaching_pause;
    const sanitizedData: RoleplayTurnResponse = {
      ...res.data,
      bot_reply_en: keepCharacterName
        ? enforceSpeakerIdentity(
            res.data.bot_reply_en,
            params.scenario.character.name,
            otherAvatarNames
          )
        : res.data.bot_reply_en,
      bot_reply_es_hint: keepCharacterName
        ? enforceSpeakerIdentity(
            res.data.bot_reply_es_hint,
            params.scenario.character.name,
            otherAvatarNames
          )
        : res.data.bot_reply_es_hint,
      ...(isUnintelligible
        ? {
            transcription_user: '',
            audio_unintelligible: true,
            has_errors: false,
            corrected_full_sentence_en: null,
            corrections: [],
            word_corrections: [],
            mission_completed: false,
            completion_feedback_es: null,
          }
        : {}),
    };

    return { ...res, data: sanitizedData };
  }

  async explainUserAnswer(params: {
    userMessageEn: string;
    previousBotMessageEn?: string;
    contextLabel: string;
    cefrLevel: CEFRLevel;
    existingCorrections?: readonly TutorCorrection[];
    modelOverride?: GeminiModelId;
  }): Promise<GeminiCallResult<ExplainAnswerResponse>> {
    const corrSummary =
      params.existingCorrections && params.existingCorrections.length > 0
        ? `Previous detected errors: ${params.existingCorrections
            .map((c) => `"${c.original}" -> "${c.corrected}"`)
            .join('; ')}`
        : 'None pre-logged.';

    const prompt = [
      'You are an encouraging, clear Spanish-speaking English coach explaining ONE specific learner message.',
      `Context: ${params.contextLabel} · Learner CEFR: ${params.cefrLevel}.`,
      params.previousBotMessageEn
        ? `Prompt the learner was replying to: "${params.previousBotMessageEn}"`
        : '',
      `Learner reply: "${params.userMessageEn}"`,
      corrSummary,
      '',
      'Return JSON explaining in clear, friendly Spanish:',
      '- verdict_badge: "natural" (sounds completely natural), "almost" (understandable with small tweaks), or "needs_fix" (clear grammar/vocabulary mistake).',
      '- summary_es: why it works or what sounded unnatural (2-3 clear sentences in Spanish).',
      '- natural_version_en: how a native speaker would express this exact thought naturally.',
      '- breakdown: up to 4 phrase-by-phrase comparisons ({ phrase, better_way, reason_es }).',
      '- tip_es: one memorable rule or takeaway in Spanish.',
    ]
      .filter(Boolean)
      .join('\n');

    return this.executeWithFallback({
      callType: 'tutor_turn',
      model: params.modelOverride,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      responseSchema: EXPLAIN_ANSWER_RESPONSE_SCHEMA,
      zodSchema: ExplainAnswerZodSchema,
      maxOutputTokens: 800,
    });
  }

  async evaluateStoryReflection(params: {
    story: MiniStory;
    cefrLevel: CEFRLevel;
    text?: string;
    audio?: {
      base64: string;
      mimeType: SupportedAudioMimeType;
      durationMs?: number;
    };
    extraInstructions?: string;
    tutorAvatarStyle?: AvatarStyle;
    modelOverride?: GeminiModelId;
  }): Promise<GeminiCallResult<StoryReflectionResponse>> {
    const tutorMeta = getAvatarStyleMeta(params.tutorAvatarStyle ?? 'alex');
    const otherNames = getOtherAvatarNames(tutorMeta.id);
    const promptHeader = [
      `You are ${tutorMeta.name} (${tutorMeta.taglineEs}), a warm, relaxed English tutor matching the learner's visible profile avatar "${tutorMeta.name}", reacting to a learner who just finished a funny mini-story. Always stay consistent with the name ${tutorMeta.name} if asked your name (never call yourself ${otherNames.join(' or ')}).`,
      `Story: "${params.story.titleEn}" (${params.story.cefrLevel}). Summary hint: ${params.story.teaserEs}`,
      `Question asked: "${params.story.reflectionPromptEn}"`,
      `Learner CEFR Level: ${params.cefrLevel}.`,
      params.extraInstructions?.trim()
        ? `User preferences: ${params.extraInstructions.trim()}`
        : '',
      'Rules:',
      '1. If audio is present, transcribe LITERALLY ONLY actually audible human speech in transcription_user. If the audio is silent, empty, or unintelligible, NEVER guess or invent words: set audio_unintelligible=true, transcription_user="", word_corrections=[], corrections=[], corrected_full_sentence_en=null, and politely ask them to try recording again. If text is given, copy it to transcription_user and set audio_unintelligible=false.',
      '2. Reply warmly with light humor in 2-3 natural English sentences ("reply_en") and put its complete Spanish translation in "reply_es".',
      '3. Mark up to 4 useful words/phrases from "reply_en" in "vocab_highlights" and any wrong substrings from "transcription_user" in "word_corrections". Whenever the learner answer is NOT 100% correct or natural (grammar, vocabulary, or pronunciation), fill "corrected_full_sentence_en" with the COMPLETE corrected English sentence.',
      '4. FLEXIBLE COACHING: If the learner asks a direct question (in Spanish or English) about pronunciation, intonation, how to say something naturally, or explicitly asks you to evaluate their spoken/written English, answer and evaluate directly first (give clear spoken model sentences in "reply_en" and full practical phonetic/usage explanations in Spanish inside "reply_es").',
      params.text ? `Learner written answer: "${params.text}"` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const parts: Part[] = [{ text: promptHeader }];
    if (params.audio) {
      parts.push({
        inlineData: {
          mimeType: params.audio.mimeType,
          data: params.audio.base64,
        },
      });
    }

    const res = await this.executeWithFallback({
      callType: 'tutor_turn',
      model: params.modelOverride,
      contents: [{ role: 'user', parts }],
      responseSchema: STORY_REFLECTION_RESPONSE_SCHEMA,
      zodSchema: StoryReflectionResponseZodSchema,
      maxOutputTokens: 900,
      audioDurationMs: params.audio?.durationMs ?? 0,
    });

    const isUnintelligible = isUnintelligibleAudioResponse({
      sentAudio: Boolean(params.audio),
      audioUnintelligible: res.data.audio_unintelligible,
      transcriptionUser: res.data.transcription_user,
    });

    return {
      ...res,
      data: {
        ...res.data,
        reply_en: enforceSpeakerIdentity(
          res.data.reply_en,
          tutorMeta.name,
          otherNames
        ),
        reply_es: enforceSpeakerIdentity(
          res.data.reply_es,
          tutorMeta.name,
          otherNames
        ),
        ...(isUnintelligible
          ? {
              transcription_user: '',
              audio_unintelligible: true,
              corrected_full_sentence_en: null,
              word_corrections: [],
              corrections: [],
            }
          : {}),
      },
    };
  }

  async synthesizeSpeech(params: {
    text: string;
    voiceName?: string;
    baseAccent?: BaseAccent;
    modelOverride?: GeminiTtsModelId;
    styleHint?: string;
  }): Promise<SynthesizeSpeechResult> {
    const cleaned = params.text.trim();
    if (!cleaned) {
      throw new Error('No hay texto para sintetizar con Gemini TTS.');
    }

    const keys = this.keysProvider();
    const requestedModel = params.modelOverride ?? this.defaultTtsModel;
    const voiceName = params.voiceName?.trim() || 'Kore';
    const baseAccent: BaseAccent =
      params.baseAccent === 'en-GB' ? 'en-GB' : 'en-US';
    const accentLabel =
      baseAccent === 'en-GB'
        ? 'Natural, warm native British English tutor speaking clearly and conversationally'
        : 'Natural, warm native American English tutor speaking clearly and conversationally';
    const style = params.styleHint?.trim()
      ? `${accentLabel}. ${params.styleHint.trim()}`
      : accentLabel;

    const invokeTts = async (targetModel: GeminiTtsModelId) => {
      return this.invokeWithKeyFallback(
        keys,
        async (client, signal) => {
          if (!client.interactions?.create) {
            throw new Error(
              'El cliente @google/genai actual no expone interactions.create para Gemini TTS.'
            );
          }
          return await client.interactions.create(
            {
              model: targetModel,
              input: [
                {
                  type: 'user_input',
                  content: [
                    {
                      type: 'text',
                      text: cleaned,
                      annotations: [
                        {
                          type: 'speech_metadata',
                          style,
                        },
                      ],
                    },
                  ],
                },
              ],
              response_format: {
                type: 'audio',
                mime_type: 'audio/wav',
              },
              generation_config: {
                speech_config: [
                  {
                    voice: voiceName,
                    language: baseAccent,
                  },
                ],
              },
            },
            {
              timeout_ms: this.ttsTimeoutMs,
              fetch_options: { signal },
              retry_config: { strategy: 'none' },
            }
          );
        },
        {
          timeoutMs: this.ttsTimeoutMs,
          allowPaid: this.allowPaidTts,
        }
      );
    };

    let servedModel: GeminiTtsModelId = requestedModel;
    let outcome: {
      rawResponse: InteractionTtsResponseLike;
      keyTier: ApiKeyTier;
    };

    try {
      outcome = await invokeTts(requestedModel);
    } catch (err) {
      if (
        requestedModel === 'gemini-3.8-flash-tts' &&
        isTransientUnavailableError(err)
      ) {
        servedModel = 'gemini-3.8-flash-lite-tts';
        try {
          outcome = await invokeTts(servedModel);
        } catch (retryErr) {
          if (isTransientUnavailableError(retryErr)) {
            throw normalizeTransientErrorMessage(
              retryErr,
              retryErr instanceof Error && retryErr.name === 'TimeoutError',
              this.ttsTimeoutMs
            );
          }
          throw retryErr;
        }
      } else if (isTransientUnavailableError(err)) {
        throw normalizeTransientErrorMessage(
          err,
          err instanceof Error && err.name === 'TimeoutError',
          this.ttsTimeoutMs
        );
      } else {
        throw err;
      }
    }

    const audioBlock = extractInteractionAudio(outcome.rawResponse);
    if (!audioBlock) {
      throw new Error('Gemini TTS no devolvió audio en la respuesta.');
    }

    const normalized = ensurePlayableWavBase64(
      audioBlock.data,
      audioBlock.mimeType
    );
    const usage = extractInteractionUsage(outcome.rawResponse);

    if (this.db) {
      await logApiUsage(this.db, {
        callType: 'tts',
        model: servedModel,
        keyTier: outcome.keyTier,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        thoughtTokens: usage.thoughtTokens,
        audioDurationMs: normalized.estimatedDurationMs,
      });
    }

    return {
      audioBase64: normalized.base64Wav,
      mimeType: 'audio/wav',
      keyTier: outcome.keyTier,
      model: servedModel,
      usage,
      audioDurationMs: normalized.estimatedDurationMs,
    };
  }
}

export function createGeminiService(
  options: GeminiServiceOptions = {}
): GeminiService {
  return new GeminiService(options);
}

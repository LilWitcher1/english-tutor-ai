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
import type { BaseAccent } from '../domain/types';
import { logApiUsage } from '../db/repositories/usageRepo';
import type { SqlDatabase } from '../db/types';
import {
  HEALTH_CHECK_RESPONSE_SCHEMA,
  HealthCheckResponseZodSchema,
  PLACEMENT_SPEAKING_EVAL_RESPONSE_SCHEMA,
  PlacementSpeakingEvalZodSchema,
  REPHRASE_SIMPLER_RESPONSE_SCHEMA,
  RephraseSimplerZodSchema,
  SESSION_SUMMARY_RESPONSE_SCHEMA,
  SessionSummaryResponseZodSchema,
  SHADOWING_EVAL_RESPONSE_SCHEMA,
  SHADOWING_PHRASE_RESPONSE_SCHEMA,
  ShadowingEvalZodSchema,
  ShadowingPhraseZodSchema,
  SPEAKING_HINT_RESPONSE_SCHEMA,
  SpeakingHintZodSchema,
  TUTOR_TURN_RESPONSE_SCHEMA,
  TutorTurnResponseZodSchema,
  type GeneratedSessionSummary,
  type HealthCheckResponse,
  type PlacementSpeakingEvalResponse,
  type RephraseSimplerResponse,
  type ShadowingEvalResponse,
  type ShadowingPhraseResponse,
  type SpeakingHintResponse,
  type TutorTurnResponse,
} from '../domain/tutorSchemas';
import type {
  ActiveSessionTurn,
  ApiCallType,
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
  transientFallbackModel?: GeminiModelId | null;
  db?: SqlDatabase | null;
  keysProvider?: () => GeminiKeyPair;
  clientFactory?: GeminiClientFactory;
}

const DEFAULT_REQUEST_TIMEOUT_MS = 20_000;

function defaultClientFactory(apiKey: string): GeminiClientLike {
  return new GoogleGenAI({
    vertexai: false,
    apiKey,
    httpOptions: { apiVersion: 'v1beta' },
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

export function isTransientUnavailableError(error: unknown): boolean {
  if (!error || isResourceExhausted429(error)) return false;

  if (typeof error === 'string') {
    const upper = error.toUpperCase();
    return (
      upper.includes('UNAVAILABLE') ||
      upper.includes('TIMEOUT') ||
      upper.includes('ABORT') ||
      /\b503\b/.test(error)
    );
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
    if (statusNum === 503) {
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
    if (statusStr === 'UNAVAILABLE' || statusStr === '503') {
      return true;
    }

    const message = readStringProp(candidate, 'message') ?? '';
    const upperMsg = message.toUpperCase();
    if (
      upperMsg.includes('UNAVAILABLE') ||
      /\b503\b/.test(message) ||
      upperMsg.includes('TIMEOUT') ||
      upperMsg.includes('ABORTED')
    ) {
      return true;
    }
  }

  return false;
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
  private readonly transientFallbackModel: GeminiModelId | null;
  private readonly db: SqlDatabase | null;
  private readonly keysProvider: () => GeminiKeyPair;
  private readonly clientFactory: GeminiClientFactory;

  constructor(options: GeminiServiceOptions = {}) {
    this.defaultModel = options.defaultModel ?? 'gemini-3.8-flash';
    this.defaultTtsModel = DEFAULT_GEMINI_TTS_MODEL;
    this.requestTimeoutMs =
      options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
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
    invoker: (client: GeminiClientLike, signal: AbortSignal) => Promise<TResponse>
  ): Promise<{ rawResponse: TResponse; keyTier: ApiKeyTier }> {
    const invokeWithKey = async (apiKey: string) => {
      const timeout = createTimeoutController(this.requestTimeoutMs);
      try {
        const client = this.clientFactory(apiKey);
        return await invoker(client, timeout.signal);
      } finally {
        timeout.cleanup();
      }
    };

    try {
      const rawResponse = await invokeWithKey(keys.freeKey);
      return { rawResponse, keyTier: 'free' };
    } catch (freeError) {
      if (!isResourceExhausted429(freeError)) {
        throw freeError;
      }

      if (!keys.paidKey) {
        throw new GeminiRateLimitError(
          'Se agotó la cuota gratuita (HTTP 429 RESOURCE_EXHAUSTED) y no hay GEMINI_API_KEY_PAID configurada.',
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
    const maxOutputTokens = params.maxOutputTokens ?? 1024;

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
      if (
        requestedModel === 'gemini-3.8-flash' &&
        this.transientFallbackModel &&
        this.transientFallbackModel !== requestedModel &&
        isTransientUnavailableError(err)
      ) {
        servedModel = this.transientFallbackModel;
        outcome = await this.callModelWithKeyFallback({
          model: servedModel,
          contents: params.contents,
          systemInstruction: params.systemInstruction,
          responseSchema: params.responseSchema,
          maxOutputTokens,
          keys,
        });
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
    const prompt = [
      'Start the voice session automatically now.',
      'Greet the student naturally in English according to nivel_actual and base_accent.',
      'Propose 3 authentic multi-word native conversational chunks/collocations in "session_chunks" (never isolated words) suited to unidad_en_curso and nivel_actual.',
      isChallenge
        ? 'CHALLENGE MODE ACTIVE: Adopt your everyday TBLT Roleplay character immediately in tutor_reply_en, fill "roleplay_mission" (tutor_persona, user_mission_es, success_criteria_es), and present Turn 1 of the 6-8 turn mission.'
        : 'Briefly reference resumen_ultima_sesion or steer naturally toward one hidden target in errores_objetivo_silenciosos_mistake_bank WITHOUT announcing it explicitly, and ask an inviting opening question centered on unidad_en_curso.',
      'Choose a warm "tutor_emotion" (usually "happy", "encouraging", or "playful").',
      'For this greeting turn: set transcription_user="", has_errors=false, corrections=[], pronunciation_feedback="", pronunciation_tip=null, uk_difference=null, turn_8_mini_summary=null, chunks_used_correctly=[], drill_turn_passed=null, unit_progress_delta=0, unit_mastered=false, mini_challenge_score=0, resolved_mistake_ids=[].',
    ].join(' ');

    return this.executeWithFallback({
      callType: 'tutor_greeting',
      model: modelOverride,
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      responseSchema: TUTOR_TURN_RESPONSE_SCHEMA,
      zodSchema: TutorTurnResponseZodSchema,
      maxOutputTokens: 850,
    });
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
    const prompt = [
      'Start Turn 1 of a Pimsleur-style Active Oral Recall drill (3 to 5 brisk spoken turns total).',
      focus
        ? `Target mistake #${focus.id} (${focus.category}): learner previously said "${focus.user_said}" instead of "${focus.corrected}".`
        : 'Guide the learner to produce the target grammar/pronunciation structure aloud from memory.',
      'Present a fast realistic everyday scenario/question that obliges the student to produce the corrected structure aloud FROM MEMORY.',
      'STRICT ANTI-SPOILER RULE: NEVER write or reveal focus_mistake.corrected or focus_mistake.natural_native_version inside tutor_reply_en or tutor_reply_es_hint.',
      'Set "tutor_emotion" to "encouraging" or "playful" to keep energy high.',
      'For Turn 1: set transcription_user="", has_errors=false, corrections=[], pronunciation_feedback="", drill_turn_passed=null, unit_progress_delta=0, unit_mastered=false, mini_challenge_score=0, resolved_mistake_ids=[].',
    ].join(' ');

    return this.executeWithFallback({
      callType: 'mistake_drill',
      model: modelOverride,
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      responseSchema: TUTOR_TURN_RESPONSE_SCHEMA,
      zodSchema: TutorTurnResponseZodSchema,
      maxOutputTokens: 650,
    });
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
    const cues: string[] = [];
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

    return this.executeWithFallback({
      callType,
      model: params.modelOverride,
      systemInstruction,
      contents,
      responseSchema: TUTOR_TURN_RESPONSE_SCHEMA,
      zodSchema: TutorTurnResponseZodSchema,
      maxOutputTokens: 1100,
      audioDurationMs: params.audio?.durationMs ?? 0,
    });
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
          `SHADOWING EVALUATION MODE. Target phrase: "${params.targetPhrase}".`,
          params.text
            ? `Student attempt text: "${params.text}"`
            : 'Listen closely to the student audio and evaluate how closely their pronunciation, rhythm, linking, and intonation matched the target phrase.',
          'Mark passed=true when overall_score >= 75.',
        ].join('\n'),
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

    return this.executeWithFallback({
      callType: 'tutor_turn',
      model: params.modelOverride,
      systemInstruction,
      contents: [{ role: 'user', parts }],
      responseSchema: SHADOWING_EVAL_RESPONSE_SCHEMA,
      zodSchema: ShadowingEvalZodSchema,
      maxOutputTokens: 650,
      audioDurationMs: params.audio?.durationMs ?? 0,
    });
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
    turns: readonly ActiveSessionTurn[];
    durationSeconds: number;
    modelOverride?: GeminiModelId;
  }): Promise<GeminiCallResult<GeneratedSessionSummary>> {
    const transcript = params.turns
      .slice(-16)
      .map((t) => `${t.role === 'user' ? 'Student' : 'Tutor'}: ${t.text_content}`)
      .join('\n');

    const prompt = [
      `Nivel MCER: ${params.cefrLevel}.`,
      `Unidad practicada: ${params.unit ? `${params.unit.id} ${params.unit.title}` : 'Práctica general'}.`,
      `Duración: ${params.durationSeconds} segundos.`,
      'Resume en español (máximo 100 palabras en summary_text) qué practicó el alumno, qué entendió bien y qué quedó pendiente para la próxima sesión.',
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
      maxOutputTokens: 450,
    });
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
      return this.invokeWithKeyFallback(keys, async (client, signal) => {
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
            timeout_ms: this.requestTimeoutMs,
            fetch_options: { signal },
          }
        );
      });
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
        outcome = await invokeTts(servedModel);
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

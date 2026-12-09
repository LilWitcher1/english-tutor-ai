import curriculumRaw from '../../curriculum_a0_c2.json';
import {
  clearStoredApiKeys,
  getEnvStatus,
  hydrateStoredApiKeys,
  saveStoredApiKeys,
} from '../../src/config/env';
import type { SecureKeyStorageAdapter } from '../../src/config/apiKeyStore';
import { DEFAULT_GEMINI_TTS_MODEL } from '../../src/config/envCore';
import {
  appendChatHistoryEntry,
  getChatHistoryByDay,
  getTodayChatHistory,
  listChatHistoryDays,
  parseHistoryChunks,
} from '../../src/db/repositories/chatHistoryRepo';
import {
  getAllUnits,
  getCurriculumStats,
  getCurrentUnit,
  getUnitById,
} from '../../src/db/repositories/curriculumRepo';
import {
  deleteCustomRoleplay,
  getCustomRoleplayById,
  listCustomRoleplays,
  saveCustomRoleplay,
} from '../../src/db/repositories/customRoleplayRepo';
import {
  formatLocalDayKey,
  getCompletedDailySteps,
  toggleDailyStepCompleted,
} from '../../src/db/repositories/dailyPlanRepo';
import {
  getAllMistakes,
  getMistakeById,
  getMistakeCounts,
  getPendingMistakes,
} from '../../src/db/repositories/mistakeRepo';
import {
  addXpAndUpdateStreak,
  getProfile,
  updateProfileSettings,
  type ProfileSettingsPatch,
} from '../../src/db/repositories/profileRepo';
import {
  listRecentPronunciationAttempts,
  listTodayPronunciationAttempts,
  recordPronunciationAttempt,
} from '../../src/db/repositories/pronunciationRepo';
import {
  deleteRoleplaySession,
  listSavedRoleplaySessions,
  saveRoleplaySession,
  type SavedRoleplaySession,
  type SaveRoleplaySessionInput,
} from '../../src/db/repositories/roleplaySessionRepo';
import {
  deleteStoryProgress,
  getStoryProgress,
  listStoryProgress,
  saveStoryProgress,
  type SaveStoryProgressInput,
  type StoryProgressRecord,
} from '../../src/db/repositories/storyProgressRepo';
import { getMiniStoryById } from '../../src/domain/miniStories';
import {
  appendActiveTurn,
  getLatestSessionSummary,
  getRecentActiveTurns,
} from '../../src/db/repositories/sessionRepo';
import { getMonthlyUsageSummary } from '../../src/db/repositories/usageRepo';
import { applyMigrations, INIT_PRAGMAS_SQL } from '../../src/db/schema';
import { seedDatabase } from '../../src/db/seed';
import type { SqlDatabase } from '../../src/db/types';
import {
  mergeUsedChunks,
  ROLEPLAY_MAX_TURNS,
} from '../../src/domain/acquisitionHelpers';
import {
  isUnintelligibleAudioResponse,
  NO_AUDIO_LABEL_ES,
} from '../../src/domain/audioTurnHelpers';
import type { CustomRoleplayDraftInput } from '../../src/domain/customRoleplay';
import { validateCurriculum } from '../../src/domain/curriculumSchema';
import { buildDailyPlan } from '../../src/domain/dailyPlanEngine';
import {
  applyPlacementResult,
  computeLocalPlacementLevel,
  type PlacementState,
} from '../../src/domain/placementEngine';
import { applyTurnProgress } from '../../src/domain/progressionEngine';
import { buildPronunciationExercises } from '../../src/domain/pronunciationEngine';
import type {
  ExplainAnswerResponse,
  RoleplayTurnResponse,
  SessionChunkItem,
  TutorCorrection,
} from '../../src/domain/tutorSchemas';
import {
  getRoleplayScenarioById,
  type RoleplayScenario,
} from '../../src/domain/roleplayScenarios';
import type {
  BaseAccent,
  CEFRLevel,
  ChatHistoryDaySummary,
  ChatHistoryEntry,
  CurriculumUnit,
  MistakeRecord,
  UserProfile,
} from '../../src/domain/types';
import { GOOGLE_DRIVE_SYNC_SCRIPT_SOURCE } from '../../src/config/driveSyncScriptTemplate';
import {
  clearDriveSyncConfig,
  getDriveSyncStatus,
  hydrateDriveSyncConfig,
  saveDriveSyncConfig,
} from '../../src/config/driveSyncStore';
import {
  exportDatabaseBackup,
  importDatabaseBackup,
  type BackupTableCounts,
} from '../../src/services/backupService';
import {
  maybeAutoPushToDrive,
  pullBackupFromDrive,
  pushBackupToDrive,
  syncBackupWithDrive,
  testDriveSyncConnection,
  type DriveSyncPingResult,
  type DriveSyncPullResult,
  type DriveSyncPushResult,
  type DriveSyncRunResult,
} from '../../src/services/driveSyncService';
import {
  createGeminiService,
  type GeminiClientFactory,
  type GeminiService,
} from '../../src/services/geminiService';
import {
  buildContextPacketFromDb,
  MAX_HISTORY_TURNS,
  type SupportedAudioMimeType,
} from '../../src/services/promptBuilder';
import {
  finalizeSessionIfNeeded,
  finalizeSessionLocallyFallback,
} from '../../src/services/sessionLifecycle';
import {
  processTurnMistakes,
  recordMistakeSuccess,
} from '../../src/services/srsService';
import type {
  DesktopBootstrapState,
  DesktopDrillStartResult,
  DesktopKokoroStatus,
  DesktopKokoroSynthesizeResult,
  DesktopSendTurnParams,
  DesktopSendTurnResult,
  DesktopSessionOpenResult,
  DesktopTtsSynthesizeResult,
} from '../src/types/ipc';
import { DesktopKokoroTtsService } from './kokoroTtsService';
import { DesktopTtsDiskCache, makeTtsDiskCacheKey } from './ttsDiskCache';

function makeUid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export class DesktopBackendService {
  private readonly db: SqlDatabase;
  private readonly keyStorage: SecureKeyStorageAdapter;
  private readonly ttsCache: DesktopTtsDiskCache;
  private readonly kokoroService: DesktopKokoroTtsService;
  private readonly clientFactory?: GeminiClientFactory;
  private readonly driveFetchImpl?: typeof fetch;
  private readonly dbPath: string;
  private initialized = false;

  constructor(options: {
    db: SqlDatabase;
    keyStorage: SecureKeyStorageAdapter;
    ttsCache: DesktopTtsDiskCache;
    kokoroService?: DesktopKokoroTtsService;
    clientFactory?: GeminiClientFactory;
    driveFetchImpl?: typeof fetch;
    dbPath?: string;
  }) {
    this.db = options.db;
    this.keyStorage = options.keyStorage;
    this.ttsCache = options.ttsCache;
    this.kokoroService =
      options.kokoroService ??
      new DesktopKokoroTtsService({ ttsCache: options.ttsCache });
    this.clientFactory = options.clientFactory;
    this.driveFetchImpl = options.driveFetchImpl;
    this.dbPath = options.dbPath ?? ':memory:';
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    await this.db.execAsync(INIT_PRAGMAS_SQL);
    await applyMigrations(this.db);
    const validated = validateCurriculum(curriculumRaw);
    await seedDatabase(this.db, validated);
    await Promise.all([
      hydrateStoredApiKeys(this.keyStorage),
      hydrateDriveSyncConfig(this.keyStorage),
    ]);
    this.initialized = true;
  }

  private createGemini(profile: UserProfile): GeminiService {
    return createGeminiService({
      db: this.db,
      defaultModel: profile.preferred_model,
      keyMode: profile.api_key_mode,
      allowPaidTts: profile.allow_paid_tts,
      ...(this.clientFactory ? { clientFactory: this.clientFactory } : {}),
    });
  }

  async getBootstrapState(): Promise<DesktopBootstrapState> {
    await this.initialize();
    const dayKey = formatLocalDayKey();
    const [
      profile,
      currentUnit,
      allUnits,
      stats,
      mistakeCounts,
      pendingMistakes,
      monthlyUsage,
      todayHistory,
      latestSummary,
      roleplaySessions,
      storyProgress,
      customRoleplays,
      manualSteps,
      todayPronLogs,
    ] = await Promise.all([
      getProfile(this.db),
      getCurrentUnit(this.db),
      getAllUnits(this.db),
      getCurriculumStats(this.db),
      getMistakeCounts(this.db),
      getPendingMistakes(this.db, 10),
      getMonthlyUsageSummary(this.db),
      getTodayChatHistory(this.db),
      getLatestSessionSummary(this.db),
      listSavedRoleplaySessions(this.db),
      listStoryProgress(this.db),
      listCustomRoleplays(this.db),
      getCompletedDailySteps(this.db, dayKey),
      listTodayPronunciationAttempts(this.db, dayKey),
    ]);

    let latestTodayChunks: SessionChunkItem[] = [];
    for (let i = todayHistory.length - 1; i >= 0; i -= 1) {
      const parsed = parseHistoryChunks(todayHistory[i].session_chunks_json);
      if (parsed.length > 0) {
        latestTodayChunks = parsed;
        break;
      }
    }

    const dailyPlan = buildDailyPlan({
      dayKey,
      profile,
      currentUnit,
      units: allUnits,
      pendingMistakes,
      latestSummary,
      todayUserTurnsCount: todayHistory.filter((h) => h.role === 'user').length,
      todayPronunciationCount: todayPronLogs.length,
      roleplaySessions,
      storyProgress,
      customRoleplays,
      manualCompletedStepIds: manualSteps,
      recentPronunciationLogs: todayPronLogs,
    });

    return {
      profile,
      currentUnit,
      stats,
      mistakeCounts,
      monthlyUsage,
      envStatus: getEnvStatus(),
      todayHistory,
      latestTodayChunks,
      dbPath: this.dbPath,
      kokoroStatus: this.kokoroService.getStatus(),
      driveSyncStatus: getDriveSyncStatus(),
      dailyPlan,
    };
  }

  async saveApiKeys(input: {
    freeKey?: string | null;
    paidKey?: string | null;
  }): Promise<DesktopBootstrapState> {
    await this.initialize();
    await saveStoredApiKeys(input, this.keyStorage);
    return this.getBootstrapState();
  }

  async clearApiKeys(): Promise<DesktopBootstrapState> {
    await this.initialize();
    await clearStoredApiKeys(this.keyStorage);
    return this.getBootstrapState();
  }

  async updateProfile(
    patch: ProfileSettingsPatch
  ): Promise<DesktopBootstrapState> {
    await this.initialize();
    await updateProfileSettings(this.db, patch);
    return this.getBootstrapState();
  }

  async evaluatePlacementSpeaking(params: {
    placementState: PlacementState;
    promptsAndAnswers: Array<{
      prompt: string;
      textAnswer?: string;
      audio?: {
        base64: string;
        mimeType: SupportedAudioMimeType;
        durationMs?: number;
      };
    }>;
  }): Promise<{
    finalLevel: CEFRLevel;
    rationale: string;
    usedAi: boolean;
    bootstrap: DesktopBootstrapState;
  }> {
    await this.initialize();
    const profile = await getProfile(this.db);
    const envStatus = getEnvStatus();

    let finalLevel = computeLocalPlacementLevel(
      params.placementState,
      params.promptsAndAnswers.map((item) => item.textAnswer ?? '')
    );
    let rationale =
      'Evaluación adaptativa local completada según tus respuestas escritas.';
    let usedAi = false;

    if (envStatus.configured) {
      try {
        const gemini = this.createGemini(profile);
        const evalRes = await gemini.evaluatePlacementSpeaking({
          provisionalLevel: params.placementState.provisionalLevel,
          promptsAndAnswers: params.promptsAndAnswers,
        });
        finalLevel = evalRes.data.estimated_cefr;
        rationale = evalRes.data.rationale_es;
        usedAi = true;
      } catch {
        rationale =
          'Se aplicó la estimación adaptativa escrita (la evaluación oral IA falló o superó tiempo).';
      }
    }

    await applyPlacementResult(this.db, { cefrLevel: finalLevel });
    const bootstrap = await this.getBootstrapState();
    return { finalLevel, rationale, usedAi, bootstrap };
  }

  async startTutorSession(params?: {
    reviewUnitId?: string | null;
  }): Promise<DesktopSessionOpenResult> {
    await this.initialize();
    const profile = await getProfile(this.db);
    const activeCurrentUnit = await getCurrentUnit(this.db);
    const targetUnit =
      (params?.reviewUnitId
        ? await getUnitById(this.db, params.reviewUnitId)
        : null) ?? activeCurrentUnit;

    if (!targetUnit) {
      throw new Error('No hay unidad curricular disponible.');
    }

    const isReview = Boolean(
      params?.reviewUnitId && targetUnit.id !== activeCurrentUnit?.id
    );
    const sessionUid = makeUid('sess');
    const packet = await buildContextPacketFromDb(this.db, {
      practiceMode: isReview ? 'unit_review' : 'normal_unit',
      turnNumberInWindow: 1,
      reviewTurnNumber: isReview ? 1 : undefined,
      overrideUnit: targetUnit,
    });
    const gemini = this.createGemini(profile);
    const res = await gemini.generateGreeting(packet);

    await appendActiveTurn(this.db, {
      sessionUid,
      role: 'tutor',
      textContent: res.data.tutor_reply_en,
      tutorEsHint: res.data.tutor_reply_es_hint,
    });

    const historyEntry = await appendChatHistoryEntry(this.db, {
      sessionUid,
      unitId: targetUnit.id,
      role: 'tutor',
      textEn: res.data.tutor_reply_en,
      textEsHint: res.data.tutor_reply_es_hint,
      ukDifference: res.data.uk_difference,
      connectedSpeechTip: res.data.connected_speech_tip,
      sessionChunks: res.data.session_chunks ?? null,
    });

    const bootstrap = await this.getBootstrapState();
    return {
      sessionUid,
      unit: targetUnit,
      response: res.data,
      historyEntry,
      keyTier: res.keyTier,
      model: res.model,
      bootstrap,
    };
  }

  async startMistakeDrill(
    mistakeId: number
  ): Promise<DesktopDrillStartResult> {
    await this.initialize();
    const profile = await getProfile(this.db);
    const mistake = await getMistakeById(this.db, mistakeId);
    if (!mistake) {
      throw new Error(`No se encontró el error #${mistakeId} en mistake_bank.`);
    }

    const currentUnit = await getCurrentUnit(this.db);
    const sessionUid = makeUid('drill');
    const packet = await buildContextPacketFromDb(this.db, {
      practiceMode: 'mistake_drill',
      focusMistake: mistake,
      drillTurnNumber: 1,
      turnNumberInWindow: 1,
    });
    const gemini = this.createGemini(profile);
    const res = await gemini.startMistakeDrill(packet);

    await appendActiveTurn(this.db, {
      sessionUid,
      role: 'tutor',
      textContent: res.data.tutor_reply_en,
      tutorEsHint: res.data.tutor_reply_es_hint,
    });

    const historyEntry = await appendChatHistoryEntry(this.db, {
      sessionUid,
      unitId: mistake.unit_id ?? currentUnit?.id ?? null,
      role: 'tutor',
      textEn: res.data.tutor_reply_en,
      textEsHint: res.data.tutor_reply_es_hint,
      connectedSpeechTip: res.data.connected_speech_tip,
    });

    const bootstrap = await this.getBootstrapState();
    return {
      sessionUid,
      mistake,
      response: res.data,
      historyEntry,
      bootstrap,
    };
  }

  async sendTutorTurn(
    params: DesktopSendTurnParams
  ): Promise<DesktopSendTurnResult> {
    await this.initialize();
    const profile = await getProfile(this.db);
    const unit =
      (await getUnitById(this.db, params.unitId)) ??
      (await getCurrentUnit(this.db));
    if (!unit) {
      throw new Error('No se encontró la unidad activa.');
    }

    const isDrill = Boolean(params.drillMistakeId);
    const isReview = !isDrill && Boolean(params.isReviewMode);
    const practiceMode = isDrill
      ? 'mistake_drill'
      : isReview
        ? 'unit_review'
        : 'normal_unit';
    const focusMistake =
      isDrill && params.drillMistakeId
        ? await getMistakeById(this.db, params.drillMistakeId)
        : null;
    const isChallengeActive =
      !isDrill && !isReview && unit.mastery_score >= 75;

    const recentTurns = await getRecentActiveTurns(
      this.db,
      params.sessionUid,
      MAX_HISTORY_TURNS - 1
    );

    const activeChunks = params.activeSessionChunks ?? [];
    const packet = await buildContextPacketFromDb(this.db, {
      practiceMode,
      focusMistake,
      turnNumberInWindow: params.turnNumberInSession,
      activeSessionChunks: isDrill
        ? undefined
        : activeChunks.map((c) => c.chunk),
      roleplayTurnNumber: isChallengeActive
        ? Math.min(ROLEPLAY_MAX_TURNS, params.roleplayTurn ?? 1)
        : undefined,
      reviewTurnNumber: isReview ? params.reviewTurn ?? 1 : undefined,
      drillTurnNumber: isDrill ? params.drillTurn ?? 1 : undefined,
      overrideUnit: unit,
    });

    const gemini = this.createGemini(profile);
    const res = await gemini.sendTutorTurn({
      packet,
      recentTurns,
      callType: isDrill ? 'mistake_drill' : 'tutor_turn',
      ...(params.text ? { text: params.text } : {}),
      ...(params.audio ? { audio: params.audio } : {}),
      turnNumberInSession: params.turnNumberInSession,
    });

    const isUnintelligible = isUnintelligibleAudioResponse({
      sentAudio: Boolean(params.audio),
      audioUnintelligible: res.data.audio_unintelligible,
      transcriptionUser: res.data.transcription_user,
    });

    const finalUserText = isUnintelligible
      ? NO_AUDIO_LABEL_ES
      : res.data.transcription_user?.trim() ||
        params.text?.trim() ||
        (params.audio
          ? `🎤 Audio (${(params.audio.durationMs / 1000).toFixed(1)}s)`
          : '');

    if (isUnintelligible) {
      const bootstrap = await this.getBootstrapState();
      return {
        finalUserText,
        audioUnintelligible: true,
        response: res.data,
        userHistoryEntry: null,
        tutorHistoryEntry: null,
        updatedUsedChunks: [...(params.usedChunks ?? [])],
        newlyMatchedChunks: [],
        newlyResolvedMistakeIds: [],
        drillPassed: false,
        progressOutcome: {
          previousScore: unit.mastery_score,
          newScore: unit.mastery_score,
          challengeUnlocked: false,
          masteredNow: false,
          nextUnitId: null,
          nextCefrLevel: profile.cefr_level,
        },
        roleplayMission: res.data.roleplay_mission ?? null,
        keyTier: res.keyTier,
        model: res.model,
        bootstrap,
      };
    }

    await appendActiveTurn(this.db, {
      sessionUid: params.sessionUid,
      role: 'user',
      textContent: finalUserText,
      pronunciationFeedback: res.data.pronunciation_feedback,
      correctionsJson: JSON.stringify(res.data.corrections),
    });

    await appendActiveTurn(this.db, {
      sessionUid: params.sessionUid,
      role: 'tutor',
      textContent: res.data.tutor_reply_en,
      tutorEsHint: res.data.tutor_reply_es_hint,
    });

    const userHistoryEntry = await appendChatHistoryEntry(this.db, {
      sessionUid: params.sessionUid,
      unitId: unit.id,
      role: 'user',
      textEn: finalUserText,
    });

    const tutorHistoryEntry = await appendChatHistoryEntry(this.db, {
      sessionUid: params.sessionUid,
      unitId: unit.id,
      role: 'tutor',
      textEn: res.data.tutor_reply_en,
      textEsHint: res.data.tutor_reply_es_hint,
      corrections: res.data.corrections,
      pronunciationTip: res.data.pronunciation_tip,
      ukDifference: res.data.uk_difference,
      connectedSpeechTip: res.data.connected_speech_tip,
      turn8MiniSummary: res.data.turn_8_mini_summary,
    });

    const chunkMerge =
      !isDrill && activeChunks.length > 0
        ? mergeUsedChunks(
            activeChunks,
            res.data.chunks_used_correctly,
            params.usedChunks ?? []
          )
        : {
            usedChunks: [...(params.usedChunks ?? [])],
            newlyMatched: [] as string[],
            goalMet: false,
          };

    const drillPassed =
      isDrill &&
      focusMistake !== null &&
      (res.data.drill_turn_passed === true ||
        res.data.resolved_mistake_ids.includes(focusMistake.id));

    const resolvedIds =
      drillPassed && focusMistake
        ? Array.from(
            new Set([...res.data.resolved_mistake_ids, focusMistake.id])
          )
        : res.data.resolved_mistake_ids;

    const mistakeOutcome = await processTurnMistakes(this.db, {
      unitId: unit.id,
      corrections: res.data.has_errors ? res.data.corrections : [],
      resolvedMistakeIds: resolvedIds,
    });

    const progressOutcome = await applyTurnProgress(this.db, {
      unitId: unit.id,
      response: res.data,
      practiceMode,
    });

    const bootstrap = await this.getBootstrapState();
    return {
      finalUserText,
      response: res.data,
      userHistoryEntry,
      tutorHistoryEntry,
      updatedUsedChunks: chunkMerge.usedChunks,
      newlyMatchedChunks: chunkMerge.newlyMatched,
      newlyResolvedMistakeIds: mistakeOutcome.newlyResolved.map((m) => m.id),
      drillPassed,
      progressOutcome,
      roleplayMission: res.data.roleplay_mission ?? null,
      keyTier: res.keyTier,
      model: res.model,
      bootstrap,
    };
  }

  async rephraseSimpler(params: {
    sessionUid: string;
    unitId: string;
    lastTutorMessageEn: string;
  }) {
    await this.initialize();
    const profile = await getProfile(this.db);
    const unit = await getUnitById(this.db, params.unitId);
    const packet = await buildContextPacketFromDb(this.db, {
      overrideUnit: unit,
    });
    const gemini = this.createGemini(profile);
    const res = await gemini.rephraseSimpler({
      packet,
      lastTutorMessageEn: params.lastTutorMessageEn,
    });

    const historyEntry = await appendChatHistoryEntry(this.db, {
      sessionUid: params.sessionUid,
      unitId: unit?.id ?? null,
      role: 'tutor',
      textEn: res.data.simpler_reply_en,
      textEsHint: res.data.tutor_reply_es_hint,
      connectedSpeechTip: res.data.connected_speech_tip,
    });

    const bootstrap = await this.getBootstrapState();
    return { data: res.data, historyEntry, bootstrap };
  }

  async generateSpeakingHint(params: {
    unitId: string;
    lastTutorMessageEn: string;
  }) {
    await this.initialize();
    const profile = await getProfile(this.db);
    const unit = await getUnitById(this.db, params.unitId);
    const packet = await buildContextPacketFromDb(this.db, {
      overrideUnit: unit,
    });
    const gemini = this.createGemini(profile);
    const res = await gemini.generateSpeakingHint({
      packet,
      lastTutorMessageEn: params.lastTutorMessageEn,
    });
    const bootstrap = await this.getBootstrapState();
    return { data: res.data, bootstrap };
  }

  async generateShadowingPhrase(params: { unitId: string }) {
    await this.initialize();
    const profile = await getProfile(this.db);
    const unit = await getUnitById(this.db, params.unitId);
    const packet = await buildContextPacketFromDb(this.db, {
      practiceMode: 'shadowing',
      overrideUnit: unit,
    });
    const gemini = this.createGemini(profile);
    const res = await gemini.generateShadowingPhrase(packet);
    const bootstrap = await this.getBootstrapState();
    return { data: res.data, bootstrap };
  }

  async evaluateShadowingAttempt(params: {
    unitId: string;
    targetPhrase: string;
    text?: string;
    audio?: {
      base64: string;
      mimeType: SupportedAudioMimeType;
      durationMs: number;
    };
  }) {
    await this.initialize();
    const profile = await getProfile(this.db);
    const unit = await getUnitById(this.db, params.unitId);
    const packet = await buildContextPacketFromDb(this.db, {
      practiceMode: 'shadowing',
      overrideUnit: unit,
    });
    const gemini = this.createGemini(profile);
    const res = await gemini.evaluateShadowingAttempt({
      packet,
      targetPhrase: params.targetPhrase,
      ...(params.text ? { text: params.text } : {}),
      ...(params.audio ? { audio: params.audio } : {}),
    });
    const bootstrap = await this.getBootstrapState();
    return { data: res.data, bootstrap };
  }

  async summarizeSession(params: {
    sessionUid: string;
    unitId: string | null;
    startedAtMs: number;
  }) {
    await this.initialize();
    const profile = await getProfile(this.db);
    const unit = params.unitId
      ? await getUnitById(this.db, params.unitId)
      : await getCurrentUnit(this.db);
    const gemini = this.createGemini(profile);
    const outcome = await finalizeSessionIfNeeded(this.db, gemini, {
      sessionUid: params.sessionUid,
      unit,
      cefrLevel: profile.cefr_level,
      learningGoal: profile.learning_goal,
      startedAtMs: params.startedAtMs,
    });
    if (outcome.summarized) {
      await maybeAutoPushToDrive(this.db, {
        deviceName: 'windows',
        storage: this.keyStorage,
        ...(this.driveFetchImpl ? { fetchImpl: this.driveFetchImpl } : {}),
      });
    }
    const bootstrap = await this.getBootstrapState();
    return {
      summarized: outcome.summarized,
      summaryText: outcome.summarized ? outcome.summary.summary_text : null,
      actionable: outcome.summarized ? outcome.actionable : null,
      newSessionUid: makeUid('sess'),
      bootstrap,
    };
  }

  async saveLocalSessionSummary(params: {
    sessionUid: string;
    unitId: string | null;
    startedAtMs: number;
  }) {
    await this.initialize();
    const profile = await getProfile(this.db);
    const unit = params.unitId
      ? await getUnitById(this.db, params.unitId)
      : await getCurrentUnit(this.db);
    const outcome = await finalizeSessionLocallyFallback(this.db, {
      sessionUid: params.sessionUid,
      unit,
      cefrLevel: profile.cefr_level,
      startedAtMs: params.startedAtMs,
    });
    const bootstrap = await this.getBootstrapState();
    return {
      summarized: outcome.summarized,
      summaryText: outcome.summarized ? outcome.summary.summary_text : null,
      actionable: outcome.summarized ? outcome.actionable : null,
      newSessionUid: makeUid('sess'),
      bootstrap,
    };
  }

  async toggleDailyPlanStep(params: { dayKey: string; stepId: string }) {
    await this.initialize();
    await toggleDailyStepCompleted(this.db, params.dayKey, params.stepId);
    return this.getBootstrapState();
  }

  async listPronunciationData() {
    await this.initialize();
    const [profile, currentUnit, mistakes, recentLogs] = await Promise.all([
      getProfile(this.db),
      getCurrentUnit(this.db),
      getAllMistakes(this.db),
      listRecentPronunciationAttempts(this.db, 80),
    ]);
    const exercises = buildPronunciationExercises({
      cefrLevel: profile.cefr_level,
      currentUnit,
      mistakes,
      recentLogs,
    });
    return { exercises, recentLogs };
  }

  async recordPronunciationPractice(params: {
    mistakeId?: number | null;
    unitId?: string | null;
    targetText: string;
    patternLabelEs: string;
    passed: boolean;
    usedAiEval: boolean;
    feedbackEs?: string | null;
  }) {
    await this.initialize();
    const record = await recordPronunciationAttempt(this.db, {
      mistakeId: params.mistakeId ?? null,
      unitId: params.unitId ?? null,
      targetText: params.targetText,
      patternLabelEs: params.patternLabelEs,
      passed: params.passed,
      usedAiEval: params.usedAiEval,
      feedbackEs: params.feedbackEs ?? null,
    });

    let srsResolved = false;
    if (params.passed && params.mistakeId) {
      const updated = await recordMistakeSuccess(this.db, params.mistakeId);
      srsResolved = Boolean(updated?.resolved);
    }

    if (params.passed) {
      await addXpAndUpdateStreak(this.db, 5);
    }

    const bootstrap = await this.getBootstrapState();
    return { record, srsResolved, bootstrap };
  }

  async evaluatePronunciationAudio(params: {
    unitId?: string | null;
    targetText: string;
    patternFocusEs?: string;
    text?: string;
    audio?: {
      base64: string;
      mimeType: SupportedAudioMimeType;
      durationMs: number;
    };
  }) {
    await this.initialize();
    const profile = await getProfile(this.db);
    const unit = params.unitId
      ? await getUnitById(this.db, params.unitId)
      : await getCurrentUnit(this.db);
    const packet = await buildContextPacketFromDb(this.db, {
      practiceMode: 'shadowing',
      overrideUnit: unit,
    });
    const gemini = this.createGemini(profile);
    const res = await gemini.evaluateShadowingAttempt({
      packet,
      targetPhrase: params.targetText,
      patternFocusEs: params.patternFocusEs,
      text: params.text,
      audio: params.audio,
    });
    const bootstrap = await this.getBootstrapState();
    return { data: res.data, bootstrap };
  }

  async listCustomRoleplays(): Promise<RoleplayScenario[]> {
    await this.initialize();
    return listCustomRoleplays(this.db);
  }

  async createCustomRoleplay(draft: CustomRoleplayDraftInput): Promise<{
    scenario: RoleplayScenario;
    bootstrap: DesktopBootstrapState;
  }> {
    await this.initialize();
    const profile = await getProfile(this.db);
    const gemini = this.createGemini(profile);
    const generated = await gemini.generateCustomRoleplay({
      draft,
      cefrLevel: profile.cefr_level,
      baseAccent: profile.base_accent,
      learningGoal: profile.learning_goal,
    });
    const scenario = await saveCustomRoleplay(this.db, generated.data);
    const bootstrap = await this.getBootstrapState();
    return { scenario, bootstrap };
  }

  async deleteCustomRoleplay(
    scenarioId: string
  ): Promise<DesktopBootstrapState> {
    await this.initialize();
    await deleteCustomRoleplay(this.db, scenarioId);
    return this.getBootstrapState();
  }

  async synthesizeGeminiTts(params: {
    text: string;
    voiceName?: string;
    baseAccent?: BaseAccent;
  }): Promise<DesktopTtsSynthesizeResult> {
    await this.initialize();
    const profile = await getProfile(this.db);
    const model = DEFAULT_GEMINI_TTS_MODEL;
    const voiceName = params.voiceName?.trim() || profile.gemini_tts_voice || 'Kore';
    const baseAccent = params.baseAccent ?? profile.base_accent;
    const cacheKey = makeTtsDiskCacheKey({
      model,
      voiceName,
      language: baseAccent,
      text: params.text,
    });

    const hit = this.ttsCache.get(cacheKey);
    if (hit) {
      return {
        audioBase64: hit,
        mimeType: 'audio/wav',
        cached: true,
        keyTier: 'cache',
        voiceUsed: voiceName,
        bootstrap: await this.getBootstrapState(),
      };
    }

    const gemini = this.createGemini(profile);
    const synth = await gemini.synthesizeSpeech({
      text: params.text,
      voiceName,
      baseAccent,
      modelOverride: model,
    });

    this.ttsCache.set(cacheKey, synth.audioBase64);
    const bootstrap = await this.getBootstrapState();
    return {
      audioBase64: synth.audioBase64,
      mimeType: 'audio/wav',
      cached: false,
      keyTier: synth.keyTier,
      voiceUsed: voiceName,
      bootstrap,
    };
  }

  getKokoroStatus(): DesktopKokoroStatus {
    return this.kokoroService.getStatus();
  }

  async synthesizeKokoroTts(params: {
    text: string;
    voiceId?: string | null;
    baseAccent?: BaseAccent;
  }): Promise<DesktopKokoroSynthesizeResult> {
    await this.initialize();
    const profile = await getProfile(this.db);
    return this.kokoroService.synthesize({
      text: params.text,
      voiceId:
        params.voiceId !== undefined ? params.voiceId : profile.tts_voice_id,
      baseAccent: params.baseAccent ?? profile.base_accent,
    });
  }

  dispose(): void {
    this.kokoroService.dispose();
  }

  async listUnits(): Promise<CurriculumUnit[]> {
    await this.initialize();
    return getAllUnits(this.db);
  }

  async listMistakes(): Promise<MistakeRecord[]> {
    await this.initialize();
    return getAllMistakes(this.db);
  }

  async listHistoryDays(): Promise<ChatHistoryDaySummary[]> {
    await this.initialize();
    return listChatHistoryDays(this.db, 90);
  }

  async getHistoryByDay(dayKey: string): Promise<ChatHistoryEntry[]> {
    await this.initialize();
    return getChatHistoryByDay(this.db, dayKey);
  }

  async exportBackupJson(): Promise<{
    json: string;
    counts: BackupTableCounts;
  }> {
    await this.initialize();
    const res = await exportDatabaseBackup(this.db);
    return { json: res.json, counts: res.counts };
  }

  async importBackupJson(rawJson: string): Promise<{
    counts: BackupTableCounts;
    bootstrap: DesktopBootstrapState;
  }> {
    await this.initialize();
    const counts = await importDatabaseBackup(this.db, rawJson);
    const bootstrap = await this.getBootstrapState();
    return { counts, bootstrap };
  }

  async saveDriveSyncConfig(input: {
    endpointUrl?: string | null;
    secretToken?: string | null;
    autoSync?: boolean;
  }): Promise<DesktopBootstrapState> {
    await this.initialize();
    await saveDriveSyncConfig(input, this.keyStorage);
    return this.getBootstrapState();
  }

  async clearDriveSyncConfig(): Promise<DesktopBootstrapState> {
    await this.initialize();
    await clearDriveSyncConfig(this.keyStorage);
    return this.getBootstrapState();
  }

  async testDriveSyncConnection(): Promise<DriveSyncPingResult> {
    await this.initialize();
    return testDriveSyncConnection({
      storage: this.keyStorage,
      ...(this.driveFetchImpl ? { fetchImpl: this.driveFetchImpl } : {}),
    });
  }

  async syncDriveNow(): Promise<{
    result: DriveSyncRunResult;
    bootstrap: DesktopBootstrapState;
  }> {
    await this.initialize();
    const result = await syncBackupWithDrive(this.db, {
      deviceName: 'windows',
      storage: this.keyStorage,
      ...(this.driveFetchImpl ? { fetchImpl: this.driveFetchImpl } : {}),
    });
    const bootstrap = await this.getBootstrapState();
    return { result, bootstrap };
  }

  async pushDriveBackup(): Promise<{
    result: DriveSyncPushResult;
    bootstrap: DesktopBootstrapState;
  }> {
    await this.initialize();
    const result = await pushBackupToDrive(this.db, {
      deviceName: 'windows',
      storage: this.keyStorage,
      ...(this.driveFetchImpl ? { fetchImpl: this.driveFetchImpl } : {}),
    });
    const bootstrap = await this.getBootstrapState();
    return { result, bootstrap };
  }

  async pullDriveBackup(): Promise<{
    result: DriveSyncPullResult;
    bootstrap: DesktopBootstrapState;
  }> {
    await this.initialize();
    const result = await pullBackupFromDrive(this.db, {
      deviceName: 'windows',
      storage: this.keyStorage,
      ...(this.driveFetchImpl ? { fetchImpl: this.driveFetchImpl } : {}),
    });
    const bootstrap = await this.getBootstrapState();
    return { result, bootstrap };
  }

  getDriveSyncScriptSource(): string {
    return GOOGLE_DRIVE_SYNC_SCRIPT_SOURCE;
  }

  async startScenarioRoleplay(scenarioId: string): Promise<{
    scenario: RoleplayScenario;
    response: RoleplayTurnResponse;
    keyTier: 'free' | 'paid';
    model: string;
    bootstrap: DesktopBootstrapState;
  }> {
    await this.initialize();
    const scenario =
      getRoleplayScenarioById(scenarioId) ??
      (await getCustomRoleplayById(this.db, scenarioId));
    if (!scenario) {
      throw new Error(`No existe el escenario de roleplay "${scenarioId}".`);
    }
    const profile = await getProfile(this.db);
    const gemini = this.createGemini(profile);
    const res = await gemini.startScenarioRoleplay({
      scenario,
      cefrLevel: profile.cefr_level,
      extraInstructions: profile.extra_tutor_instructions,
      tutorAvatarStyle: profile.avatar_style,
    });
    const bootstrap = await this.getBootstrapState();
    return {
      scenario,
      response: res.data,
      keyTier: res.keyTier,
      model: res.model,
      bootstrap,
    };
  }

  async sendScenarioRoleplayTurn(params: {
    scenarioId: string;
    history: ReadonlyArray<{ role: 'user' | 'bot'; text: string }>;
    turnNumber: number;
    text?: string;
    audio?: {
      base64: string;
      mimeType: SupportedAudioMimeType;
      durationMs: number;
    };
    awardXp?: boolean;
  }): Promise<{
    finalUserText: string;
    audioUnintelligible?: boolean;
    response: RoleplayTurnResponse;
    xpAwarded: number;
    keyTier: 'free' | 'paid';
    model: string;
    bootstrap: DesktopBootstrapState;
  }> {
    await this.initialize();
    const scenario =
      getRoleplayScenarioById(params.scenarioId) ??
      (await getCustomRoleplayById(this.db, params.scenarioId));
    if (!scenario) {
      throw new Error(
        `No existe el escenario de roleplay "${params.scenarioId}".`
      );
    }
    const profile = await getProfile(this.db);
    const gemini = this.createGemini(profile);
    const res = await gemini.sendScenarioRoleplayTurn({
      scenario,
      cefrLevel: profile.cefr_level,
      history: params.history,
      turnNumber: params.turnNumber,
      text: params.text,
      audio: params.audio,
      extraInstructions: profile.extra_tutor_instructions,
      tutorAvatarStyle: profile.avatar_style,
    });

    const isUnintelligible = isUnintelligibleAudioResponse({
      sentAudio: Boolean(params.audio),
      audioUnintelligible: res.data.audio_unintelligible,
      transcriptionUser: res.data.transcription_user,
    });

    const finalUserText = isUnintelligible
      ? NO_AUDIO_LABEL_ES
      : res.data.transcription_user.trim() ||
        params.text?.trim() ||
        '(Respuesta de voz)';

    let xpAwarded = 0;
    if (!isUnintelligible && res.data.mission_completed && params.awardXp !== false) {
      xpAwarded = scenario.xpReward;
      await addXpAndUpdateStreak(this.db, xpAwarded);
    }

    const bootstrap = await this.getBootstrapState();
    return {
      finalUserText,
      audioUnintelligible: isUnintelligible,
      response: res.data,
      xpAwarded,
      keyTier: res.keyTier,
      model: res.model,
      bootstrap,
    };
  }

  async explainUserAnswer(params: {
    userMessageEn: string;
    previousBotMessageEn?: string;
    contextLabel: string;
    existingCorrections?: readonly TutorCorrection[];
  }): Promise<{
    data: ExplainAnswerResponse;
    keyTier: 'free' | 'paid';
    model: string;
    bootstrap: DesktopBootstrapState;
  }> {
    await this.initialize();
    const profile = await getProfile(this.db);
    const gemini = this.createGemini(profile);
    const res = await gemini.explainUserAnswer({
      userMessageEn: params.userMessageEn,
      previousBotMessageEn: params.previousBotMessageEn,
      contextLabel: params.contextLabel,
      cefrLevel: profile.cefr_level,
      existingCorrections: params.existingCorrections,
    });
    const bootstrap = await this.getBootstrapState();
    return {
      data: res.data,
      keyTier: res.keyTier,
      model: res.model,
      bootstrap,
    };
  }

  async listRoleplaySessions(): Promise<SavedRoleplaySession[]> {
    await this.initialize();
    return listSavedRoleplaySessions(this.db);
  }

  async saveRoleplaySession(
    input: SaveRoleplaySessionInput
  ): Promise<SavedRoleplaySession> {
    await this.initialize();
    return saveRoleplaySession(this.db, input);
  }

  async deleteRoleplaySession(scenarioId: string): Promise<void> {
    await this.initialize();
    return deleteRoleplaySession(this.db, scenarioId);
  }

  async listStoryProgress(): Promise<StoryProgressRecord[]> {
    await this.initialize();
    return listStoryProgress(this.db);
  }

  async saveStoryProgress(
    input: SaveStoryProgressInput
  ): Promise<StoryProgressRecord> {
    await this.initialize();
    return saveStoryProgress(this.db, input);
  }

  async completeStory(params: {
    storyId: string;
    totalSteps: number;
    correctAnswers: number;
    totalQuestions: number;
    xpReward: number;
  }): Promise<{
    progress: StoryProgressRecord;
    xpAwarded: number;
    bootstrap: DesktopBootstrapState;
  }> {
    await this.initialize();
    const existing = await getStoryProgress(this.db, params.storyId);
    const shouldAward = !existing || existing.xpAwarded === 0;
    const xpAwarded = shouldAward ? Math.max(0, Math.round(params.xpReward)) : 0;
    if (xpAwarded > 0) {
      await addXpAndUpdateStreak(this.db, xpAwarded);
    }
    const progress = await saveStoryProgress(this.db, {
      storyId: params.storyId,
      currentStep: Math.max(0, params.totalSteps),
      completed: true,
      correctAnswers: params.correctAnswers,
      totalQuestions: params.totalQuestions,
      xpAwarded: existing && existing.xpAwarded > 0 ? existing.xpAwarded : xpAwarded,
    });
    const bootstrap = await this.getBootstrapState();
    return { progress, xpAwarded, bootstrap };
  }

  async deleteStoryProgress(storyId: string): Promise<void> {
    await this.initialize();
    return deleteStoryProgress(this.db, storyId);
  }

  async evaluateStoryReflection(params: {
    storyId: string;
    text?: string;
    audio?: {
      base64: string;
      mimeType: SupportedAudioMimeType;
      durationMs: number;
    };
  }) {
    await this.initialize();
    const story = getMiniStoryById(params.storyId);
    if (!story) {
      throw new Error(`No existe la historia "${params.storyId}".`);
    }
    const profile = await getProfile(this.db);
    const gemini = this.createGemini(profile);
    const res = await gemini.evaluateStoryReflection({
      story,
      cefrLevel: profile.cefr_level,
      text: params.text,
      audio: params.audio,
      extraInstructions: profile.extra_tutor_instructions,
      tutorAvatarStyle: profile.avatar_style,
    });
    const isUnintelligible = isUnintelligibleAudioResponse({
      sentAudio: Boolean(params.audio),
      audioUnintelligible: res.data.audio_unintelligible,
      transcriptionUser: res.data.transcription_user,
    });
    const finalUserText = isUnintelligible
      ? NO_AUDIO_LABEL_ES
      : res.data.transcription_user.trim() || params.text?.trim() || '(Audio)';
    const bootstrap = await this.getBootstrapState();
    return {
      finalUserText,
      audioUnintelligible: isUnintelligible,
      response: res.data,
      keyTier: res.keyTier,
      model: res.model,
      bootstrap,
    };
  }
}

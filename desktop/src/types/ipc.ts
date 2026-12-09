import type { DriveSyncStatus } from '../../../src/config/driveSyncStore';
import type { EnvStatus } from '../../../src/config/envCore';
import type { ProfileSettingsPatch } from '../../../src/db/repositories/profileRepo';
import type { MonthlyUsageSummary } from '../../../src/db/repositories/usageRepo';
import type { CustomRoleplayDraftInput } from '../../../src/domain/customRoleplay';
import type { DailyPlan } from '../../../src/domain/dailyPlanEngine';
import type { PlacementState } from '../../../src/domain/placementEngine';
import type { ApplyTurnProgressResult } from '../../../src/domain/progressionEngine';
import type { PronunciationExercise } from '../../../src/domain/pronunciationEngine';
import type {
  ExplainAnswerResponse,
  PlacementSpeakingEvalResponse,
  RephraseSimplerResponse,
  RoleplayMission,
  RoleplayTurnResponse,
  SessionChunkItem,
  ShadowingEvalResponse,
  ShadowingPhraseResponse,
  SpeakingHintResponse,
  StoryReflectionResponse,
  TutorCorrection,
  TutorTurnResponse,
} from '../../../src/domain/tutorSchemas';
import type {
  SavedRoleplaySession,
  SaveRoleplaySessionInput,
} from '../../../src/db/repositories/roleplaySessionRepo';
import type {
  SaveStoryProgressInput,
  StoryProgressRecord,
} from '../../../src/db/repositories/storyProgressRepo';
import type { RoleplayScenario } from '../../../src/domain/roleplayScenarios';
import type {
  ActionableSessionSummary,
  ApiKeyTier,
  BaseAccent,
  CEFRLevel,
  ChatHistoryDaySummary,
  ChatHistoryEntry,
  CurriculumStats,
  CurriculumUnit,
  MistakeRecord,
  PronunciationPracticeRecord,
  UserProfile,
} from '../../../src/domain/types';
import type { BackupTableCounts } from '../../../src/services/backupService';
import type {
  DriveSyncPingResult,
  DriveSyncPullResult,
  DriveSyncPushResult,
  DriveSyncRunResult,
} from '../../../src/services/driveSyncService';
import type { SupportedAudioMimeType } from '../../../src/services/promptBuilder';

export interface DesktopBootstrapState {
  profile: UserProfile;
  currentUnit: CurriculumUnit | null;
  stats: CurriculumStats;
  mistakeCounts: {
    total: number;
    active: number;
    due: number;
    resolved: number;
  };
  monthlyUsage: MonthlyUsageSummary;
  envStatus: EnvStatus;
  todayHistory: ChatHistoryEntry[];
  latestTodayChunks: SessionChunkItem[];
  dbPath: string;
  kokoroStatus: DesktopKokoroStatus;
  driveSyncStatus: DriveSyncStatus;
  dailyPlan: DailyPlan;
}

export interface DesktopSessionOpenResult {
  sessionUid: string;
  unit: CurriculumUnit;
  response: TutorTurnResponse;
  historyEntry: ChatHistoryEntry;
  keyTier: ApiKeyTier;
  model: string;
  bootstrap: DesktopBootstrapState;
}

export interface DesktopDrillStartResult {
  sessionUid: string;
  mistake: MistakeRecord;
  response: TutorTurnResponse;
  historyEntry: ChatHistoryEntry;
  bootstrap: DesktopBootstrapState;
}

export interface DesktopSendTurnParams {
  sessionUid: string;
  unitId: string;
  text?: string;
  audio?: {
    base64: string;
    mimeType: SupportedAudioMimeType;
    durationMs: number;
  };
  activeSessionChunks?: readonly SessionChunkItem[];
  usedChunks?: readonly string[];
  roleplayTurn?: number;
  drillMistakeId?: number | null;
  drillTurn?: number;
  isReviewMode?: boolean;
  reviewTurn?: number;
  turnNumberInSession: number;
}

export interface DesktopSendTurnResult {
  finalUserText: string;
  audioUnintelligible?: boolean;
  response: TutorTurnResponse;
  userHistoryEntry: ChatHistoryEntry | null;
  tutorHistoryEntry: ChatHistoryEntry | null;
  updatedUsedChunks: string[];
  newlyMatchedChunks: string[];
  newlyResolvedMistakeIds: number[];
  drillPassed: boolean;
  progressOutcome: ApplyTurnProgressResult;
  roleplayMission: RoleplayMission | null;
  keyTier: ApiKeyTier;
  model: string;
  bootstrap: DesktopBootstrapState;
}

export interface DesktopTtsSynthesizeResult {
  audioBase64: string;
  mimeType: 'audio/wav';
  cached: boolean;
  keyTier: ApiKeyTier | 'cache';
  voiceUsed: string;
  bootstrap: DesktopBootstrapState;
}

export interface DesktopKokoroVoiceOption {
  id: string;
  label: string;
  accent: BaseAccent;
  gender: 'F' | 'M';
  note: string;
}

export interface DesktopKokoroStatus {
  available: boolean;
  installDir: string;
  pythonPath: string;
  modelPath: string;
  voicesPath: string;
  workerPath: string;
  voices: DesktopKokoroVoiceOption[];
  reason?: string;
}

export interface DesktopKokoroSynthesizeResult {
  audioBase64: string;
  mimeType: 'audio/wav';
  cached: boolean;
  voiceUsed: string;
  elapsedMs: number;
}

export interface DesktopTutorApi {
  getBootstrap(): Promise<DesktopBootstrapState>;
  saveApiKeys(input: {
    freeKey?: string | null;
    paidKey?: string | null;
  }): Promise<DesktopBootstrapState>;
  clearApiKeys(): Promise<DesktopBootstrapState>;
  updateProfile(patch: ProfileSettingsPatch): Promise<DesktopBootstrapState>;
  evaluatePlacementSpeaking(params: {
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
  }>;
  startTutorSession(params?: {
    reviewUnitId?: string | null;
  }): Promise<DesktopSessionOpenResult>;
  startMistakeDrill(mistakeId: number): Promise<DesktopDrillStartResult>;
  sendTutorTurn(params: DesktopSendTurnParams): Promise<DesktopSendTurnResult>;
  rephraseSimpler(params: {
    sessionUid: string;
    unitId: string;
    lastTutorMessageEn: string;
  }): Promise<{
    data: RephraseSimplerResponse;
    historyEntry: ChatHistoryEntry;
    bootstrap: DesktopBootstrapState;
  }>;
  generateSpeakingHint(params: {
    unitId: string;
    lastTutorMessageEn: string;
  }): Promise<{
    data: SpeakingHintResponse;
    bootstrap: DesktopBootstrapState;
  }>;
  generateShadowingPhrase(params: {
    unitId: string;
  }): Promise<{
    data: ShadowingPhraseResponse;
    bootstrap: DesktopBootstrapState;
  }>;
  evaluateShadowingAttempt(params: {
    unitId: string;
    targetPhrase: string;
    text?: string;
    audio?: {
      base64: string;
      mimeType: SupportedAudioMimeType;
      durationMs: number;
    };
  }): Promise<{
    data: ShadowingEvalResponse;
    bootstrap: DesktopBootstrapState;
  }>;
  summarizeSession(params: {
    sessionUid: string;
    unitId: string | null;
    startedAtMs: number;
  }): Promise<{
    summarized: boolean;
    summaryText: string | null;
    actionable: ActionableSessionSummary | null;
    newSessionUid: string;
    bootstrap: DesktopBootstrapState;
  }>;
  saveLocalSessionSummary(params: {
    sessionUid: string;
    unitId: string | null;
    startedAtMs: number;
  }): Promise<{
    summarized: boolean;
    summaryText: string | null;
    actionable: ActionableSessionSummary | null;
    newSessionUid: string;
    bootstrap: DesktopBootstrapState;
  }>;
  toggleDailyPlanStep(params: {
    dayKey: string;
    stepId: string;
  }): Promise<DesktopBootstrapState>;
  listPronunciationData(): Promise<{
    exercises: PronunciationExercise[];
    recentLogs: PronunciationPracticeRecord[];
  }>;
  recordPronunciationPractice(params: {
    mistakeId?: number | null;
    unitId?: string | null;
    targetText: string;
    patternLabelEs: string;
    passed: boolean;
    usedAiEval: boolean;
    feedbackEs?: string | null;
  }): Promise<{
    record: PronunciationPracticeRecord;
    srsResolved: boolean;
    bootstrap: DesktopBootstrapState;
  }>;
  evaluatePronunciationAudio(params: {
    unitId?: string | null;
    targetText: string;
    patternFocusEs?: string;
    text?: string;
    audio?: {
      base64: string;
      mimeType: SupportedAudioMimeType;
      durationMs: number;
    };
  }): Promise<{
    data: ShadowingEvalResponse;
    bootstrap: DesktopBootstrapState;
  }>;
  listCustomRoleplays(): Promise<RoleplayScenario[]>;
  createCustomRoleplay(draft: CustomRoleplayDraftInput): Promise<{
    scenario: RoleplayScenario;
    bootstrap: DesktopBootstrapState;
  }>;
  deleteCustomRoleplay(scenarioId: string): Promise<DesktopBootstrapState>;
  synthesizeGeminiTts(params: {
    text: string;
    voiceName?: string;
    baseAccent?: BaseAccent;
  }): Promise<DesktopTtsSynthesizeResult>;
  getKokoroStatus(): Promise<DesktopKokoroStatus>;
  synthesizeKokoroTts(params: {
    text: string;
    voiceId?: string | null;
    baseAccent?: BaseAccent;
  }): Promise<DesktopKokoroSynthesizeResult>;
  listUnits(): Promise<CurriculumUnit[]>;
  listMistakes(): Promise<MistakeRecord[]>;
  listHistoryDays(): Promise<ChatHistoryDaySummary[]>;
  getHistoryByDay(dayKey: string): Promise<ChatHistoryEntry[]>;
  exportBackupJson(): Promise<{ json: string; counts: BackupTableCounts }>;
  importBackupJson(rawJson: string): Promise<{
    counts: BackupTableCounts;
    bootstrap: DesktopBootstrapState;
  }>;
  saveBackupWithDialog(): Promise<{
    canceled: boolean;
    filePath?: string;
    counts?: BackupTableCounts;
  }>;
  importBackupWithDialog(): Promise<{
    canceled: boolean;
    counts?: BackupTableCounts;
    bootstrap?: DesktopBootstrapState;
  }>;
  saveDriveSyncConfig(input: {
    endpointUrl?: string | null;
    secretToken?: string | null;
    autoSync?: boolean;
  }): Promise<DesktopBootstrapState>;
  clearDriveSyncConfig(): Promise<DesktopBootstrapState>;
  testDriveSyncConnection(): Promise<DriveSyncPingResult>;
  syncDriveNow(): Promise<{
    result: DriveSyncRunResult;
    bootstrap: DesktopBootstrapState;
  }>;
  pushDriveBackup(): Promise<{
    result: DriveSyncPushResult;
    bootstrap: DesktopBootstrapState;
  }>;
  pullDriveBackup(): Promise<{
    result: DriveSyncPullResult;
    bootstrap: DesktopBootstrapState;
  }>;
  getDriveSyncScriptSource(): Promise<string>;
  openExternalUrl(url: string): Promise<void>;
  writeClipboardText(text: string): Promise<void>;
  startScenarioRoleplay(scenarioId: string): Promise<{
    scenario: RoleplayScenario;
    response: RoleplayTurnResponse;
    keyTier: ApiKeyTier;
    model: string;
    bootstrap: DesktopBootstrapState;
  }>;
  sendScenarioRoleplayTurn(params: {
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
    keyTier: ApiKeyTier;
    model: string;
    bootstrap: DesktopBootstrapState;
  }>;
  explainUserAnswer(params: {
    userMessageEn: string;
    previousBotMessageEn?: string;
    contextLabel: string;
    existingCorrections?: readonly TutorCorrection[];
  }): Promise<{
    data: ExplainAnswerResponse;
    keyTier: ApiKeyTier;
    model: string;
    bootstrap: DesktopBootstrapState;
  }>;
  listRoleplaySessions(): Promise<SavedRoleplaySession[]>;
  saveRoleplaySession(
    input: SaveRoleplaySessionInput
  ): Promise<SavedRoleplaySession>;
  deleteRoleplaySession(scenarioId: string): Promise<void>;
  listStoryProgress(): Promise<StoryProgressRecord[]>;
  saveStoryProgress(
    input: SaveStoryProgressInput
  ): Promise<StoryProgressRecord>;
  completeStory(params: {
    storyId: string;
    totalSteps: number;
    correctAnswers: number;
    totalQuestions: number;
    xpReward: number;
  }): Promise<{
    progress: StoryProgressRecord;
    xpAwarded: number;
    bootstrap: DesktopBootstrapState;
  }>;
  deleteStoryProgress(storyId: string): Promise<void>;
  evaluateStoryReflection(params: {
    storyId: string;
    text?: string;
    audio?: {
      base64: string;
      mimeType: SupportedAudioMimeType;
      durationMs: number;
    };
  }): Promise<{
    finalUserText: string;
    audioUnintelligible?: boolean;
    response: StoryReflectionResponse;
    keyTier: ApiKeyTier;
    model: string;
    bootstrap: DesktopBootstrapState;
  }>;
}

declare global {
  interface Window {
    tutorApi: DesktopTutorApi;
  }
}

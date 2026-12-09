import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopTutorApi } from '../src/types/ipc';

const api: DesktopTutorApi = {
  getBootstrap: () => ipcRenderer.invoke('tutor:getBootstrap'),
  saveApiKeys: (input) => ipcRenderer.invoke('tutor:saveApiKeys', input),
  clearApiKeys: () => ipcRenderer.invoke('tutor:clearApiKeys'),
  updateProfile: (patch) => ipcRenderer.invoke('tutor:updateProfile', patch),
  evaluatePlacementSpeaking: (params) =>
    ipcRenderer.invoke('tutor:evaluatePlacementSpeaking', params),
  startTutorSession: (params) =>
    ipcRenderer.invoke('tutor:startTutorSession', params),
  startMistakeDrill: (mistakeId) =>
    ipcRenderer.invoke('tutor:startMistakeDrill', mistakeId),
  sendTutorTurn: (params) => ipcRenderer.invoke('tutor:sendTutorTurn', params),
  rephraseSimpler: (params) =>
    ipcRenderer.invoke('tutor:rephraseSimpler', params),
  generateSpeakingHint: (params) =>
    ipcRenderer.invoke('tutor:generateSpeakingHint', params),
  generateShadowingPhrase: (params) =>
    ipcRenderer.invoke('tutor:generateShadowingPhrase', params),
  evaluateShadowingAttempt: (params) =>
    ipcRenderer.invoke('tutor:evaluateShadowingAttempt', params),
  summarizeSession: (params) =>
    ipcRenderer.invoke('tutor:summarizeSession', params),
  saveLocalSessionSummary: (params) =>
    ipcRenderer.invoke('tutor:saveLocalSessionSummary', params),
  toggleDailyPlanStep: (params) =>
    ipcRenderer.invoke('tutor:toggleDailyPlanStep', params),
  listPronunciationData: () =>
    ipcRenderer.invoke('tutor:listPronunciationData'),
  recordPronunciationPractice: (params) =>
    ipcRenderer.invoke('tutor:recordPronunciationPractice', params),
  evaluatePronunciationAudio: (params) =>
    ipcRenderer.invoke('tutor:evaluatePronunciationAudio', params),
  listCustomRoleplays: () => ipcRenderer.invoke('tutor:listCustomRoleplays'),
  createCustomRoleplay: (draft) =>
    ipcRenderer.invoke('tutor:createCustomRoleplay', draft),
  deleteCustomRoleplay: (scenarioId) =>
    ipcRenderer.invoke('tutor:deleteCustomRoleplay', scenarioId),
  synthesizeGeminiTts: (params) =>
    ipcRenderer.invoke('tutor:synthesizeGeminiTts', params),
  getKokoroStatus: () => ipcRenderer.invoke('tutor:getKokoroStatus'),
  synthesizeKokoroTts: (params) =>
    ipcRenderer.invoke('tutor:synthesizeKokoroTts', params),
  listUnits: () => ipcRenderer.invoke('tutor:listUnits'),
  listMistakes: () => ipcRenderer.invoke('tutor:listMistakes'),
  listHistoryDays: () => ipcRenderer.invoke('tutor:listHistoryDays'),
  getHistoryByDay: (dayKey) =>
    ipcRenderer.invoke('tutor:getHistoryByDay', dayKey),
  exportBackupJson: () => ipcRenderer.invoke('tutor:exportBackupJson'),
  importBackupJson: (rawJson) =>
    ipcRenderer.invoke('tutor:importBackupJson', rawJson),
  saveBackupWithDialog: () => ipcRenderer.invoke('tutor:saveBackupWithDialog'),
  importBackupWithDialog: () =>
    ipcRenderer.invoke('tutor:importBackupWithDialog'),
  saveDriveSyncConfig: (input) =>
    ipcRenderer.invoke('tutor:saveDriveSyncConfig', input),
  clearDriveSyncConfig: () => ipcRenderer.invoke('tutor:clearDriveSyncConfig'),
  testDriveSyncConnection: () =>
    ipcRenderer.invoke('tutor:testDriveSyncConnection'),
  syncDriveNow: () => ipcRenderer.invoke('tutor:syncDriveNow'),
  pushDriveBackup: () => ipcRenderer.invoke('tutor:pushDriveBackup'),
  pullDriveBackup: () => ipcRenderer.invoke('tutor:pullDriveBackup'),
  getDriveSyncScriptSource: () =>
    ipcRenderer.invoke('tutor:getDriveSyncScriptSource'),
  openExternalUrl: (url) => ipcRenderer.invoke('tutor:openExternalUrl', url),
  writeClipboardText: (text) =>
    ipcRenderer.invoke('tutor:writeClipboardText', text),
  startScenarioRoleplay: (scenarioId) =>
    ipcRenderer.invoke('tutor:startScenarioRoleplay', scenarioId),
  sendScenarioRoleplayTurn: (params) =>
    ipcRenderer.invoke('tutor:sendScenarioRoleplayTurn', params),
  explainUserAnswer: (params) =>
    ipcRenderer.invoke('tutor:explainUserAnswer', params),
  listRoleplaySessions: () => ipcRenderer.invoke('tutor:listRoleplaySessions'),
  saveRoleplaySession: (input) =>
    ipcRenderer.invoke('tutor:saveRoleplaySession', input),
  deleteRoleplaySession: (scenarioId) =>
    ipcRenderer.invoke('tutor:deleteRoleplaySession', scenarioId),
  listStoryProgress: () => ipcRenderer.invoke('tutor:listStoryProgress'),
  saveStoryProgress: (input) =>
    ipcRenderer.invoke('tutor:saveStoryProgress', input),
  completeStory: (params) => ipcRenderer.invoke('tutor:completeStory', params),
  deleteStoryProgress: (storyId) =>
    ipcRenderer.invoke('tutor:deleteStoryProgress', storyId),
  evaluateStoryReflection: (params) =>
    ipcRenderer.invoke('tutor:evaluateStoryReflection', params),
};

contextBridge.exposeInMainWorld('tutorApi', api);

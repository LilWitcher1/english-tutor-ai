import type { VocabHighlightItem } from './interactiveText';
import type { RoleplayAvatarAppearance } from './roleplayScenarios';
import type { BaseAccent, CEFRLevel, TutorEmotion } from './types';

export type StoryCategory = 'Cotidiano' | 'Viajes' | 'Social' | 'Trabajo';

export const STORY_CATEGORIES: readonly StoryCategory[] = [
  'Cotidiano',
  'Viajes',
  'Social',
  'Trabajo',
] as const;

export interface StoryCharacter {
  id: string;
  name: string;
  roleTitleEs: string;
  accent: BaseAccent;
  kokoroVoiceId: string;
  geminiVoice: string;
  gender: 'F' | 'M';
  pitch: number;
  avatar: RoleplayAvatarAppearance;
}

export interface StoryLineStep {
  kind: 'line';
  id: string;
  speakerId: string; // 'narrator' or character.id
  mood?: TutorEmotion;
  textEn: string;
  textEs: string;
  vocabHighlights?: readonly VocabHighlightItem[];
}

export interface StoryQuizStep {
  kind: 'quiz';
  id: string;
  quizType: 'comprehension' | 'fill_line' | 'listening_pick';
  promptEs: string;
  audioLineEn?: string;
  displayMaskedEn?: string;
  speakerId?: string;
  options: readonly string[];
  correctIndex: number;
  feedbackEs: string;
}

export type StoryStep = StoryLineStep | StoryQuizStep;

export interface StoryMatchPair {
  id: string;
  en: string;
  es: string;
}

export interface MiniStory {
  id: string;
  category: StoryCategory;
  cefrLevel: CEFRLevel;
  titleEn: string;
  titleEs: string;
  teaserEs: string;
  estimatedMinutes: number;
  xpReward: number;
  coverCharacterId: string;
  characters: readonly StoryCharacter[];
  narratorAccent: BaseAccent;
  steps: readonly StoryStep[];
  matchPairs: readonly StoryMatchPair[];
  shadowingLineEn: string;
  shadowingLineEs: string;
  shadowingSpeakerId: string;
  reflectionPromptEn: string;
  reflectionPromptEs: string;
  curiousFactEs?: string;
}

export interface StorySpeakerVoice {
  name: string;
  accent: BaseAccent;
  kokoroVoiceId: string;
  geminiVoice: string;
  gender: 'F' | 'M';
  pitch: number;
}

export function getStorySpeakerVoice(
  story: MiniStory,
  speakerId: string
): StorySpeakerVoice {
  if (speakerId !== 'narrator') {
    const found = story.characters.find((c) => c.id === speakerId);
    if (found) {
      return {
        name: found.name,
        accent: found.accent,
        kokoroVoiceId: found.kokoroVoiceId,
        geminiVoice: found.geminiVoice,
        gender: found.gender,
        pitch: found.pitch,
      };
    }
  }

  if (story.narratorAccent === 'en-GB') {
    return {
      name: 'Narrador',
      accent: 'en-GB',
      kokoroVoiceId: 'kokoro:bm_george',
      geminiVoice: 'Charon',
      gender: 'M',
      pitch: 0.96,
    };
  }

  return {
    name: 'Narradora',
    accent: 'en-US',
    kokoroVoiceId: 'kokoro:af_heart',
    geminiVoice: 'Aoede',
    gender: 'F',
    pitch: 1.0,
  };
}

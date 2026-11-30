import type {
  AvatarState,
  AvatarStyle,
  TutorEmotion,
} from './types';

export interface AvatarStyleOption {
  id: AvatarStyle;
  name: string;
  taglineEs: string;
  primaryColor: string;
  secondaryColor: string;
  skinTone: string;
  hairColor: string;
  isBot?: boolean;
}

export const AVATAR_STYLE_OPTIONS: readonly AvatarStyleOption[] = [
  {
    id: 'alex',
    name: 'Alex',
    taglineEs: 'Coach moderno · Cercano y con humor ligero',
    primaryColor: '#38BDF8',
    secondaryColor: '#0284C7',
    skinTone: '#F6C8A5',
    hairColor: '#1E293B',
  },
  {
    id: 'maya',
    name: 'Maya',
    taglineEs: 'Mentora cálida · Expresiva y paciente',
    primaryColor: '#F59E0B',
    secondaryColor: '#D97706',
    skinTone: '#E8B288',
    hairColor: '#3B2314',
  },
  {
    id: 'nova',
    name: 'Nova',
    taglineEs: 'Compañero IA · Visor luminoso expresivo',
    primaryColor: '#22C55E',
    secondaryColor: '#38BDF8',
    skinTone: '#1E293B',
    hairColor: '#0F172A',
    isBot: true,
  },
] as const;

export const EMOTION_LABELS_ES: Record<TutorEmotion, string> = {
  neutral: 'Atento',
  happy: 'Alegre',
  playful: 'Broma / Guiño',
  laughing: 'Riendo',
  encouraging: 'Animando',
  proud: 'Orgulloso',
  surprised: 'Sorprendido',
  thinking: 'Pensando',
};

export const AVATAR_STATE_LABELS_ES: Record<AvatarState, string> = {
  idle: 'Listo para conversar',
  listening: 'Escuchándote...',
  thinking: 'Pensando respuesta...',
  speaking: 'Hablando en inglés',
};

export type EyeShape = 'open' | 'closed' | 'wink' | 'happyArc' | 'wide';
export type MouthShape =
  | 'flat'
  | 'gentleSmile'
  | 'bigSmile'
  | 'laughOpen'
  | 'surprisedO'
  | 'smirk'
  | 'speakSmall'
  | 'speakMedium'
  | 'speakWide';

export interface AvatarExpressionGeometry {
  leftEye: EyeShape;
  rightEye: EyeShape;
  leftBrowOffset: number;
  rightBrowOffset: number;
  browTilt: number;
  mouthShape: MouthShape;
  blushOpacity: number;
  sparkleVisible: boolean;
  thoughtDotsVisible: boolean;
  ringColor: string;
}

export function getAvatarStyleMeta(style: AvatarStyle): AvatarStyleOption {
  return (
    AVATAR_STYLE_OPTIONS.find((item) => item.id === style) ??
    AVATAR_STYLE_OPTIONS[0]
  );
}

export function resolveAvatarState(flags: {
  isRecording: boolean;
  isThinking: boolean;
  isSpeaking: boolean;
}): AvatarState {
  if (flags.isRecording) return 'listening';
  if (flags.isThinking) return 'thinking';
  if (flags.isSpeaking) return 'speaking';
  return 'idle';
}

export function getExpressionGeometry(
  state: AvatarState,
  emotion: TutorEmotion,
  isBlinking: boolean,
  mouthPhase: number
): AvatarExpressionGeometry {
  let leftEye: EyeShape = 'open';
  let rightEye: EyeShape = 'open';
  let leftBrowOffset = 0;
  let rightBrowOffset = 0;
  let browTilt = 0;
  let mouthShape: MouthShape = 'gentleSmile';
  let blushOpacity = 0;
  let sparkleVisible = false;
  let thoughtDotsVisible = false;
  let ringColor = '#38BDF8';

  switch (emotion) {
    case 'neutral':
      mouthShape = 'gentleSmile';
      break;
    case 'happy':
      mouthShape = 'bigSmile';
      blushOpacity = 0.25;
      ringColor = '#22C55E';
      break;
    case 'playful':
      rightEye = 'wink';
      leftBrowOffset = -1.5;
      rightBrowOffset = 1;
      browTilt = 5;
      mouthShape = 'smirk';
      blushOpacity = 0.22;
      ringColor = '#F59E0B';
      break;
    case 'laughing':
      leftEye = 'happyArc';
      rightEye = 'happyArc';
      leftBrowOffset = -2.5;
      rightBrowOffset = -2.5;
      mouthShape = 'laughOpen';
      blushOpacity = 0.42;
      sparkleVisible = true;
      ringColor = '#F59E0B';
      break;
    case 'encouraging':
      leftBrowOffset = -1.5;
      rightBrowOffset = -1.5;
      mouthShape = 'bigSmile';
      blushOpacity = 0.3;
      ringColor = '#38BDF8';
      break;
    case 'proud':
      leftEye = 'happyArc';
      rightEye = 'happyArc';
      mouthShape = 'bigSmile';
      blushOpacity = 0.35;
      sparkleVisible = true;
      ringColor = '#22C55E';
      break;
    case 'surprised':
      leftEye = 'wide';
      rightEye = 'wide';
      leftBrowOffset = -4;
      rightBrowOffset = -4;
      mouthShape = 'surprisedO';
      ringColor = '#F59E0B';
      break;
    case 'thinking':
      leftBrowOffset = -2.5;
      rightBrowOffset = 1;
      browTilt = -6;
      mouthShape = 'flat';
      thoughtDotsVisible = true;
      ringColor = '#38BDF8';
      break;
  }

  // Live state overrides
  if (state === 'listening') {
    leftEye = 'wide';
    rightEye = 'wide';
    leftBrowOffset = -2;
    rightBrowOffset = -2;
    mouthShape = 'gentleSmile';
    sparkleVisible = false;
    thoughtDotsVisible = false;
    ringColor = '#EF4444';
  } else if (state === 'thinking') {
    leftBrowOffset = -2.5;
    rightBrowOffset = 1.2;
    browTilt = -7;
    mouthShape = 'flat';
    thoughtDotsVisible = true;
    ringColor = '#F59E0B';
  } else if (state === 'speaking') {
    const phase = Math.abs(Math.round(mouthPhase)) % 4;
    if (phase === 0) {
      mouthShape = emotion === 'laughing' ? 'laughOpen' : 'speakSmall';
    } else if (phase === 1) {
      mouthShape = 'speakMedium';
    } else if (phase === 2) {
      mouthShape = emotion === 'laughing' || emotion === 'happy' ? 'speakWide' : 'speakMedium';
    } else {
      mouthShape = 'speakSmall';
    }
    ringColor = '#22C55E';
  }

  if (isBlinking) {
    if (leftEye === 'open' || leftEye === 'wide') {
      leftEye = 'closed';
    }
    if (rightEye === 'open' || rightEye === 'wide') {
      rightEye = 'closed';
    }
  }

  return {
    leftEye,
    rightEye,
    leftBrowOffset,
    rightBrowOffset,
    browTilt,
    mouthShape,
    blushOpacity,
    sparkleVisible,
    thoughtDotsVisible,
    ringColor,
  };
}

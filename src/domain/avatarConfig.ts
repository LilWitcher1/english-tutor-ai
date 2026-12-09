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
    taglineEs: 'Coach cercano · Diseño 3D Stitch',
    primaryColor: '#7E22CE',
    secondaryColor: '#6CF8BB',
    skinTone: '#F6C8A5',
    hairColor: '#1E293B',
  },
  {
    id: 'maya',
    name: 'Maya',
    taglineEs: 'Mentora cálida · Expresiva y paciente',
    primaryColor: '#7E22CE',
    secondaryColor: '#FFB877',
    skinTone: '#E8B288',
    hairColor: '#3B2314',
  },
  {
    id: 'nova',
    name: 'Nova',
    taglineEs: 'Compañero IA · Visor menta luminoso',
    primaryColor: '#7E22CE',
    secondaryColor: '#4EDEA3',
    skinTone: '#191C1E',
    hairColor: '#0B0F10',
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

/** Returns the names of all other avatars so prompts can forbid identity mix-ups. */
export function getOtherAvatarNames(style: AvatarStyle): string[] {
  return AVATAR_STYLE_OPTIONS.filter((item) => item.id !== style).map(
    (item) => item.name
  );
}

/** Returns a concise Spanish persona/gender cue matching the selected avatar miniature. */
export function getAvatarVoicePersonaCueEs(style: AvatarStyle): string {
  switch (style) {
    case 'maya':
      return 'femenino, cálida, expresiva y paciente';
    case 'nova':
      return 'compañero IA neutro, expresivo y cercano';
    case 'alex':
    default:
      return 'masculino/neutro, cercano y con humor ligero';
  }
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
  let ringColor = '#7E22CE';

  switch (emotion) {
    case 'neutral':
      mouthShape = 'gentleSmile';
      ringColor = '#DDB8FF';
      break;
    case 'happy':
      mouthShape = 'bigSmile';
      blushOpacity = 0.25;
      ringColor = '#4EDEA3';
      break;
    case 'playful':
      rightEye = 'wink';
      leftBrowOffset = -1.5;
      rightBrowOffset = 1;
      browTilt = 5;
      mouthShape = 'smirk';
      blushOpacity = 0.22;
      ringColor = '#FFB877';
      break;
    case 'laughing':
      leftEye = 'happyArc';
      rightEye = 'happyArc';
      leftBrowOffset = -2.5;
      rightBrowOffset = -2.5;
      mouthShape = 'laughOpen';
      blushOpacity = 0.42;
      sparkleVisible = true;
      ringColor = '#FFB877';
      break;
    case 'encouraging':
      leftBrowOffset = -1.5;
      rightBrowOffset = -1.5;
      mouthShape = 'bigSmile';
      blushOpacity = 0.3;
      ringColor = '#7E22CE';
      break;
    case 'proud':
      leftEye = 'happyArc';
      rightEye = 'happyArc';
      mouthShape = 'bigSmile';
      blushOpacity = 0.35;
      sparkleVisible = true;
      ringColor = '#4EDEA3';
      break;
    case 'surprised':
      leftEye = 'wide';
      rightEye = 'wide';
      leftBrowOffset = -4;
      rightBrowOffset = -4;
      mouthShape = 'surprisedO';
      ringColor = '#FFB877';
      break;
    case 'thinking':
      leftBrowOffset = -2.5;
      rightBrowOffset = 1;
      browTilt = -6;
      mouthShape = 'flat';
      thoughtDotsVisible = true;
      ringColor = '#DDB8FF';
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
    ringColor = '#FB7185';
  } else if (state === 'thinking') {
    leftBrowOffset = -2.5;
    rightBrowOffset = 1.2;
    browTilt = -7;
    mouthShape = 'flat';
    thoughtDotsVisible = true;
    ringColor = '#FFB877';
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
    ringColor = '#4EDEA3';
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

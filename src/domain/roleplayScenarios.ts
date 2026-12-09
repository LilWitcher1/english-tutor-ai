import type { BaseAccent, CEFRLevel } from './types';

export type RoleplayCategory = 'Cotidiano' | 'Viajes' | 'Social' | 'Trabajo';

export interface RoleplayAvatarAppearance {
  bgColor: string;
  accentColor: string;
  skinColor: string;
  hairColor: string;
  shirtColor: string;
  hairStyle: 'short' | 'bob' | 'curly' | 'bun' | 'parted' | 'spiky';
  accessory?: 'glasses' | 'apron' | 'headset' | 'beret' | 'tie' | 'stethoscope';
}

export interface RoleplayCharacter {
  id: string;
  name: string;
  roleTitleEs: string;
  taglineEs: string;
  humorStyleEs: string;
  accent: BaseAccent;
  kokoroVoiceId: string;
  geminiVoice: string;
  gender: 'F' | 'M';
  pitch: number;
  personalityPromptEn: string;
  avatar: RoleplayAvatarAppearance;
}

export interface RoleplayKeyVocab {
  word: string;
  translationEs: string;
}

export interface RoleplayScenario {
  id: string;
  category: RoleplayCategory;
  cefrHint: CEFRLevel;
  titleEs: string;
  subtitleEs: string;
  userGoalEs: string;
  openingContextEn: string;
  xpReward: number;
  maxTurns: number;
  character: RoleplayCharacter;
  keyVocab: readonly RoleplayKeyVocab[];
  isCustom?: boolean;
  createdAt?: string;
}

export const ROLEPLAY_CATEGORIES: readonly RoleplayCategory[] = [
  'Cotidiano',
  'Viajes',
  'Social',
  'Trabajo',
] as const;

export const ROLEPLAY_SCENARIOS: readonly RoleplayScenario[] = [
  {
    id: 'coffee_shop',
    category: 'Cotidiano',
    cefrHint: 'A2',
    titleEs: 'Un café con mucha actitud',
    subtitleEs: 'Pide algo personalizado mientras Sam improvisa nombres raros para tu vaso.',
    userGoalEs: 'Pide una bebida personalizada, pregunta por un snack sin azúcar y aclara cómo se escribe tu nombre.',
    openingContextEn:
      'A busy neighborhood coffee shop in Seattle on a rainy Monday morning. You are standing at the counter.',
    xpReward: 25,
    maxTurns: 6,
    character: {
      id: 'sam',
      name: 'Sam',
      roleTitleEs: 'Barista bromista',
      taglineEs: 'Cero estrés, ama hacer juegos de palabras con la cafeína.',
      humorStyleEs: 'Chistes suaves, bromas con nombres en vasos y energía amigable.',
      accent: 'en-US',
      kokoroVoiceId: 'kokoro:am_michael',
      geminiVoice: 'Puck',
      gender: 'M',
      pitch: 1.0,
      personalityPromptEn:
        'You are Sam, an upbeat, chill Seattle barista who drinks way too much espresso. You joke lightly about Mondays, misspellings on coffee cups, and overcomplicated oat-milk orders, while still being genuinely warm and helpful.',
      avatar: {
        bgColor: '#1E293B',
        accentColor: '#F59E0B',
        skinColor: '#F1C27D',
        hairColor: '#3B2F2F',
        shirtColor: '#10B981',
        hairStyle: 'spiky',
        accessory: 'apron',
      },
    },
    keyVocab: [
      { word: 'oat milk', translationEs: 'leche de avena' },
      { word: 'for here or to go', translationEs: 'para tomar aquí o para llevar' },
      { word: 'iced latte', translationEs: 'latte con hielo' },
      { word: 'sugar-free', translationEs: 'sin azúcar' },
      { word: 'decaf', translationEs: 'descafeinado' },
      { word: 'receipt', translationEs: 'ticket / recibo' },
    ],
  },
  {
    id: 'flea_market',
    category: 'Cotidiano',
    cefrHint: 'B1',
    titleEs: 'Regateo en el mercadillo',
    subtitleEs: 'Lin intenta venderte una lámpara "retro" carísima y no se deja convencer fácil.',
    userGoalEs: 'Pregunta por el precio, negocia una rebaja convincente y cierra un trato justo.',
    openingContextEn:
      'An outdoor Brooklyn flea market stall full of vintage jackets, vinyl records, and questionable antiques.',
    xpReward: 25,
    maxTurns: 6,
    character: {
      id: 'lin',
      name: 'Lin',
      roleTitleEs: 'Vendedora vintage ingeniosa',
      taglineEs: 'Sarcasmo simpático, experta en defender sus precios.',
      humorStyleEs: 'Irónica, rápida con las réplicas y divertida si sabes regatear.',
      accent: 'en-US',
      kokoroVoiceId: 'kokoro:af_bella',
      geminiVoice: 'Zephyr',
      gender: 'F',
      pitch: 1.05,
      personalityPromptEn:
        'You are Lin, a sharp-witted, playful Brooklyn vintage vendor. You tease buyers gently when they lowball you ("That hurts my vintage soul!"), defend your treasures with comedic exaggeration, and slowly soften if they give a clever or funny reason.',
      avatar: {
        bgColor: '#251E3E',
        accentColor: '#38BDF8',
        skinColor: '#F6D5B0',
        hairColor: '#1E1B18',
        shirtColor: '#D97706',
        hairStyle: 'bob',
        accessory: 'beret',
      },
    },
    keyVocab: [
      { word: 'bargain', translationEs: 'ganga / chollo' },
      { word: 'cut me a deal', translationEs: 'hacerme una rebaja' },
      { word: 'vintage', translationEs: 'clásico / retro' },
      { word: 'worth', translationEs: 'valer' },
      { word: 'cash', translationEs: 'efectivo' },
      { word: 'final offer', translationEs: 'última oferta' },
    ],
  },
  {
    id: 'airport_checkin',
    category: 'Viajes',
    cefrHint: 'A2',
    titleEs: 'Maleta pasada de peso',
    subtitleEs: 'Tu maleta pesa 4 kilos extra y Chloe observa tus botas gigantes.',
    userGoalEs: 'Explica tu situación, pide cambiar de asiento a ventanilla y resuelve el sobrepeso.',
    openingContextEn:
      'Terminal 5 check-in counter at London Heathrow before a long-haul flight.',
    xpReward: 25,
    maxTurns: 6,
    character: {
      id: 'chloe',
      name: 'Chloe',
      roleTitleEs: 'Agente de aerolínea con humor seco',
      taglineEs: 'Británica práctica, medio seria medio bromista.',
      humorStyleEs: 'Humor seco británico y comentarios ingeniosos sobre el equipaje.',
      accent: 'en-GB',
      kokoroVoiceId: 'kokoro:bf_emma',
      geminiVoice: 'Kore',
      gender: 'F',
      pitch: 1.0,
      personalityPromptEn:
        'You are Chloe, a London Heathrow check-in agent with classic dry British wit. You stay polite and helpful while gently teasing travelers who clearly packed bricks in their carry-on.',
      avatar: {
        bgColor: '#172554',
        accentColor: '#60A5FA',
        skinColor: '#FCE0D2',
        hairColor: '#6D4C41',
        shirtColor: '#4F46E5',
        hairStyle: 'bun',
        accessory: 'headset',
      },
    },
    keyVocab: [
      { word: 'carry-on', translationEs: 'equipaje de mano' },
      { word: 'overweight', translationEs: 'con sobrepeso' },
      { word: 'window seat', translationEs: 'asiento de ventanilla' },
      { word: 'boarding pass', translationEs: 'tarjeta de embarque' },
      { word: 'aisle', translationEs: 'pasillo' },
      { word: 'baggage fee', translationEs: 'tasa de equipaje' },
    ],
  },
  {
    id: 'new_roommate',
    category: 'Social',
    cefrHint: 'B1',
    titleEs: 'Entrevista de compañero de piso',
    subtitleEs: 'Visitas un piso chulo, pero Leo tiene normas muy peculiares sobre los platos.',
    userGoalEs: 'Pregunta por los gastos, acuerda las normas de limpieza y presenta tus hábitos.',
    openingContextEn:
      'A sunny living room in Austin with mismatched sofas, guitar cables, and a suspiciously clean mug collection.',
    xpReward: 25,
    maxTurns: 6,
    character: {
      id: 'leo',
      name: 'Leo',
      roleTitleEs: 'Compañero fresco y algo caótico',
      taglineEs: 'Relajado total, muy fan del orden solo en la cocina.',
      humorStyleEs: 'Espontáneo, bromas de convivencia y jerga natural.',
      accent: 'en-US',
      kokoroVoiceId: 'kokoro:am_fenrir',
      geminiVoice: 'Achird',
      gender: 'M',
      pitch: 0.94,
      personalityPromptEn:
        'You are Leo, a laid-back, funny musician looking for a roommate in Austin. You speak super casually with natural contractions, crack jokes about terrible past roommates who stole cheese, and want to make sure the vibe is chill.',
      avatar: {
        bgColor: '#1F2937',
        accentColor: '#34D399',
        skinColor: '#E0AC69',
        hairColor: '#2D2424',
        shirtColor: '#6366F1',
        hairStyle: 'curly',
      },
    },
    keyVocab: [
      { word: 'utilities', translationEs: 'gastos (agua, luz, gas)' },
      { word: 'chores', translationEs: 'tareas de casa' },
      { word: 'split the bills', translationEs: 'dividir las facturas' },
      { word: 'early bird', translationEs: 'madrugador' },
      { word: 'night owl', translationEs: 'noctámbulo' },
      { word: 'messy', translationEs: 'desordenado' },
    ],
  },
  {
    id: 'fancy_restaurant',
    category: 'Cotidiano',
    cefrHint: 'B1',
    titleEs: 'El restaurante demasiado elegante',
    subtitleEs: 'Arthur recomienda platos con nombres imposibles y se sorprende si pides kétchup.',
    userGoalEs: 'Pregunta qué lleva el plato del día, indica una alergia/preferencia y pide la cuenta.',
    openingContextEn:
      'An upscale London bistro with tiny portions and dramatic candlelight.',
    xpReward: 25,
    maxTurns: 6,
    character: {
      id: 'arthur',
      name: 'Arthur',
      roleTitleEs: 'Camarero británico teatral',
      taglineEs: 'Refinado pero irónico, dramatiza cada ingrediente.',
      humorStyleEs: 'Solemne por fuera, graciosísimo por dentro.',
      accent: 'en-GB',
      kokoroVoiceId: 'kokoro:bm_george',
      geminiVoice: 'Charon',
      gender: 'M',
      pitch: 0.92,
      personalityPromptEn:
        'You are Arthur, a theatrical British waiter at an absurdly fancy London restaurant. You describe tiny gourmet dishes with comedic grandeur and react with playful mock-shock if the guest asks for casual changes, while staying attentive and friendly.',
      avatar: {
        bgColor: '#271C19',
        accentColor: '#F59E0B',
        skinColor: '#F8D9C6',
        hairColor: '#9CA3AF',
        shirtColor: '#1E293B',
        hairStyle: 'parted',
        accessory: 'tie',
      },
    },
    keyVocab: [
      { word: 'allergies', translationEs: 'alergias' },
      { word: 'special of the day', translationEs: 'plato del día' },
      { word: 'side dish', translationEs: 'guarnición' },
      { word: 'rare or well-done', translationEs: 'poco hecho o muy hecho' },
      { word: 'still or sparkling', translationEs: 'sin gas o con gas' },
      { word: 'get the bill', translationEs: 'pedir la cuenta' },
    ],
  },
  {
    id: 'job_interview',
    category: 'Trabajo',
    cefrHint: 'B2',
    titleEs: 'Entrevista en startup relajada',
    subtitleEs: 'Sin corbatas: Maya quiere ver cómo resuelves problemas reales sin sonar a robot.',
    userGoalEs: 'Resume tu experiencia, cuenta cómo superaste un reto y hazle una pregunta al equipo.',
    openingContextEn:
      'A relaxed video call with Maya, talent lead at a remote-first creative tech startup.',
    xpReward: 25,
    maxTurns: 6,
    character: {
      id: 'maya_rp',
      name: 'Maya',
      roleTitleEs: 'Recruiter cercana y directa',
      taglineEs: 'Odia las respuestas memorizadas, busca frescura real.',
      humorStyleEs: 'Cercana, hace bromas sobre entrevistas rígidas.',
      accent: 'en-US',
      kokoroVoiceId: 'kokoro:af_heart',
      geminiVoice: 'Aoede',
      gender: 'F',
      pitch: 1.02,
      personalityPromptEn:
        'You are Maya, a warm, witty startup recruiter. You openly joke that robotic textbook answers ("My weakness is working too hard") put you to sleep, and you encourage genuine, conversational storytelling.',
      avatar: {
        bgColor: '#1E1B4B',
        accentColor: '#A78BFA',
        skinColor: '#C68642',
        hairColor: '#1F1B24',
        shirtColor: '#EC4899',
        hairStyle: 'curly',
        accessory: 'glasses',
      },
    },
    keyVocab: [
      { word: 'hands-on', translationEs: 'práctico / directo' },
      { word: 'figure out', translationEs: 'resolver / descifrar' },
      { word: 'team player', translationEs: 'buen compañero de equipo' },
      { word: 'tight deadline', translationEs: 'plazo ajustado' },
      { word: 'work-life balance', translationEs: 'conciliación laboral' },
      { word: 'remote-first', translationEs: 'prioridad teletrabajo' },
    ],
  },
  {
    id: 'doctor_visit',
    category: 'Viajes',
    cefrHint: 'A2',
    titleEs: 'Consulta médica exprés',
    subtitleEs: 'Te duele la garganta tras tanto concierto y la Dra. Claire te quita el susto con humor.',
    userGoalEs: 'Describe tus síntomas desde cuándo empezaron y pregunta qué debes tomar.',
    openingContextEn:
      'A cozy neighborhood walk-in clinic in Manchester.',
    xpReward: 25,
    maxTurns: 6,
    character: {
      id: 'claire',
      name: 'Dr. Claire',
      roleTitleEs: 'Médica calmada y empática',
      taglineEs: 'Tranquiliza rápido y suelta algún chiste sano.',
      humorStyleEs: 'Cálida, calmada y con humor amable para quitar nervios.',
      accent: 'en-GB',
      kokoroVoiceId: 'kokoro:bf_isabella',
      geminiVoice: 'Sulafat',
      gender: 'F',
      pitch: 0.98,
      personalityPromptEn:
        'You are Dr. Claire, a kind British doctor with gentle humor. You tease lightly about WebMD self-diagnosis while carefully asking about symptoms, duration, and allergies.',
      avatar: {
        bgColor: '#0F2922',
        accentColor: '#10B981',
        skinColor: '#F1C27D',
        hairColor: '#78350F',
        shirtColor: '#E2E8F0',
        hairStyle: 'bun',
        accessory: 'stethoscope',
      },
    },
    keyVocab: [
      { word: 'sore throat', translationEs: 'dolor de garganta' },
      { word: 'dizzy', translationEs: 'mareado' },
      { word: 'prescription', translationEs: 'receta médica' },
      { word: 'since yesterday', translationEs: 'desde ayer' },
      { word: 'painkiller', translationEs: 'analgésico' },
      { word: 'get some rest', translationEs: 'descansar un poco' },
    ],
  },
  {
    id: 'hotel_mixup',
    category: 'Viajes',
    cefrHint: 'B1',
    titleEs: 'Lío con la reserva del hotel',
    subtitleEs: 'Tu habitación "con vistas al mar" da a un contenedor, pero Oliver intenta arreglarlo.',
    userGoalEs: 'Explica el error con educación y negocia un cambio de habitación o mejora gratis.',
    openingContextEn:
      'Reception desk of a boutique seaside hotel in Brighton at 10 PM.',
    xpReward: 25,
    maxTurns: 6,
    character: {
      id: 'oliver',
      name: 'Oliver',
      roleTitleEs: 'Recepcionista británico optimista',
      taglineEs: 'Ve el lado positivo hasta de una pared de ladrillos.',
      humorStyleEs: 'Optimismo gracioso británico y soluciones creativas.',
      accent: 'en-GB',
      kokoroVoiceId: 'kokoro:bm_lewis',
      geminiVoice: 'Iapetus',
      gender: 'M',
      pitch: 0.96,
      personalityPromptEn:
        'You are Oliver, an overly optimistic British hotel receptionist who humorously calls a brick wall "an urban architectural view" before generously working out a real room upgrade when the guest asks well.',
      avatar: {
        bgColor: '#1E293B',
        accentColor: '#F59E0B',
        skinColor: '#FAD7C4',
        hairColor: '#B45309',
        shirtColor: '#312E81',
        hairStyle: 'short',
        accessory: 'tie',
      },
    },
    keyVocab: [
      { word: 'booking', translationEs: 'reserva' },
      { word: 'upgrade', translationEs: 'mejora de categoría' },
      { word: 'ocean view', translationEs: 'vistas al mar' },
      { word: 'check-out', translationEs: 'salida del hotel' },
      { word: 'refund', translationEs: 'reembolso' },
      { word: 'noise', translationEs: 'ruido' },
    ],
  },
  {
    id: 'first_party',
    category: 'Social',
    cefrHint: 'A2',
    titleEs: 'Fiesta sin conocer a nadie',
    subtitleEs: 'Zoe te rescata junto a la mesa de nachos y empieza una charla divertida.',
    userGoalEs: 'Preséntate, habla de tus gustos/aficiones y propón seguir en contacto.',
    openingContextEn:
      'A lively rooftop birthday party in Los Angeles next to the snack table.',
    xpReward: 25,
    maxTurns: 6,
    character: {
      id: 'zoe',
      name: 'Zoe',
      roleTitleEs: 'Invitada extrovertida y graciosa',
      taglineEs: 'Cero vergüenza, rompe el hielo en 3 segundos.',
      humorStyleEs: 'Fresco, bromas sociales sobre guacamole y música.',
      accent: 'en-US',
      kokoroVoiceId: 'kokoro:af_nicole',
      geminiVoice: 'Puck',
      gender: 'F',
      pitch: 1.08,
      personalityPromptEn:
        'You are Zoe, a cheerful, super funny LA guest who hates awkward small talk and jokes about hiding near the guacamole bowl. Keep things effortless, enthusiastic, and natural.',
      avatar: {
        bgColor: '#2E1065',
        accentColor: '#F472B6',
        skinColor: '#E0AC69',
        hairColor: '#991B1B',
        shirtColor: '#8B5CF6',
        hairStyle: 'bob',
      },
    },
    keyVocab: [
      { word: 'break the ice', translationEs: 'romper el hielo' },
      { word: 'hang out', translationEs: 'pasar el rato' },
      { word: 'into music', translationEs: 'aficionado a la música' },
      { word: 'small talk', translationEs: 'charla trivial' },
      { word: 'keep in touch', translationEs: 'seguir en contacto' },
      { word: 'grab a bite', translationEs: 'picar algo' },
    ],
  },
  {
    id: 'tech_startup_pitch',
    category: 'Trabajo',
    cefrHint: 'B2',
    titleEs: 'Defiende tu idea en 3 minutos',
    subtitleEs: 'Marcus cree que otra app de alarmas es mala idea… convéncele de lo contrario.',
    userGoalEs: 'Explica el problema que resuelve tu idea, responde a una objeción y propón el primer paso.',
    openingContextEn:
      'An informal coffee catch-up in San Francisco with Marcus, a skeptical product lead.',
    xpReward: 25,
    maxTurns: 6,
    character: {
      id: 'marcus',
      name: 'Marcus',
      roleTitleEs: 'Colega escéptico pero buena onda',
      taglineEs: 'Directo, bromea con las palabras de moda tech.',
      humorStyleEs: 'Ironía sana sobre startups, directo al grano.',
      accent: 'en-US',
      kokoroVoiceId: 'kokoro:am_fenrir',
      geminiVoice: 'Charon',
      gender: 'M',
      pitch: 0.9,
      personalityPromptEn:
        'You are Marcus, a sharp, chill San Francisco product lead who laughs at Silicon Valley buzzwords ("please don\'t tell me it uses blockchain for dogs") while testing the real logic behind the user\'s idea.',
      avatar: {
        bgColor: '#18181B',
        accentColor: '#38BDF8',
        skinColor: '#8D5524',
        hairColor: '#111827',
        shirtColor: '#2563EB',
        hairStyle: 'short',
        accessory: 'glasses',
      },
    },
    keyVocab: [
      { word: 'pain point', translationEs: 'problema clave del usuario' },
      { word: 'stand out', translationEs: 'destacar' },
      { word: 'target audience', translationEs: 'público objetivo' },
      { word: 'roll out', translationEs: 'lanzar / desplegar' },
      { word: 'feedback loop', translationEs: 'ciclo de retroalimentación' },
      { word: 'make sense', translationEs: 'tener sentido' },
    ],
  },
] as const;

export function getRoleplayScenarioById(
  id: string | null | undefined
): RoleplayScenario | null {
  if (!id) return null;
  return ROLEPLAY_SCENARIOS.find((s) => s.id === id) ?? null;
}

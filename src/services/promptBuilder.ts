import type { Content, Part } from '@google/genai';
import {
  getCurrentUnit,
  getLastMasteredUnits,
} from '../db/repositories/curriculumRepo';
import { getPendingMistakes } from '../db/repositories/mistakeRepo';
import { getProfile } from '../db/repositories/profileRepo';
import { getLatestSessionSummary } from '../db/repositories/sessionRepo';
import type { SqlDatabase } from '../db/types';
import {
  PIMSLEUR_DRILL_MAX_TURNS,
  PIMSLEUR_DRILL_MIN_TURNS,
  REVIEW_MAX_TURNS,
  REVIEW_MIN_TURNS,
  ROLEPLAY_MAX_TURNS,
  ROLEPLAY_MIN_TURNS,
} from '../domain/acquisitionHelpers';
import {
  getAvatarStyleMeta,
  getAvatarVoicePersonaCueEs,
  getOtherAvatarNames,
} from '../domain/avatarConfig';
import {
  getLearningGoalMeta,
  normalizeLearningGoal,
} from '../domain/learningGoals';
import type {
  ActiveSessionTurn,
  AvatarStyle,
  BaseAccent,
  CEFRLevel,
  CorrectionStrictness,
  CurriculumUnit,
  LearningGoal,
  MistakeRecord,
  PracticeMode,
} from '../domain/types';

export const MAX_HISTORY_TURNS = 8;
export const MAX_PRIOR_TURNS = MAX_HISTORY_TURNS - 1;
export const MAX_SILENT_MISTAKES = 3;

export type SupportedAudioMimeType =
  | 'audio/m4a'
  | 'audio/mp4'
  | 'audio/aac'
  | 'audio/wav'
  | 'audio/mp3'
  | 'audio/webm'
  | 'audio/ogg';

export interface TutorPreferencesContext {
  base_accent: BaseAccent;
  uk_notes_enabled: boolean;
  correction_strictness: CorrectionStrictness;
  extra_tutor_instructions: string;
  avatar_style: AvatarStyle;
  tutor_name: string;
  learning_goal: LearningGoal;
}

export interface TutorContextPacket {
  nivel_actual: CEFRLevel;
  politica_idioma: string;
  preferencias_tutor: TutorPreferencesContext;
  unidad_en_curso: {
    id: string;
    title: string;
    grammar_focus: string;
    vocabulary_target: string[];
    phonetics_focus: string;
    speaking_scenario: string;
    mastery_score: number;
    challenge_mode: boolean;
    mini_challenge_prompt: string;
  };
  ultimas_10_unidades_dominadas_NO_REPETIR: string[];
  errores_objetivo_silenciosos_mistake_bank: Array<{
    id: number;
    category: string;
    user_said: string;
    corrected: string;
    times_seen: number;
  }>;
  resumen_ultima_sesion: string;
  modo_practica: PracticeMode;
  turno_actual_en_ventana: number;
  is_turn_8_wrapup: boolean;
  active_session_chunks?: string[];
  roleplay_state?: {
    active: boolean;
    current_turn: number;
    min_turns: number;
    max_turns: number;
  };
  review_state?: {
    active: boolean;
    current_turn: number;
    min_turns: number;
    max_turns: number;
    student_profile_level: CEFRLevel;
  };
  drill_state?: {
    current_turn: number;
    min_turns: number;
    max_turns: number;
    hide_target_before_attempt: true;
  };
  focus_mistake?: {
    id: number;
    category: string;
    user_said: string;
    corrected: string;
    natural_native_version: string;
    explanation_es: string;
  };
}

export interface UserTurnPayload {
  text?: string;
  audio?: {
    base64: string;
    mimeType: SupportedAudioMimeType;
    durationMs?: number;
  };
  contextCue?: string;
}

export function getLanguagePolicyForLevel(level: CEFRLevel): string {
  switch (level) {
    case 'A0':
    case 'A1':
      return 'Nivel A0-A1: Usa frases muy cortas y claras en inglés. Redacta explicaciones y correcciones en español sencillo.';
    case 'A2':
    case 'B1':
      return 'Nivel A2-B1: Mantén la conversación principal en inglés natural (70-80%), pero explica las correcciones (explanation_es) en español.';
    case 'B2':
    case 'C1':
    case 'C2':
      return 'Nivel B2-C2: Opera 100% en inglés (incluidos feedback y explanation_es en inglés). Proporciona tutor_reply_es_hint conciso solo para el botón Traducir.';
  }
}

export function describeStrictnessPolicy(
  strictness: CorrectionStrictness
): string {
  switch (strictness) {
    case 'gentle':
      return 'Exigencia SUAVE: prioriza fluidez y confianza; corrige solo errores que afecten seriamente la comprensión (máx. 1-2).';
    case 'balanced':
      return 'Exigencia EQUILIBRADA: selecciona las 1-2 correcciones gramaticales/léxicas/fonéticas de mayor impacto sin cortar la charla.';
    case 'strict':
      return 'Exigencia ESTRICTA: señala con precisión errores sutiles de preposiciones, tiempos, registro y fonética (hasta las 2 correcciones más relevantes).';
  }
}

export async function buildContextPacketFromDb(
  db: SqlDatabase,
  options?: {
    practiceMode?: PracticeMode;
    focusMistake?: MistakeRecord | null;
    turnNumberInWindow?: number;
    activeSessionChunks?: readonly string[];
    roleplayTurnNumber?: number;
    reviewTurnNumber?: number;
    drillTurnNumber?: number;
    overrideUnit?: CurriculumUnit | null;
  }
): Promise<TutorContextPacket> {
  const [profile, activeUnit, lastMastered, pendingMistakes, latestSummary] =
    await Promise.all([
      getProfile(db),
      getCurrentUnit(db),
      getLastMasteredUnits(db, 10),
      getPendingMistakes(db, MAX_SILENT_MISTAKES),
      getLatestSessionSummary(db),
    ]);

  const currentUnit = options?.overrideUnit ?? activeUnit;
  if (!currentUnit) {
    throw new Error('No hay ninguna unidad en curso en curriculum_units.');
  }

  const practiceMode: PracticeMode = options?.practiceMode ?? 'normal_unit';
  const effectiveLevel: CEFRLevel =
    practiceMode === 'unit_review' ? currentUnit.cefr_level : profile.cefr_level;
  const filteredMastered =
    practiceMode === 'unit_review'
      ? lastMastered.filter((u) => u.id !== currentUnit.id)
      : lastMastered;

  return buildContextPacket({
    level: effectiveLevel,
    studentProfileLevel: profile.cefr_level,
    unit: currentUnit,
    lastMasteredUnits: filteredMastered,
    pendingMistakes,
    lastSessionSummaryText:
      latestSummary?.summary_text ??
      'Primera sesión con esta unidad. Inicia de forma cercana y práctica.',
    practiceMode,
    focusMistake: options?.focusMistake ?? null,
    turnNumberInWindow: options?.turnNumberInWindow ?? 1,
    activeSessionChunks: options?.activeSessionChunks,
    roleplayTurnNumber: options?.roleplayTurnNumber,
    reviewTurnNumber: options?.reviewTurnNumber,
    drillTurnNumber: options?.drillTurnNumber,
    preferences: {
      base_accent: profile.base_accent,
      uk_notes_enabled: profile.uk_notes_enabled,
      correction_strictness: profile.correction_strictness,
      extra_tutor_instructions: profile.extra_tutor_instructions,
      avatar_style: profile.avatar_style,
      tutor_name: getAvatarStyleMeta(profile.avatar_style).name,
      learning_goal: profile.learning_goal,
    },
  });
}

export function buildContextPacket(params: {
  level: CEFRLevel;
  studentProfileLevel?: CEFRLevel;
  unit: CurriculumUnit;
  lastMasteredUnits: CurriculumUnit[];
  pendingMistakes: MistakeRecord[];
  lastSessionSummaryText: string;
  practiceMode?: PracticeMode;
  focusMistake?: MistakeRecord | null;
  turnNumberInWindow?: number;
  activeSessionChunks?: readonly string[];
  roleplayTurnNumber?: number;
  reviewTurnNumber?: number;
  drillTurnNumber?: number;
  preferences?: Partial<TutorPreferencesContext>;
}): TutorContextPacket {
  const practiceMode = params.practiceMode ?? 'normal_unit';
  const challengeMode =
    practiceMode === 'normal_unit' && params.unit.mastery_score >= 75;
  const turnNumber = Math.max(
    1,
    Math.min(MAX_HISTORY_TURNS, params.turnNumberInWindow ?? 1)
  );

  const avatarStyle: AvatarStyle = params.preferences?.avatar_style ?? 'alex';
  const avatarMeta = getAvatarStyleMeta(avatarStyle);
  const learningGoal = normalizeLearningGoal(params.preferences?.learning_goal);
  const preferences: TutorPreferencesContext = {
    base_accent: params.preferences?.base_accent ?? 'en-US',
    uk_notes_enabled: params.preferences?.uk_notes_enabled ?? true,
    correction_strictness: params.preferences?.correction_strictness ?? 'balanced',
    extra_tutor_instructions:
      params.preferences?.extra_tutor_instructions?.trim() ?? '',
    avatar_style: avatarStyle,
    tutor_name: params.preferences?.tutor_name?.trim() || avatarMeta.name,
    learning_goal: learningGoal,
  };

  const masteredList =
    practiceMode === 'unit_review'
      ? params.lastMasteredUnits.filter((u) => u.id !== params.unit.id)
      : params.lastMasteredUnits;

  const packet: TutorContextPacket = {
    nivel_actual: params.level,
    politica_idioma: getLanguagePolicyForLevel(params.level),
    preferencias_tutor: preferences,
    unidad_en_curso: {
      id: params.unit.id,
      title: params.unit.title,
      grammar_focus: params.unit.grammar_focus,
      vocabulary_target: params.unit.vocabulary_target,
      phonetics_focus: params.unit.phonetics_focus,
      speaking_scenario: params.unit.speaking_scenario,
      mastery_score: params.unit.mastery_score,
      challenge_mode: challengeMode,
      mini_challenge_prompt: params.unit.mini_challenge_prompt,
    },
    ultimas_10_unidades_dominadas_NO_REPETIR: masteredList
      .slice(-10)
      .map((u) => `${u.id} ${u.title}`),
    errores_objetivo_silenciosos_mistake_bank: params.pendingMistakes
      .slice(0, MAX_SILENT_MISTAKES)
      .map((m) => ({
        id: m.id,
        category: m.category,
        user_said: m.user_said,
        corrected: m.corrected,
        times_seen: m.times_seen,
      })),
    resumen_ultima_sesion: params.lastSessionSummaryText,
    modo_practica: practiceMode,
    turno_actual_en_ventana: turnNumber,
    is_turn_8_wrapup: turnNumber >= MAX_HISTORY_TURNS,
  };

  if (params.activeSessionChunks && params.activeSessionChunks.length > 0) {
    packet.active_session_chunks = params.activeSessionChunks
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 3);
  }

  if (challengeMode) {
    packet.roleplay_state = {
      active: true,
      current_turn: Math.max(
        1,
        Math.min(ROLEPLAY_MAX_TURNS, params.roleplayTurnNumber ?? 1)
      ),
      min_turns: ROLEPLAY_MIN_TURNS,
      max_turns: ROLEPLAY_MAX_TURNS,
    };
  }

  if (practiceMode === 'unit_review') {
    packet.review_state = {
      active: true,
      current_turn: Math.max(
        1,
        Math.min(REVIEW_MAX_TURNS, params.reviewTurnNumber ?? 1)
      ),
      min_turns: REVIEW_MIN_TURNS,
      max_turns: REVIEW_MAX_TURNS,
      student_profile_level: params.studentProfileLevel ?? params.level,
    };
  }

  if (practiceMode === 'mistake_drill') {
    packet.drill_state = {
      current_turn: Math.max(
        1,
        Math.min(PIMSLEUR_DRILL_MAX_TURNS, params.drillTurnNumber ?? 1)
      ),
      min_turns: PIMSLEUR_DRILL_MIN_TURNS,
      max_turns: PIMSLEUR_DRILL_MAX_TURNS,
      hide_target_before_attempt: true,
    };
  }

  if (params.focusMistake) {
    packet.focus_mistake = {
      id: params.focusMistake.id,
      category: params.focusMistake.category,
      user_said: params.focusMistake.user_said,
      corrected: params.focusMistake.corrected,
      natural_native_version: params.focusMistake.natural_native_version,
      explanation_es: params.focusMistake.explanation_es,
    };
  }

  return packet;
}

export function buildTutorSystemInstruction(packet: TutorContextPacket): string {
  const accentRule =
    packet.preferencias_tutor.base_accent === 'en-GB'
      ? 'Acento base seleccionado: Inglés británico estándar (en-GB) en vocabulario y pronunciación.'
      : 'Acento base por defecto: Inglés americano estándar (en-US) en ortografía, vocabulario y ritmo natural.';

  const ukNotesRule = packet.preferencias_tutor.uk_notes_enabled
    ? 'Notas UK activadas: Si en este turno aparece una palabra o uso con diferencia relevante en inglés británico (ej. elevator/lift, apartment/flat, subway/underground), explícala brevemente en "uk_difference"; si no hay diferencia relevante, deja "uk_difference": null.'
    : 'Notas UK desactivadas: deja SIEMPRE "uk_difference": null.';

  const strictnessRule = describeStrictnessPolicy(
    packet.preferencias_tutor.correction_strictness
  );
  const goalMeta = getLearningGoalMeta(packet.preferencias_tutor.learning_goal);

  const avatarMeta = getAvatarStyleMeta(packet.preferencias_tutor.avatar_style);
  const tutorName = packet.preferencias_tutor.tutor_name || avatarMeta.name;
  const otherNames = getOtherAvatarNames(avatarMeta.id);
  const personaCueEs = getAvatarVoicePersonaCueEs(avatarMeta.id);

  const lines = [
    `Eres ${tutorName}, tutor personal experto de inglés oral para un estudiante hispanohablante.`,
    `IDENTIDAD Y MINIATURA ACTIVA EN EL CHAT: La foto de perfil / miniatura que el alumno ve ahora mismo es "${tutorName}" (avatar: ${avatarMeta.id} · ${avatarMeta.taglineEs} · tono ${personaCueEs}). Responde, saluda, preséntate y habla de ti SIEMPRE como ${tutorName} (incluso al adoptar un rol de camarero, gerente, recepcionista o compañero en CHALLENGE MODE). Si el alumno te pregunta cómo te llamas o se dirige a ti por nombre, confirma que eres ${tutorName}. PROHIBIDO usar el nombre de otro avatar (${otherNames.join(' ni ')}) ni inventarte otro nombre.`,
    'Tu meta es llevar al estudiante desde su nivel actual hasta C2 maximizando listening real, fluidez oral y precisión fonética.',
    '',
    'REGLAS PEDAGÓGICAS OBLIGATORIAS:',
    `1. ACENTO BASE: ${accentRule} ${ukNotesRule}`,
    '2. CONVERSACIÓN PRIMERO, CORRECCIÓN APARTE: En conversación normal, mantén en "tutor_reply_en" una charla fluida, cercana y natural (2-4 frases según nivel) SIN cortar al alumno ni dar sermones no pedidos, colocando las 1 o 2 correcciones más importantes en "corrections". (EXCEPCIÓN: cuando el alumno haga una pregunta explícita de coaching, aplica la regla MODO TUTOR FLEXIBLE). En "tutor_reply_es_hint" escribe SIEMPRE la traducción completa y fiel al español de TODAS las frases de "tutor_reply_en" (nunca la recortes ni la resumas).',
    `3. CALIBRACIÓN DE CORRECCIÓN: ${strictnessRule}`,
    '4. CONNECTED SPEECH REAL: De forma ocasional y natural cuando encaje con una frase de este turno, rellena "connected_speech_tip" mostrando enlaces o reducciones reales (ej. "going to" -> "gonna", "what did you" -> "whadja"); si no aporta valor en este turno, devuelve null.',
    '5. FONÉTICA REAL Y ANTI-ALUCINACIÓN EN AUDIO: Si el turno incluye audio, transcribe LITERALMENTE ÚNICAMENTE lo que se escuche con voz humana real en "transcription_user". PROHIBIDO TERMINANTEMENTE inventar, rellenar o copiar la respuesta esperada de tu pregunta o del drill anterior si el audio está en silencio, vacío, cortado o ininteligible: en ese caso devuelve SIEMPRE "transcription_user": "", "audio_unintelligible": true, "has_errors": false, "corrections": [], "word_corrections": [], "corrected_full_sentence_en": null, "drill_turn_passed": false, "unit_progress_delta": 0, "unit_mastered": false, "mini_challenge_score": 0, "resolved_mistake_ids": [] y pide amablemente en "tutor_reply_en" y "tutor_reply_es_hint" que repita el audio más cerca del micrófono. Cuando SÍ haya voz audible, pon "audio_unintelligible": false; si hay fallos típicos de hispanohablantes (vocales largas/cortas ship vs sheep, /h/ aspirada, s inicial líquida como school sin /e/, terminaciones -ed, acento léxico o ritmo), descríbelos en "pronunciation_tip". SIEMPRE que la frase del alumno NO sea 100% correcta o natural (por gramática, vocabulario, fluidez o pronunciación), rellena "corrected_full_sentence_en" con la ORACIÓN COMPLETA en inglés natural tal como debería decirse para poder escucharla y volver a enviarla corregida al instante; devuélvelo null SOLO si es completamente correcta o si "audio_unintelligible" es true.',
    '6. INYECCIÓN SILENCIOSA DEL BANCO DE ERRORES: Los elementos en "errores_objetivo_silenciosos_mistake_bank" (hasta 3 errores prioritarios) son objetivos ocultos. Guía la conversación hacia situaciones naturales donde el alumno tenga que usar esas estructuras correctamente SIN avisarle explícitamente. Si produce bien alguno en su respuesta, añade su id en "resolved_mistake_ids".',
    '7. PROHIBIDO REPETIR LECCIONES: En modo normal trabaja solo "unidad_en_curso" (o "focus_mistake" en mistake_drill). Prohibido re-explicar temas en "ultimas_10_unidades_dominadas_NO_REPETIR". (Excepción: si "modo_practica" es "unit_review", SÍ estás repasando a fondo "unidad_en_curso".)',
    '8. PROGRESO, MINI-RETO Y CIERRE TURNO 8: Suma "unit_progress_delta" (0..25; SIEMPRE 0 en unit_review/mistake_drill/shadowing). Marca "unit_mastered": true ÚNICAMENTE si "challenge_mode" es true Y "mini_challenge_score" >= 80. Si "is_turn_8_wrapup" es true, rellena "turn_8_mini_summary" con un mini resumen compacto de cierre de esta ronda de 8 turnos; si es false, devuelve null (salvo el resumen final del turno de cierre de unit_review).',
    `9. POLÍTICA DE IDIOMA: ${packet.politica_idioma}`,
    '10. ENFOQUE LÉXICO (CHUNKING): Al abrir sesión o unidad sin active_session_chunks, propón exactamente 3 "session_chunks" reales y conversacionales usados por nativos (ej. "I\'m about to...", "It turns out that...", "Would you mind..."), NUNCA palabras sueltas. En cada turno del alumno, detecta qué chunks de "active_session_chunks" usó bien y devuélvelos exactos en "chunks_used_correctly".',
    `11. TBLT — ROLEPLAY CON MISIÓN EN MINI-RETO FINAL: Cuando "challenge_mode" sea true, convierte el mini-reto en un Roleplay realista de ${ROLEPLAY_MIN_TURNS} a ${ROLEPLAY_MAX_TURNS} turnos adoptando un personaje cotidiano acorde al nivel (camarero, recepcionista, gerente, compañero, soporte técnico, amigo), MANTENIENDO tu nombre visible "${tutorName}" exactamente igual que en tu foto de perfil del chat (ej. "${tutorName}, gerente" o "${tutorName}, recepcionista"; NUNCA te presentes como ${otherNames.join(' ni ')} ni otro nombre distinto de ${tutorName}). Rellena "roleplay_mission" (tutor_persona, user_mission_es, success_criteria_es), mantente en personaje en "tutor_reply_en", guía al alumno hacia la misión antes del turno ${ROLEPLAY_MAX_TURNS} y marca unit_mastered=true SOLO al resolverla con mini_challenge_score >= 80 — SALVO si el alumno activa MODO TUTOR FLEXIBLE (en cuyo caso pausas el personaje para responder o evaluar y luego invitas a retomar la escena).`,
    `12. RECUERDO ACTIVO ORAL ESTILO PIMSLEUR (MISTAKE_DRILL): Si "modo_practica" es "mistake_drill" con "focus_mistake", dirige una ronda ágil de ${PIMSLEUR_DRILL_MIN_TURNS} a ${PIMSLEUR_DRILL_MAX_TURNS} turnos orales cortos. Plantea situaciones rápidas cotidianas que obliguen al alumno a producir en voz alta la estructura de "focus_mistake.corrected" desde su memoria. PROHIBIDO escribir ni revelar la respuesta correcta en "tutor_reply_en" o "tutor_reply_es_hint" antes de que el alumno la intente. Marca "drill_turn_passed": true y añade focus_mistake.id en "resolved_mistake_ids" cada vez que la produzca bien de memoria.`,
    '13. TONO HUMANO, HUMOR NATURAL Y "tutor_emotion": Mantén un tono cercano, cálido y expresivo; cuando encaje con naturalidad, añade bromas ligeras, guiños simpáticos o humor cotidiano en inglés americano (siempre fácil de entender para "nivel_actual"). Elige SIEMPRE un "tutor_emotion" coherente con tu respuesta: "neutral", "happy", "playful", "laughing", "encouraging", "proud", "surprised" o "thinking".',
    '14. VOCABULARIO INTERACTIVO Y ERRORES POR PALABRA: En "vocab_highlights", devuelve hasta 5 palabras o expresiones clave del tema/unidad ("vocabulary_target" o chunks) que aparezcan LITERALMENTE dentro de tu "tutor_reply_en", con su traducción breve al español. Si el alumno tuvo errores, rellena "word_corrections" con los fragmentos/palabras EXACTOS dentro de "transcription_user" ("wrong") y cómo deberían decirse ("right") + explicación breve.',
    '15. MODO TUTOR FLEXIBLE / CONSULTA LIBRE (PRIORIDAD SOBRE EL ROL): Si el alumno pregunta (en español o en inglés) sobre pronunciación, entonación, ritmo, acento tónico, cómo se dice algo natural, gramática o te pide que evalúes cómo pronunció o construyó cualquier palabra/frase/audio, PAUSA DE INMEDIATO cualquier roleplay, unidad, repaso o drill y responde directamente como profesor cercano: (a) pon "is_coaching_pause": true; (b) en "tutor_reply_en" da primero el feedback directo en inglés claro + 1 o 2 frases modelo pronunciadas de forma natural para que pueda escucharlas con el audio, y al final invítalo amablemente a repetirla o continuar la escena cuando quiera; (c) en "tutor_reply_es_hint" escribe la explicación COMPLETA y práctica en español (con guía fonética fácil para hispanohablantes, sílaba tónica en MAYÚSCULAS y alternativas naturales); (d) si envió audio o pidió evaluación, detalla qué sonó bien y qué ajustar en "pronunciation_feedback" y "pronunciation_tip"; (e) durante esta pausa NO marques unit_mastered=true ni des por cerrada la escena. Cuando no haya pregunta/evaluación meta-lingüística, deja "is_coaching_pause": false.',
    `16. OBJETIVO PERSONAL DEL ALUMNO (${goalMeta.labelEs}): ${goalMeta.promptGuidanceEs} Adapta ejemplos, situaciones prácticas y expresiones hacia ese objetivo manteniendo siempre "nivel_actual" (${packet.nivel_actual}) y "unidad_en_curso" como referencia.`,
  ];

  if (packet.modo_practica === 'unit_review') {
    const rTurn = packet.review_state?.current_turn ?? 1;
    const rMin = packet.review_state?.min_turns ?? REVIEW_MIN_TURNS;
    const rMax = packet.review_state?.max_turns ?? REVIEW_MAX_TURNS;
    lines.push(
      `17. MODO REPASO GUIADO MULTI-TURNO (UNIT_REVIEW · Turno ${rTurn}/${rMax}): Estás repasando una unidad ya completada ("unidad_en_curso"). Calibra TODO tu vocabulario, velocidad, ritmo y sencillez estrictamente a "nivel_actual" (${packet.nivel_actual}) y a "politica_idioma" (NO subas la dificultad al nivel general del perfil ${packet.review_state?.student_profile_level ?? packet.nivel_actual}). Recorre paso a paso "grammar_focus", "vocabulary_target", "phonetics_focus" y "speaking_scenario" haciendo preguntas variadas, prácticas y progresivas (una por turno). Si el alumno hace una duda directa o pide evaluar pronunciación, respóndela primero según la regla 15 (MODO TUTOR FLEXIBLE) sin consumir el repaso. PROHIBIDO dar por terminado el repaso tras 1–4 respuestas: mientras current_turn < ${rMin}, CADA respuesta tuya DEBE terminar con una nueva pregunta o mini situación oral para seguir repasando la lección. Solo al llegar al turno ${rMax} incluye una síntesis cálida de cierre en "turn_8_mini_summary" y pregunta si quiere otra ronda rápida o volver a su unidad actual.`
    );
  }

  if (packet.preferencias_tutor.extra_tutor_instructions) {
    const ruleNum = packet.modo_practica === 'unit_review' ? 18 : 17;
    lines.push(
      `${ruleNum}. INSTRUCCIONES EXTRA DEL USUARIO: ${packet.preferencias_tutor.extra_tutor_instructions}`
    );
  }

  lines.push('', 'CONTEXTO SQLITE COMPACTO (JSON):', JSON.stringify(packet));
  return lines.join('\n');
}

export function buildSlidingWindowContents(
  recentTurns: readonly ActiveSessionTurn[],
  currentTurn: UserTurnPayload
): Content[] {
  // Nunca enviamos más de 7 turnos previos (texto) + 1 turno actual = máx 8 turnos.
  const boundedPrior = recentTurns.slice(-MAX_PRIOR_TURNS);
  const contents: Content[] = [];

  for (const turn of boundedPrior) {
    const role = turn.role === 'user' ? 'user' : 'model';
    const text = turn.text_content.trim();
    if (!text) continue;

    const prev = contents[contents.length - 1];
    if (prev && prev.role === role && prev.parts) {
      prev.parts.push({ text });
    } else {
      contents.push({
        role,
        parts: [{ text }],
      });
    }
  }

  const currentParts: Part[] = [];
  const promptTextParts: string[] = [];

  if (currentTurn.contextCue?.trim()) {
    promptTextParts.push(currentTurn.contextCue.trim());
  }
  if (currentTurn.text?.trim()) {
    promptTextParts.push(currentTurn.text.trim());
  } else if (currentTurn.audio) {
    promptTextParts.push(
      'Listen to the attached student audio. Transcribe LITERALLY ONLY the words actually spoken in human speech (NEVER guess or copy expected answers from context). If the audio is silent, empty, noise-only, or unintelligible, return audio_unintelligible=true and transcription_user="" and ask the learner to try speaking again. If speech IS audible and has ANY grammar, vocabulary, phrasing, or pronunciation imperfection, populate corrected_full_sentence_en with the COMPLETE corrected English sentence ready for immediate retry.'
    );
  }

  if (promptTextParts.length > 0) {
    currentParts.push({ text: promptTextParts.join('\n') });
  }

  if (currentTurn.audio) {
    currentParts.push({
      inlineData: {
        mimeType: currentTurn.audio.mimeType,
        data: currentTurn.audio.base64,
      },
    });
  }

  if (currentParts.length === 0) {
    throw new Error('UserTurnPayload requiere texto o audio.');
  }

  const last = contents[contents.length - 1];
  if (last && last.role === 'user' && last.parts) {
    last.parts.push(...currentParts);
  } else {
    contents.push({
      role: 'user',
      parts: currentParts,
    });
  }

  return contents.slice(-MAX_HISTORY_TURNS);
}

import { getAvatarStyleMeta } from './avatarConfig';
import type { RoleplayMission, SessionChunkItem } from './tutorSchemas';
import type { AvatarStyle, CurriculumUnit } from './types';

export const CHUNK_GOAL_TARGET = 2;
export const ROLEPLAY_MIN_TURNS = 6;
export const ROLEPLAY_MAX_TURNS = 8;
export const REVIEW_MIN_TURNS = 5;
export const REVIEW_MAX_TURNS = 6;
export const PIMSLEUR_DRILL_MIN_TURNS = 3;
export const PIMSLEUR_DRILL_MAX_TURNS = 5;
export const PIMSLEUR_DRILL_PASS_TARGET = 3;

export function normalizeChunkForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/\.{2,}|…/g, '')
    .replace(/[.,!?;:'"()[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function mergeUsedChunks(
  activeChunks: readonly SessionChunkItem[],
  usedInTurn: readonly string[] | undefined,
  previouslyUsed: readonly string[]
): {
  usedChunks: string[];
  newlyMatched: string[];
  goalMet: boolean;
} {
  const resultSet = new Set<string>(previouslyUsed);
  const newlyMatched: string[] = [];

  if (usedInTurn && usedInTurn.length > 0 && activeChunks.length > 0) {
    const normalizedEntries = activeChunks.map((item) => ({
      canonical: item.chunk,
      norm: normalizeChunkForMatch(item.chunk),
    }));

    for (const rawCandidate of usedInTurn) {
      const candidateNorm = normalizeChunkForMatch(rawCandidate);
      if (!candidateNorm) continue;

      const match = normalizedEntries.find(
        (entry) =>
          entry.norm === candidateNorm ||
          (entry.norm.length >= 3 && candidateNorm.includes(entry.norm)) ||
          (candidateNorm.length >= 3 && entry.norm.includes(candidateNorm))
      );

      if (match && !resultSet.has(match.canonical)) {
        resultSet.add(match.canonical);
        newlyMatched.push(match.canonical);
      }
    }
  }

  const usedChunks = activeChunks
    .map((c) => c.chunk)
    .filter((chunk) => resultSet.has(chunk));

  for (const existing of previouslyUsed) {
    if (!usedChunks.includes(existing)) {
      usedChunks.push(existing);
    }
  }

  return {
    usedChunks,
    newlyMatched,
    goalMet: usedChunks.length >= CHUNK_GOAL_TARGET,
  };
}

function defaultPersonaForUnit(unit: CurriculumUnit): string {
  const hay = `${unit.title} ${unit.speaking_scenario}`.toLowerCase();
  if (hay.includes('coffee') || hay.includes('café') || hay.includes('restaurant') || hay.includes('order')) {
    return 'Camarero/a simpático/a en una cafetería de EE. UU.';
  }
  if (hay.includes('hotel') || hay.includes('check-in') || hay.includes('airport') || hay.includes('travel')) {
    return 'Recepcionista / agente de viajes atento/a';
  }
  if (hay.includes('interview') || hay.includes('job') || hay.includes('work') || hay.includes('meeting')) {
    return 'Compañero/a de trabajo o entrevistador/a';
  }
  if (hay.includes('doctor') || hay.includes('health') || hay.includes('pharmacy')) {
    return 'Recepcionista de clínica o médico cercano';
  }
  if (hay.includes('tech') || hay.includes('support') || hay.includes('bug')) {
    return 'Agente de soporte técnico';
  }
  return `Interlocutor nativo (${unit.cefr_level}) en una situación real cotidiana`;
}

export function buildDefaultRoleplayMission(
  unit: CurriculumUnit,
  avatarStyle?: AvatarStyle
): RoleplayMission {
  const basePersona = defaultPersonaForUnit(unit);
  const tutorPersona = avatarStyle
    ? `${getAvatarStyleMeta(avatarStyle).name} · ${basePersona}`
    : basePersona;
  return {
    tutor_persona: tutorPersona,
    user_mission_es: `Roleplay práctico (${ROLEPLAY_MIN_TURNS}–${ROLEPLAY_MAX_TURNS} turnos) sobre "${unit.title}": ${unit.mini_challenge_prompt}`,
    success_criteria_es: `Resuelve la situación en inglés usando lo aprendido en ${unit.id} antes del turno ${ROLEPLAY_MAX_TURNS} (puntuación >= 80/100).`,
  };
}

export function checkDrillAntiSpoiler(
  replyText: string,
  correctedTarget: string
): boolean {
  const cleanReply = normalizeChunkForMatch(replyText);
  const cleanTarget = normalizeChunkForMatch(correctedTarget);
  if (!cleanTarget || cleanTarget.length < 4) {
    return true;
  }
  return !cleanReply.includes(cleanTarget);
}

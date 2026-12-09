function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildFilteredForbiddenNames(
  expectedName: string,
  forbiddenNames: readonly string[]
): string[] {
  const expectedLower = expectedName.trim().toLowerCase();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of forbiddenNames) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (lower === expectedLower || seen.has(lower)) continue;
    seen.add(lower);
    out.push(trimmed);
  }
  return out;
}

/**
 * Rewrites ONLY explicit first-person self-introductions where a mismatched
 * avatar/character name slipped in, leaving third-person mentions untouched.
 */
export function enforceSpeakerIdentity(
  text: string,
  expectedName: string,
  forbiddenNames: readonly string[]
): string {
  if (!text) return text;
  const target = expectedName.trim();
  if (!target) return text;

  const filtered = buildFilteredForbiddenNames(target, forbiddenNames);
  if (filtered.length === 0) return text;

  const alt = filtered.map(escapeRegExp).join('|');

  // English self-introductions (e.g. "I'm your new manager, Alex", "My name is Alex", "Call me Alex")
  const enRegex = new RegExp(
    `\\b(I'm|I am|my name is|my name's|this is|call me)\\b([,:\\s]+(?:your\\s+|the\\s+)?(?:[\\w'-]+[\\s,]+){0,4}?)\\b(${alt})\\b`,
    'gi'
  );

  // Spanish self-introductions (e.g. "Soy tu nuevo gerente, Alex", "Me llamo Alex")
  const esRegex = new RegExp(
    `\\b(Soy|Me llamo|Mi nombre es|Llámame|Llamame)\\b([,:\\s]+(?:tu\\s+|el\\s+|la\\s+)?(?:[\\wáéíóúñü'-]+[\\s,]+){0,4}?)\\b(${alt})\\b`,
    'gi'
  );

  let result = text.replace(
    enRegex,
    (_match, intro: string, gap: string) => `${intro}${gap}${target}`
  );
  result = result.replace(
    esRegex,
    (_match, intro: string, gap: string) => `${intro}${gap}${target}`
  );

  return result;
}

/**
 * Ensures roleplay_mission.tutor_persona stays consistent with the active avatar name.
 */
export function sanitizeRoleplayMissionPersona(
  persona: string,
  expectedName: string,
  forbiddenNames: readonly string[]
): string {
  if (!persona) return persona;
  const target = expectedName.trim();
  if (!target) return persona;

  const filtered = buildFilteredForbiddenNames(target, forbiddenNames);
  if (filtered.length === 0) return persona;

  const alt = filtered.map(escapeRegExp).join('|');
  const wordRegex = new RegExp(`\\b(${alt})\\b`, 'gi');
  return persona.replace(wordRegex, target);
}

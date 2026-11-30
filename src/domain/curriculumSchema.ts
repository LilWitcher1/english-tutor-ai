import { z } from 'zod';
import { CEFR_LEVELS, type CurriculumFile } from './types';

const CEFRLevelSchema = z.enum(CEFR_LEVELS);

const CurriculumLevelMetaSchema = z.object({
  code: CEFRLevelSchema,
  name: z.string().min(1),
  default_speech_rate: z.number().min(0.75).max(1.0),
  language_policy: z.string().min(1),
  unit_range: z.tuple([z.number().int().min(1), z.number().int().min(1)]),
});

const CurriculumUnitSeedSchema = z.object({
  id: z.string().regex(/^(A0|A1|A2|B1|B2|C1|C2)-\d{2}$/),
  cefr_level: CEFRLevelSchema,
  order_index: z.number().int().min(1),
  title: z.string().min(2),
  grammar_focus: z.string().min(2),
  vocabulary_target: z.array(z.string().min(1)).min(6),
  phonetics_focus: z.string().min(2),
  speaking_scenario: z.string().min(2),
  mini_challenge_prompt: z.string().min(2),
  estimated_minutes: z.number().int().min(5).max(120),
});

export const CurriculumFileSchema = z
  .object({
    version: z.string().min(1),
    language_pair: z.string().min(1),
    total_units: z.number().int().min(60),
    levels: z.array(CurriculumLevelMetaSchema).length(7),
    units: z.array(CurriculumUnitSeedSchema).min(60),
  })
  .superRefine((data, ctx) => {
    if (data.units.length !== data.total_units) {
      ctx.addIssue({
        code: 'custom',
        message: `total_units (${data.total_units}) does not match units.length (${data.units.length})`,
        path: ['total_units'],
      });
    }

    const seenIds = new Set<string>();
    data.units.forEach((unit, idx) => {
      if (unit.order_index !== idx + 1) {
        ctx.addIssue({
          code: 'custom',
          message: `Expected order_index ${idx + 1} at index ${idx}, got ${unit.order_index}`,
          path: ['units', idx, 'order_index'],
        });
      }
      if (seenIds.has(unit.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate unit id: ${unit.id}`,
          path: ['units', idx, 'id'],
        });
      }
      seenIds.add(unit.id);
    });
  });

export function validateCurriculum(raw: unknown): CurriculumFile {
  return CurriculumFileSchema.parse(raw);
}

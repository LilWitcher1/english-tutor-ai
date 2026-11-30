import rawCurriculum from '../../curriculum_a0_c2.json';
import { validateCurriculum } from '../domain/curriculumSchema';
import type { CurriculumFile } from '../domain/types';

let cachedCurriculum: CurriculumFile | null = null;

export function loadCurriculum(): CurriculumFile {
  if (!cachedCurriculum) {
    cachedCurriculum = validateCurriculum(rawCurriculum);
  }
  return cachedCurriculum;
}

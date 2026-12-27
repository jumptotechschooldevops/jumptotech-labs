/**
 * Regression coverage for JTT-CYBERSECURITY-INSTRUCTOR-PROTECTION-002.
 *
 * The four instructor-only files used to live under docs/cybersecurity-expansion
 * in this repository's public tree, readable by anyone with a checkout even
 * though the API route was already OIDC-gated. They were moved to
 * instructor-protected/cybersecurity/, and the student-visible paths were
 * replaced with tombstones. This file checks both halves of that move with
 * synthetic markers, not the real answer text: (1) the protected copy is
 * real content and the API can serve it once correctly configured, and
 * (2) the repository-tracked path an app misconfigured to point at the old
 * location, or a student browsing the repo, would see is just the tombstone.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { materialsEnabled, readInstructorMaterial } from '../src/cyberMaterials.js';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const OLD_DIR = join(REPO_ROOT, 'docs/cybersecurity-expansion');
const NEW_DIR = join(REPO_ROOT, 'instructor-protected/cybersecurity');

const RELOCATED = [
  ['first', '02-instructor-guide.md'],
  ['guide', '20-instructor-guide.md'],
  ['rubric', '21-shift-rubric.md'],
  ['debrief', '26-instructor-debrief.md'],
] as const;

afterEach(() => vi.unstubAllEnvs());

describe('relocated instructor materials', () => {
  for (const [key, filename] of RELOCATED) {
    it(`${filename}: the repository-tracked path is a tombstone, not the answer key`, () => {
      const trackedContent = readFileSync(join(OLD_DIR, filename), 'utf8');
      expect(trackedContent).toContain('Relocated');
      expect(trackedContent).toContain('instructor-protected/cybersecurity');
      // The tombstone must not be the protected copy's content under a
      // different name: they must differ, and the tombstone must be the
      // smaller of the two (a real guide is materially longer than a notice).
      const protectedContent = readFileSync(join(NEW_DIR, filename), 'utf8');
      expect(trackedContent).not.toBe(protectedContent);
      expect(trackedContent.length).toBeLessThan(protectedContent.length);
    });

    it(`${filename}: serving from the real repository path (misconfiguration) never returns protected content`, async () => {
      vi.stubEnv('CYBER_INSTRUCTOR_DIR', OLD_DIR);
      expect(materialsEnabled()).toBe(true); // absolute path, so the feature is "on"...
      const served = await readInstructorMaterial(key);
      // ...but what it serves from the public tree is only ever the tombstone.
      expect(served).toContain('Relocated');
      expect(served).not.toContain('INSTRUCTOR-ONLY');
    });

    it(`${filename}: serving from the configured protected directory returns the preserved original`, async () => {
      vi.stubEnv('CYBER_INSTRUCTOR_DIR', NEW_DIR);
      const served = await readInstructorMaterial(key);
      expect(served).toBe(readFileSync(join(NEW_DIR, filename), 'utf8'));
      expect(served).not.toContain('Relocated — instructor-only material');
    });
  }
});

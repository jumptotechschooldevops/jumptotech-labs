import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { materialsEnabled, readInstructorMaterial } from '../src/cyberMaterials.js';

afterEach(() => vi.unstubAllEnvs());

it('does not default to repository documents or relative paths', async () => {
  for (const value of [undefined, '', 'docs/cybersecurity-expansion']) {
    vi.stubEnv('CYBER_INSTRUCTOR_DIR', value);
    expect(materialsEnabled()).toBe(false);
    expect(await readInstructorMaterial('guide')).toBeUndefined();
  }
});

it('reads only the fixed document names from private storage and refuses links', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jtt-materials-'));
  try {
    vi.stubEnv('CYBER_INSTRUCTOR_DIR', dir);
    await writeFile(join(dir, '20-instructor-guide.md'), 'Synthetic staff guide');
    await writeFile(join(dir, 'other.md'), 'Unlisted');
    await symlink(join(dir, 'other.md'), join(dir, '21-shift-rubric.md'));
    expect(await readInstructorMaterial('guide')).toBe('Synthetic staff guide');
    for (const key of ['other.md', '../guide', 'constructor', '20-instructor-guide.md']) {
      expect(await readInstructorMaterial(key)).toBeUndefined();
    }
    await expect(readInstructorMaterial('rubric')).rejects.toThrow();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

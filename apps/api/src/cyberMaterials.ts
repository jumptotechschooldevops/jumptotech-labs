import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

// Only dedicated private storage can enable this feature. No repository fallback.
const files = new Map([
  ['first', '02-instructor-guide.md'],
  ['guide', '20-instructor-guide.md'],
  ['rubric', '21-shift-rubric.md'],
  ['debrief', '26-instructor-debrief.md'],
]);

export function materialsEnabled() {
  return isAbsolute(process.env.CYBER_INSTRUCTOR_DIR ?? '');
}

export async function readInstructorMaterial(id: string) {
  const file = files.get(id);
  if (!file || !materialsEnabled()) return;
  const handle = await open(join(process.env.CYBER_INSTRUCTOR_DIR!, file),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > 1024 * 1024) return;
    return await handle.readFile('utf8');
  } finally {
    await handle.close();
  }
}

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { realCatalog } from '@jumptotech/lab-orchestrator/testing/real-catalog';
import { verifyLab } from '../src/index.js';
import type { SandboxPort } from '../src/sandbox-reader.js';

type World = { files: Record<string, string>; dirs?: string[] };

function port(world: World): SandboxPort {
  return {
    async read(relativePath) {
      if (world.dirs?.includes(relativePath)) {
        return { type: 'directory', mode: '755', owner: 'student', group: 'student', sizeBytes: 0 };
      }
      const content = world.files[relativePath];
      if (content === undefined) return null;
      return { type: 'file', mode: '644', owner: 'student', group: 'student', sizeBytes: content.length, content };
    },
    async list(dir, opts) {
      const prefix = `${dir}/`;
      return Object.keys(world.files)
        .filter((p) => p.startsWith(prefix))
        .map((p) => p.slice(prefix.length))
        .filter((n) => !n.includes('/') && (!opts?.suffix || n.endsWith(opts.suffix)));
    },
  };
}
const ids = Array.from({ length: 50 }, (_, i) => 'TF-' + String(i + 1).padStart(3, '0'));

describe('Terraform starter submissions', () => {
  it.each(ids)('%s cannot pass unchanged', async (id) => {
    const lab = (await realCatalog()).get(id);
    const files: Record<string, string> = {};
    const dirs = new Set<string>();
    for (const { path, source } of lab.setup.files) {
      files[path] = await readFile(join(lab.directory, source), 'utf8');
      const parts = path.split('/');
      while (parts.length > 1) {
        parts.pop();
        dirs.add(parts.join('/'));
      }
    }
    const result = await verifyLab({
      lab,
      namespace: 'jtt-lab-000000000001',
      sandbox: port({ files, dirs: [...dirs] }),
    });
    expect(result.error).toBeUndefined();
    expect(result.checks).toHaveLength(lab.requirements.length);
    expect(result.checks.some((check) => check.status === 'fail')).toBe(true);
  });
});

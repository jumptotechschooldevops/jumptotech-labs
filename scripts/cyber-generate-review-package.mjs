#!/usr/bin/env node
// CYBER-60 Google Drive review package generator.
// Reads lab.yaml + the mechanical solver + the real execution checkpoint
// (no new tests run). Does NOT read instructor-protected/ materials —
// those stay excluded by design; only their existence is noted.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import yaml from 'js-yaml';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..');
const LABS_DIR = join(REPO_ROOT, 'labs/cybersecurity');
const SOLVER = join(__dirname, 'cyber-mechanical-solver.mjs');
const CHECKPOINT = '/Users/aisalkyn/jtt-terraform-expansion/CYBER-RELEASE-001-independent-qa/checkpoints/cyb-mechanical-solve-checkpoint.json';
const OUT_DIR = '/Users/aisalkyn/jtt-terraform-expansion/CYBER-RELEASE-001-independent-qa/gdrive-package/groups';

const checkpoint = JSON.parse(readFileSync(CHECKPOINT, 'utf8'));
const dirs = readdirSync(LABS_DIR, { withFileTypes: true })
  .filter((e) => e.isDirectory() && e.name.startsWith('cyb-'))
  .map((e) => e.name)
  .sort();

function solve(dir) {
  const r = spawnSync('node', [SOLVER, dir], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 10000 });
  if (r.status === 0 && r.stdout.startsWith('set -e')) return r.stdout;
  return '(mechanical solve script unavailable for this lab)';
}

function renderLab(dir) {
  const doc = yaml.load(readFileSync(join(LABS_DIR, dir, 'lab.yaml'), 'utf8'));
  const ck = checkpoint.labs?.[dir] || { status: 'not_started' };
  const reqs = (doc.requirements || []).map((r) => `- **${r.label || r.type}** (\`${r.type}\`${r.path ? `, path: \`${r.path}\`` : ''})`).join('\n');
  const hints = (doc.hints || []).map((h) => `- Level ${h.level}: ${h.text}`).join('\n');
  const starterNote = doc.setup?.seed_scripts
    ? `Seeded via \`${doc.setup.seed_scripts.join(', ')}\` (see repo \`labs/cybersecurity/${dir}/setup/\`).`
    : '(no seed script)';
  const instructorNote = doc.grading_mode === 'instructor_review'
    ? '\n> **Instructor materials**: this lab requires human instructor sign-off beyond automated checks. The actual rubric/answer-key content is kept in a protected, access-controlled directory outside this repository and is **intentionally excluded** from this package — see `docs/cybersecurity-expansion/32-restricted-access-inventory.md` for why.\n'
    : '';

  return `## ${doc.id} — ${doc.title}

**Difficulty**: ${doc.difficulty} · **Grading mode**: ${doc.grading_mode} · **Duration**: ${doc.duration_minutes} min
**Execution result (real, from the 2026-12-29 pilot run)**: **${ck.status}**${ck.evidence ? ` — ${ck.evidence}` : ''}
${instructorNote}
### Learning objectives
${(doc.objectives || []).map((o) => `- ${o}`).join('\n')}

### Scenario
${doc.story || '(none)'}

### Student instructions
${doc.task?.description || doc.task?.summary || '(none)'}

### Starter materials
${starterNote}

### Grading criteria (${(doc.requirements || []).length} checks)
${reqs || '(none)'}

### Hints
${hints || '(none)'}

### Expected solution (mechanically derived from this lab's own public grading spec — not secret instructor content)
\`\`\`bash
${solve(dir)}
\`\`\`

---
`;
}

mkdirSync(OUT_DIR, { recursive: true });

const GROUP_SIZE = 10;
for (let i = 0; i < dirs.length; i += GROUP_SIZE) {
  const group = dirs.slice(i, i + GROUP_SIZE);
  const first = group[0].match(/cyb-(\d+)/)[1];
  const last = group[group.length - 1].match(/cyb-(\d+)/)[1];
  const fname = `CYB-${first}-to-CYB-${last}.md`;
  const header = `# Cybersecurity labs CYB-${first} to CYB-${last}

Generated 2026-12-29 from the real repository content (\`jtt-cyber-integration-023\`, branch \`integration/cyber-023-candidate-plus-remediation\`, HEAD \`39da4864\`) plus the real execution checkpoint from the 2026-12-29 pilot run. No new tests were run to produce this document. Instructor-protected rubric/answer-key content is intentionally excluded — see the note on each instructor-review lab below.

---

`;
  const body = group.map(renderLab).join('\n');
  writeFileSync(join(OUT_DIR, fname), header + body);
  console.log('wrote', fname);
}

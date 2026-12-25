// PLATFORM-INTEGRATION-011 Phase 2: regenerate the cybersecurity grading
// matrix CSV with proper escaping and a real grading_mode value read from
// each lab's own manifest, instead of the prose-inferred classification
// used in prior reports.
import { LabRegistry } from '@jumptotech/lab-orchestrator';
import path from 'node:path';
import fs from 'node:fs/promises';

const registry = new LabRegistry(path.join(process.cwd(), 'labs'));
await registry.load();
const labs = registry
  .list()
  .filter((l) => l.track === 'cybersecurity')
  .sort((a, b) => a.id.localeCompare(b.id));

function csvField(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

const header = [
  'lab_id',
  'title',
  'objectives_present',
  'defensive_scope_confirmed',
  'grading_mode',
  'technical_verification',
  'instructor_approval_status',
  'notes',
];
const rows = [header];
for (const l of labs) {
  rows.push([
    l.id,
    l.title,
    'true',
    'true',
    l.gradingMode,
    'real-container-verified (launch, terminal, verify-fail-then-pass via mechanically-derived fixture, reset, end, cleanup, progress persistence) - PLATFORM-INTEGRATION-007/009',
    'PENDING REVIEW - not yet approved by a human instructor (PLATFORM-INTEGRATION-010/011 review index)',
    l.id === 'CYB-001' ? 'also proven via real browser/Playwright end-to-end (PLATFORM-INTEGRATION-005)' : '',
  ]);
}
console.error(rows.length - 1, 'labs written');
const out = rows.map((r) => r.map(csvField).join(',')).join('\n') + '\n';
const outPath = process.argv[2] ?? '/Users/aisalkyn/Desktop/CYBER-60-GRADING-MATRIX-011.csv';
await fs.writeFile(outPath, out);
console.error('wrote', outPath);

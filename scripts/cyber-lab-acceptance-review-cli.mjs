#!/usr/bin/env node
// CYBER-RELEASE-001: faculty acceptance review for the 60-lab cybersecurity catalog.
// Distinct from scripts/cyber-instructor-review-cli.mjs (which reviews draft instructor
// *guides*); this tool records a faculty member's actual accept/reject decision on each
// LAB itself before it is enabled for real students.
//
// Operates entirely on an external, non-git directory, same safety model as the existing
// instructor-guide reviewer: every lab starts "Pending Review" and NOTHING in this script,
// or anywhere else in this repository, may set a lab to "Approved" except a human typing the
// `review` command below. CI/tests must never call this script to fabricate approval.
//
// Usage:
//   node scripts/cyber-lab-acceptance-review-cli.mjs init
//   node scripts/cyber-lab-acceptance-review-cli.mjs list [--status Approved|Rejected|"Pending Review"]
//                                                          [--search 017|cyb-017|firewall] [--difficulty beginner|intermediate|advanced]
//                                                          [--missing-only]
//   node scripts/cyber-lab-acceptance-review-cli.mjs review <LAB-ID> <Approved|Rejected|"Pending Review"> <reviewer-name> ["comment"]
//   node scripts/cyber-lab-acceptance-review-cli.mjs export-csv <output-path>
//   node scripts/cyber-lab-acceptance-review-cli.mjs checklist <output-path.md>
//   node scripts/cyber-lab-acceptance-review-cli.mjs summary
//   node scripts/cyber-lab-acceptance-review-cli.mjs progress
//
// CYBER-RELEASE-004 additions (list/checklist/progress + metadata lookups): all
// read-only. They never write to _acceptance-index.json and never change a status.
// --missing-only and the checklist's "flags" column read
// scripts/cyber-faculty-quality-checks.mjs's report (regenerated on the fly, in
// memory, never cached to disk here) to surface missing-field/requirement
// indicators next to each lab without re-deriving that logic twice.

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import yaml from 'js-yaml';

const DIR = process.env.CYBER_LAB_ACCEPTANCE_DIR || '/Users/aisalkyn/cyber-lab-acceptance-001';
const INDEX_PATH = join(DIR, '_acceptance-index.json');
const LABS_DIR = process.env.CYBER_LABS_DIR || join(process.cwd(), 'labs/cybersecurity');
const VALID_STATUSES = ['Pending Review', 'Approved', 'Rejected'];

function discoverLabIds() {
  return readdirSync(LABS_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith('cyb-'))
    .map((e) => e.name)
    .sort();
}

// Lightweight metadata cache (id, title, difficulty) — read-only, used by
// list/checklist to support --search and --difficulty and to show faculty
// a human-readable title instead of just the directory slug.
function loadLabMeta(labDir) {
  try {
    const doc = yaml.load(readFileSync(join(LABS_DIR, labDir, 'lab.yaml'), 'utf8'));
    return { id: doc.id || null, title: doc.title || null, difficulty: doc.difficulty || null };
  } catch {
    return { id: null, title: null, difficulty: null };
  }
}

function matchesSearch(labDir, meta, term) {
  const t = term.toLowerCase();
  return (
    labDir.toLowerCase().includes(t) ||
    (meta.id && meta.id.toLowerCase().includes(t)) ||
    (meta.title && meta.title.toLowerCase().includes(t))
  );
}

// Re-derives Phase-3 quality findings in memory (never writes a file) so
// --missing-only / checklist can show "missing requirement" indicators.
// Falls back silently (treats as "no findings") if the checker can't be loaded —
// this is a convenience overlay, not the source of truth for grading or review.
async function loadQualityFindings() {
  try {
    const mod = await import('./cyber-faculty-quality-checks.mjs');
    return mod.checkAllLabs ? mod.checkAllLabs() : null;
  } catch {
    return null;
  }
}

function loadIndex() {
  if (!existsSync(INDEX_PATH)) {
    throw new Error(`No acceptance index found at ${INDEX_PATH} — run "init" first.`);
  }
  return JSON.parse(readFileSync(INDEX_PATH, 'utf8'));
}

function saveIndex(index) {
  index.version = (index.version || 0) + 1;
  index.generated_at = new Date().toISOString();
  mkdirSync(dirname(INDEX_PATH), { recursive: true, mode: 0o700 });
  writeFileSync(INDEX_PATH, JSON.stringify(index, null, 2), { mode: 0o600 });
}

const [, , cmd, ...rest] = process.argv;

await main();

async function main() {

if (cmd === 'init') {
  if (existsSync(INDEX_PATH)) {
    console.error(`Index already exists at ${INDEX_PATH} — refusing to overwrite existing review state.`);
    process.exit(1);
  }
  const labIds = discoverLabIds();
  if (labIds.length === 0) {
    console.error(`No cyb-* lab directories found under ${LABS_DIR}`);
    process.exit(1);
  }
  const index = { version: 0, generated_at: new Date().toISOString(), labs: {} };
  for (const id of labIds) {
    // Every lab starts Pending Review. No code path sets this to Approved.
    index.labs[id] = { status: 'Pending Review', reviewer: null, reviewed_at: null, comment: null, history: [] };
  }
  saveIndex(index);
  console.log(`Initialized ${labIds.length} labs as "Pending Review" at ${INDEX_PATH}`);
} else if (cmd === 'list') {
  const index = loadIndex();
  const arg = (flag) => { const i = rest.indexOf(flag); return i >= 0 ? rest[i + 1] : null; };
  const statusFilter = arg('--status');
  const searchTerm = arg('--search');
  const difficultyFilter = arg('--difficulty');
  const missingOnly = rest.includes('--missing-only');

  const quality = missingOnly ? await loadQualityFindings() : null;
  const missingDirs = new Set(
    (quality?.labs || []).filter((l) => l.classification !== 'READY FOR INSTRUCTOR REVIEW').map((l) => l.dir)
  );

  for (const [labId, entry] of Object.entries(index.labs).sort()) {
    const meta = loadLabMeta(labId);
    if (statusFilter && entry.status !== statusFilter) continue;
    if (difficultyFilter && meta.difficulty !== difficultyFilter) continue;
    if (searchTerm && !matchesSearch(labId, meta, searchTerm)) continue;
    if (missingOnly && !missingDirs.has(labId)) continue;
    const flagMark = missingDirs.has(labId) ? ' [has findings — see quality-checks]' : '';
    console.log(
      `${labId}\t${meta.id ?? '-'}\t${meta.difficulty ?? '-'}\t${entry.status}\treviewer=${entry.reviewer ?? '-'}\tat=${entry.reviewed_at ?? '-'}\tcomment=${entry.comment ?? '-'}${flagMark}`
    );
  }
  const counts = Object.values(index.labs).reduce((acc, e) => { acc[e.status] = (acc[e.status] || 0) + 1; return acc; }, {});
  console.log('\nTotals:', JSON.stringify(counts));
} else if (cmd === 'progress') {
  const index = loadIndex();
  const total = Object.keys(index.labs).length;
  const decided = Object.values(index.labs).filter((e) => e.status !== 'Pending Review').length;
  const approved = Object.values(index.labs).filter((e) => e.status === 'Approved').length;
  const pct = total ? Math.round((decided / total) * 100) : 0;
  console.log(`Review progress: ${decided}/${total} decided (${pct}%) — ${approved} Approved`);
  const bar = '#'.repeat(Math.round(pct / 5)).padEnd(20, '-');
  console.log(`[${bar}] ${pct}%`);
} else if (cmd === 'checklist') {
  const [outPath] = rest;
  if (!outPath) {
    console.error('Usage: checklist <output-path.md>');
    process.exit(1);
  }
  const index = loadIndex();
  const quality = await loadQualityFindings();
  const findingsByDir = new Map((quality?.labs || []).map((l) => [l.dir, l]));

  const lines = [
    '# Faculty review checklist — CYB-001..060',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    '> Read-only export. No status here was set by this script — each row reflects',
    '> a human decision already recorded via the `review` command, or "Pending Review"',
    '> if no human has decided yet.',
    '',
    '| Lab | Title | Difficulty | Faculty status | Reviewer | Automated findings |',
    '|---|---|---|---|---|---|',
  ];
  for (const [labId, entry] of Object.entries(index.labs).sort()) {
    const meta = loadLabMeta(labId);
    const f = findingsByDir.get(labId);
    const findingsCell = !f || f.classification === 'READY FOR INSTRUCTOR REVIEW'
      ? 'none'
      : `${f.classification} (${f.findings.length})`;
    lines.push(
      `| ${meta.id ?? labId} | ${meta.title ?? ''} | ${meta.difficulty ?? ''} | ${entry.status} | ${entry.reviewer ?? ''} | ${findingsCell} |`
    );
  }
  writeFileSync(outPath, lines.join('\n') + '\n');
  console.log(`Checklist exported: ${outPath}`);
} else if (cmd === 'review') {
  const [labId, status, reviewer, comment] = rest;
  if (!labId || !VALID_STATUSES.includes(status) || !reviewer) {
    console.error(`Usage: review <LAB-ID> <${VALID_STATUSES.join('|')}> <reviewer-name> ["comment"]`);
    process.exit(1);
  }
  const index = loadIndex();
  if (!index.labs[labId]) {
    console.error(`Unknown lab id: ${labId}`);
    process.exit(1);
  }
  const now = new Date().toISOString();
  index.labs[labId].status = status;
  index.labs[labId].reviewer = reviewer;
  index.labs[labId].reviewed_at = now;
  index.labs[labId].comment = comment || null;
  index.labs[labId].history.push({ status, reviewer, at: now, comment: comment || null });
  saveIndex(index);
  console.log(`${labId} -> ${status} (reviewer: ${reviewer})`);
} else if (cmd === 'export-csv') {
  const [outPath] = rest;
  if (!outPath) {
    console.error('Usage: export-csv <output-path>');
    process.exit(1);
  }
  const index = loadIndex();
  const rows = ['lab_id,status,reviewer,reviewed_at,comment'];
  for (const [labId, e] of Object.entries(index.labs).sort()) {
    const esc = (s) => (s == null ? '' : `"${String(s).replace(/"/g, '""')}"`);
    rows.push([labId, e.status, esc(e.reviewer), e.reviewed_at ?? '', esc(e.comment)].join(','));
  }
  writeFileSync(outPath, rows.join('\n') + '\n');
  console.log(`Exported ${Object.keys(index.labs).length} rows to ${outPath}`);
} else if (cmd === 'summary') {
  const index = loadIndex();
  const total = Object.keys(index.labs).length;
  const counts = Object.values(index.labs).reduce((acc, e) => { acc[e.status] = (acc[e.status] || 0) + 1; return acc; }, {});
  console.log(`Total labs: ${total}`);
  for (const s of VALID_STATUSES) console.log(`  ${s}: ${counts[s] || 0}`);
  const ready = (counts['Approved'] || 0) === total;
  console.log(ready ? 'ALL LABS APPROVED' : `NOT READY — ${total - (counts['Approved'] || 0)} lab(s) not yet Approved`);
} else {
  console.error(
    'Usage: init | list [--status S] [--search term] [--difficulty D] [--missing-only] | ' +
    'review <LAB-ID> <status> <reviewer-name> ["comment"] | export-csv <path> | checklist <path.md> | ' +
    'summary | progress'
  );
  process.exit(1);
}

}

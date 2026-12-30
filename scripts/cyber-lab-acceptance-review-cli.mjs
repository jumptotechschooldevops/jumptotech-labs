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
//   node scripts/cyber-lab-acceptance-review-cli.mjs review <LAB-ID> <Approved|Rejected|"Pending Review"> <reviewer-name> ["comment"]
//   node scripts/cyber-lab-acceptance-review-cli.mjs export-csv <output-path>
//   node scripts/cyber-lab-acceptance-review-cli.mjs summary

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';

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
  const statusFilterIdx = rest.indexOf('--status');
  const statusFilter = statusFilterIdx >= 0 ? rest[statusFilterIdx + 1] : null;
  for (const [labId, entry] of Object.entries(index.labs).sort()) {
    if (statusFilter && entry.status !== statusFilter) continue;
    console.log(`${labId}\t${entry.status}\treviewer=${entry.reviewer ?? '-'}\tat=${entry.reviewed_at ?? '-'}\tcomment=${entry.comment ?? '-'}`);
  }
  const counts = Object.values(index.labs).reduce((acc, e) => { acc[e.status] = (acc[e.status] || 0) + 1; return acc; }, {});
  console.log('\nTotals:', JSON.stringify(counts));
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
  console.error('Usage: init | list [--status S] | review <LAB-ID> <status> <reviewer-name> ["comment"] | export-csv <path> | summary');
  process.exit(1);
}

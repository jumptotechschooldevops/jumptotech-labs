#!/usr/bin/env node
// PLATFORM-INTEGRATION-010 Phase 5: private local review workflow for draft instructor guides.
// Operates entirely on an external, non-git directory. This script and its logic are safe to
// commit; the guides and the review index itself must never be committed or served to students.
//
// Usage:
//   node scripts/cyber-instructor-review-cli.mjs list
//   node scripts/cyber-instructor-review-cli.mjs review <LAB-ID> <Approved|Needs Revision|Pending Review> <reviewer-name> ["note"]
//
// Only a human invoking this CLI directly sets a status. Nothing in this repository or its
// test suites may call this script to set "Approved" automatically.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIR = process.env.CYBER_INSTRUCTOR_DRAFTS_DIR || '/Users/aisalkyn/cyber-instructor-drafts-009';
const INDEX_PATH = join(DIR, '_review-index.json');
const VALID_STATUSES = ['Pending Review', 'Approved', 'Needs Revision'];

function loadIndex() {
  if (!existsSync(INDEX_PATH)) {
    throw new Error(`No review index found at ${INDEX_PATH}`);
  }
  return JSON.parse(readFileSync(INDEX_PATH, 'utf8'));
}

function saveIndex(index) {
  index.version = (index.version || 0) + 1;
  index.generated_at = new Date().toISOString();
  writeFileSync(INDEX_PATH, JSON.stringify(index, null, 2), { mode: 0o600 });
}

const [, , cmd, ...rest] = process.argv;

if (cmd === 'list') {
  const index = loadIndex();
  for (const [labId, entry] of Object.entries(index.labs).sort()) {
    console.log(`${labId}\t${entry.status}\treviewer=${entry.reviewer ?? '-'}\tat=${entry.reviewed_at ?? '-'}`);
  }
  const counts = Object.values(index.labs).reduce((acc, e) => { acc[e.status] = (acc[e.status] || 0) + 1; return acc; }, {});
  console.log('\nTotals:', JSON.stringify(counts));
} else if (cmd === 'review') {
  const [labId, status, reviewer, note] = rest;
  if (!labId || !VALID_STATUSES.includes(status) || !reviewer) {
    console.error(`Usage: review <LAB-ID> <${VALID_STATUSES.join('|')}> <reviewer-name> ["note"]`);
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
  index.labs[labId].history.push({ status, reviewer, at: now, note: note || null });
  saveIndex(index);
  console.log(`${labId} -> ${status} (reviewer: ${reviewer})`);
} else {
  console.error('Usage: list | review <LAB-ID> <status> <reviewer-name> ["note"]');
  process.exit(1);
}

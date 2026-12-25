#!/usr/bin/env node
// PLATFORM-INTEGRATION-006 Phase 1: machine-readable inventory of all labs.
// Read-only. No container work. Writes CSV to the path given as argv[2].
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import yaml from 'js-yaml';

const tracks = ['ansible', 'aws', 'cicd', 'cs', 'cybersecurity', 'docker', 'kubernetes', 'linux', 'networking', 'terraform'];
const rows = [];
const seenIds = new Map();
const seenTitles = new Map();

for (const track of tracks) {
  const trackDir = join('labs', track);
  const entries = readdirSync(trackDir, { withFileTypes: true }).filter((e) => e.isDirectory());
  for (const entry of entries) {
    const labDir = join(trackDir, entry.name);
    const manifestPath = join(labDir, 'lab.yaml');
    let notes = [];
    let m = {};
    if (!existsSync(manifestPath)) {
      notes.push('MISSING lab.yaml');
      rows.push({ track, lab_id: '', title: entry.name, difficulty: '', est_minutes: '', prerequisites: '', has_objectives: false, has_grading_config: false, instructor_review_required: '', broken_refs: '', notes: notes.join(';') });
      continue;
    }
    try {
      m = yaml.load(readFileSync(manifestPath, 'utf8')) || {};
    } catch (e) {
      notes.push('YAML PARSE ERROR: ' + e.message.slice(0, 80));
    }
    const id = m.id || '';
    const title = m.title || '';
    const difficulty = m.difficulty || '';
    const est = m.duration_minutes ?? '';
    const prereq = Array.isArray(m.prerequisites) ? m.prerequisites.join('|') : (m.prerequisites || '');
    const hasObjectives = Array.isArray(m.objectives) && m.objectives.length > 0;
    // grading config: this repo grades via a separate verifier config, often inline under `task`/`checks`
    // or a sibling file. Check common patterns.
    const reqs = Array.isArray(m.requirements) ? m.requirements : [];
    const hasGrading = reqs.length > 0;
    const reviewRequired = reqs.some((r) => r?.instructor_review === true || r?.review === 'manual' || m.task?.instructor_review === true) ? 'yes' : 'no';
    // broken refs: prerequisites pointing at an id that doesn't exist anywhere in the catalog (checked in pass 2)
    if (id) {
      if (seenIds.has(id)) notes.push(`DUPLICATE ID with ${seenIds.get(id)}`);
      else seenIds.set(id, labDir);
    } else {
      notes.push('MISSING id field');
    }
    if (title) {
      if (seenTitles.has(title)) notes.push(`DUPLICATE TITLE with ${seenTitles.get(title)}`);
      else seenTitles.set(title, labDir);
    }
    if (!difficulty) notes.push('missing difficulty');
    if (est === '' || est === null) notes.push('missing duration_minutes');
    if (!hasObjectives) notes.push('missing objectives');
    if (!hasGrading) notes.push('no obvious grading config (manual check needed)');
    const envProvider = m.environment?.provider || '';
    if (!envProvider) notes.push('missing environment.provider');
    rows.push({ track, lab_id: id, title, difficulty, est_minutes: est, prerequisites: prereq, has_objectives: hasObjectives, has_grading_config: hasGrading, instructor_review_required: reviewRequired, provider: envProvider, broken_refs: '', notes: notes.join(';') });
  }
}

// pass 2: broken prerequisite references
const allIds = new Set([...seenIds.keys()]);
for (const r of rows) {
  if (!r.prerequisites) continue;
  const missing = r.prerequisites.split('|').filter((p) => p && !allIds.has(p));
  if (missing.length) r.broken_refs = missing.join('|');
}

const header = ['track', 'lab_id', 'title', 'difficulty', 'est_minutes', 'prerequisites', 'has_objectives', 'has_grading_config', 'instructor_review_required', 'provider', 'broken_refs', 'notes'];
const csv = [header.join(',')].concat(
  rows.map((r) => header.map((h) => {
    const v = r[h] ?? '';
    const s = String(v).replace(/"/g, '""');
    return /[,"\n]/.test(s) ? `"${s}"` : s;
  }).join(','))
).join('\n');

writeFileSync(process.argv[2], csv);
console.log(`rows: ${rows.length}`);
console.log(`labs with notes (issues): ${rows.filter(r => r.notes).length}`);
console.log(`labs with broken_refs: ${rows.filter(r => r.broken_refs).length}`);
console.log(`duplicate ids: ${rows.filter(r => r.notes.includes('DUPLICATE ID')).length}`);

#!/usr/bin/env node
// CYBER-RELEASE-004: independent, read-only educational-quality checks for the 60-lab
// cybersecurity catalog. Separate from scripts/validate-labs.ts (which validates the
// platform-wide catalog schema/grading contract): this script checks faculty-facing
// educational concerns — unique/sequential identifiers, required explanatory fields,
// instructions-vs-grading consistency, broken file references, safe/sandboxed
// environments, and prerequisite ordering.
//
// Never writes anything. Never touches scripts/cyber-lab-acceptance-review-cli.mjs's
// review-state index, and never assigns a lab any approval status — it only reports
// facts a human reviewer can use.
//
// Usage:
//   node scripts/cyber-faculty-quality-checks.mjs [--json <output-path>]

import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..');
const LABS_DIR = join(REPO_ROOT, 'labs/cybersecurity');
const VALID_DIFFICULTIES = ['beginner', 'intermediate', 'advanced'];
const VALID_GRADING_MODES = ['automatic', 'hybrid', 'instructor_review'];
const UNSAFE_PROVIDER_HINTS = ['aws', 'gcp', 'azure', 'ec2', 'production'];

function discoverLabDirs() {
  return readdirSync(LABS_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith('cyb-'))
    .map((e) => e.name)
    .sort();
}

function loadLab(dir) {
  const path = join(LABS_DIR, dir, 'lab.yaml');
  if (!existsSync(path)) return { dir, error: 'lab.yaml missing' };
  try {
    return { dir, path, doc: yaml.load(readFileSync(path, 'utf8')) };
  } catch (e) {
    return { dir, error: `YAML parse error: ${e.message}` };
  }
}

function checkLab({ dir, path, doc, error }) {
  const findings = [];
  const flag = (severity, message) => findings.push({ severity, message });

  if (error) {
    flag('blocked', error);
    return { dir, id: null, findings };
  }

  const id = doc.id;
  const expectedNum = dir.match(/^cyb-(\d+)-/)?.[1];
  if (!id || !/^CYB-\d{3}$/.test(id)) flag('blocked', `Missing or malformed id: ${id}`);
  else if (expectedNum && String(Number(expectedNum)).padStart(3, '0') !== id.slice(4)) {
    flag('correction', `id ${id} does not match directory number cyb-${expectedNum}`);
  }

  if (!doc.title) flag('correction', 'Missing title');
  if (!doc.difficulty || !VALID_DIFFICULTIES.includes(doc.difficulty)) {
    flag('correction', `Invalid or missing difficulty: ${doc.difficulty}`);
  }
  if (!doc.grading_mode || !VALID_GRADING_MODES.includes(doc.grading_mode)) {
    flag('correction', `Invalid or missing grading_mode: ${doc.grading_mode}`);
  }
  if (!doc.duration_minutes || doc.duration_minutes < 5 || doc.duration_minutes > 180) {
    flag('clarification', `Estimated completion time missing or implausible: ${doc.duration_minutes}`);
  }
  if (!doc.story || doc.story.trim().length < 20) {
    flag('clarification', 'Missing or too-short scenario/story (learners need context)');
  }
  if (!Array.isArray(doc.objectives) || doc.objectives.length === 0) {
    flag('blocked', 'Missing learning objectives');
  }
  if (!doc.task?.description || doc.task.description.trim().length < 20) {
    flag('blocked', 'Missing student-facing task instructions');
  }
  if (!Array.isArray(doc.requirements) || doc.requirements.length === 0) {
    flag('blocked', 'No grading requirements defined (success criteria absent)');
  }

  // Safe/isolated-environment check: provider must be declared and must not
  // reference a live cloud/production target. AWS-themed labs must be simulated.
  const provider = doc.environment?.provider;
  if (!provider) flag('correction', 'No environment.provider declared');
  const haystack = `${JSON.stringify(doc.environment || {})} ${doc.story || ''}`.toLowerCase();
  for (const hint of UNSAFE_PROVIDER_HINTS) {
    if (provider && String(provider).toLowerCase().includes(hint)) {
      flag('owner_decision', `environment.provider references "${hint}" — confirm this is simulated, not a live target`);
    }
  }
  if (/\breal (aws|account|credentials)\b/.test(haystack)) {
    flag('owner_decision', 'Story text may reference real cloud credentials/accounts — confirm fictional');
  }

  // Broken-reference check: every setup script and verify/requirement file path
  // referenced must resolve to something that exists (scripts) or is a plausible
  // in-sandbox absolute path (data files created by setup, not checkable here).
  for (const script of doc.setup?.seed_scripts || []) {
    const scriptPath = join(LABS_DIR, dir, script);
    if (!existsSync(scriptPath)) flag('blocked', `Referenced setup script missing: ${script}`);
  }

  // Prerequisite ordering: prerequisite CYB-### labs must have a strictly lower
  // number than this lab (no forward references / cycles).
  const selfNum = id && /^CYB-(\d{3})$/.test(id) ? Number(id.slice(4)) : null;
  for (const prereq of doc.prerequisites || []) {
    const m = /^CYB-(\d{3})$/.exec(prereq);
    if (m && selfNum != null && Number(m[1]) >= selfNum) {
      flag('correction', `Prerequisite ${prereq} does not precede this lab in sequence`);
    }
  }

  // Instructions-vs-grading consistency: every requirement's identifying "key"
  // (for file_key_value checks) should be named somewhere the student actually
  // sees it — either in the prose instructions/hints, or pre-filled as a
  // "KEY=" placeholder by the seed script the student edits in place. If
  // neither names it, the student has no way to know what field to produce.
  let seedText = '';
  for (const script of doc.setup?.seed_scripts || []) {
    const scriptPath = join(LABS_DIR, dir, script);
    if (existsSync(scriptPath)) seedText += readFileSync(scriptPath, 'utf8') + '\n';
  }
  const hintText = (doc.hints || []).map((h) => h.text || '').join(' ');
  const instructionText =
    (doc.task?.description || '') + ' ' + (doc.task?.summary || '') + ' ' + hintText + ' ' + seedText;
  for (const req of doc.requirements || []) {
    if (req.type === 'file_key_value' && req.key && !instructionText.includes(req.key)) {
      flag('blocked', `Requirement expects field "${req.key}" but it is named neither in instructions/hints nor pre-filled by the seed script — students cannot discover the expected field name`);
    }
  }

  return { dir, id, findings };
}

function classify(findings) {
  if (findings.some((f) => f.severity === 'blocked')) return 'REQUIRES CORRECTION';
  if (findings.some((f) => f.severity === 'owner_decision')) return 'REQUIRES OWNER DECISION';
  if (findings.some((f) => f.severity === 'correction')) return 'NEEDS CLARIFICATION';
  if (findings.some((f) => f.severity === 'clarification')) return 'NEEDS CLARIFICATION';
  return 'READY FOR INSTRUCTOR REVIEW';
}

// Pure, read-only: runs every check and returns the report object. Exported so
// other read-only tooling (the acceptance CLI, the dashboard) can reuse these
// findings in memory without shelling out or duplicating the check logic.
export function checkAllLabs() {
  const dirs = discoverLabDirs().filter((d) => existsSync(join(LABS_DIR, d, 'lab.yaml')));
  const results = dirs.map((dir) => checkLab(loadLab(dir)));

  // Catalog-wide checks: uniqueness + full 1..60 sequence coverage.
  const ids = results.map((r) => r.id).filter(Boolean);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  const idSet = new Set(ids);
  const missingNums = [];
  for (let n = 1; n <= 60; n++) {
    const want = `CYB-${String(n).padStart(3, '0')}`;
    if (!idSet.has(want)) missingNums.push(want);
  }

  const summary = { total: results.length, byClass: {} };
  for (const r of results) {
    const cls = classify(r.findings);
    r.classification = cls;
    summary.byClass[cls] = (summary.byClass[cls] || 0) + 1;
  }

  return {
    generated_at: new Date().toISOString(),
    total_labs: results.length,
    unique_ids: idSet.size === ids.length && ids.length === results.length,
    duplicate_ids: [...new Set(dupes)],
    missing_sequence_ids: missingNums,
    summary: summary.byClass,
    labs: results,
  };
}

function main() {
  const report = checkAllLabs();

  console.log(`Проверено лабораторий: ${report.total_labs}`);
  console.log(`Уникальные идентификаторы: ${report.unique_ids ? 'да' : 'НЕТ — дубликаты: ' + report.duplicate_ids.join(', ')}`);
  console.log(`Пропуски в нумерации CYB-001..060: ${report.missing_sequence_ids.length ? report.missing_sequence_ids.join(', ') : 'нет'}`);
  console.log('Распределение по статусу:');
  for (const [cls, n] of Object.entries(report.summary)) console.log(`  ${cls}: ${n}`);

  const jsonIdx = process.argv.indexOf('--json');
  if (jsonIdx >= 0 && process.argv[jsonIdx + 1]) {
    const outPath = process.argv[jsonIdx + 1];
    writeFileSync(outPath, JSON.stringify(report, null, 2));
    console.log(`\nJSON-отчёт записан: ${outPath}`);
  }

  const hasBlocking = report.labs.some((r) => r.classification === 'REQUIRES CORRECTION');
  process.exit(hasBlocking ? 1 : 0);
}

// Only run as a CLI when invoked directly — importing checkAllLabs() from
// another read-only tool must not trigger console output or process.exit.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}

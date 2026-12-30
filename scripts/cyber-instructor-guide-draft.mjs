#!/usr/bin/env node
// PLATFORM-INTEGRATION-009 Phase 2: generate a DRAFT instructor guide per
// cybersecurity lab from its own already-public lab.yaml fields (objectives,
// story, task, hints, requirement labels). This composes existing material
// into a reviewer-ready shape; it does not invent new secret content, and
// every output file is explicitly marked DRAFT / NOT YET APPROVED.
//
// Usage: node scripts/cyber-instructor-guide-draft.mjs <output-dir>
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import yaml from 'js-yaml';

const outDir = process.argv[2];
if (!outDir) {
  console.error('usage: cyber-instructor-guide-draft.mjs <output-dir>');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true, mode: 0o700 });

const dirs = readdirSync('labs/cybersecurity').filter(
  (d) => d !== 'track.yaml' && statSync(join('labs/cybersecurity', d)).isDirectory(),
);

let written = 0;
for (const d of dirs) {
  const doc = yaml.load(readFileSync(join('labs/cybersecurity', d, 'lab.yaml'), 'utf8'));
  const rubric = (doc.requirements || [])
    .map((r) => r.label)
    .filter(Boolean)
    .map((l) => `- [ ] ${l}`)
    .join('\n');
  const hints = (doc.hints || [])
    .map((h) => `  Level ${h.level}: ${h.text}`)
    .join('\n');
  const discussionMatch = /Interview practice[\s\S]*?(?:\n\n|$)/.exec(doc.task?.description || '');
  const discussion = discussionMatch ? discussionMatch[0].trim() : '(no built-in discussion prompt in this lab\'s task text -- add one before approval)';

  const md = `# ${doc.id} -- ${doc.title}
**STATUS: DRAFT -- NOT YET APPROVED.** Composed from this lab's own public
lab.yaml by scripts/cyber-instructor-guide-draft.mjs (PLATFORM-INTEGRATION-009).
Review and approve before relying on this for grading or instruction.

## Learning objectives
${(doc.objectives || []).map((o) => `- ${o}`).join('\n') || '(none declared)'}

## Scenario
${doc.story || '(none declared)'}

## Student task
${doc.task?.summary || ''}

${doc.task?.description || ''}

## Assessment rubric (derived from this lab's own grading requirements)
${rubric || '(no requirements declared)'}

## Expected observations / common student mistakes (from this lab's hints)
${hints || '(no hints declared)'}

## Grading-criteria explanation for the instructor
Automatic grading checks every box in the rubric above mechanically (file
permissions, file contents, or worksheet key=value answers, depending on the
lab) -- see the lab's own lab.yaml requirements block, which is the actual
source of truth the verifier runs. ${
    /instructor review|Interview practice/i.test(doc.task?.description || '')
      ? 'This lab additionally asks for an instructor-reviewed note or interview answer (see Discussion below) that automatic grading does not and cannot score -- that part is always a manual instructor judgment call.'
      : 'This lab appears to be fully auto-graded; confirm during review whether any manual judgment is still expected.'
  }

## Instructor discussion questions
${discussion}

## Difficulty / duration (as declared)
${doc.difficulty || '?'} / ${doc.duration_minutes || '?'} minutes. Prerequisites: ${(doc.prerequisites || []).join(', ') || 'none'}.
`;

  writeFileSync(join(outDir, `${doc.id}.md`), md, { mode: 0o600 });
  written++;
}
console.log(`wrote ${written} draft guides to ${outDir}`);

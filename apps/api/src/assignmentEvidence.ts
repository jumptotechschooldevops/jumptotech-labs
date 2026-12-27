import { createHash } from 'node:crypto';
import { checkId } from '@jumptotech/verifier';
import type { LabRegistry } from '@jumptotech/lab-orchestrator';
import curriculumReceipts from './cyberCurriculum020Receipts.json' with { type: 'json' };
import type { PostgresDatabase } from '@jumptotech/progress';

// Parsed definitions at e2235493; CYB-007 re-reviewed for JTT-CYBERSECURITY-CYB007-FIX-024
// after the curriculum-020 candidate strengthened its check (services/verifier/src/
// handlers/teaching-policy.ts: exact value+count match, no hardcoded Subsystem/optional
// allowance) and made every previously-implicit setting an explicit requirement line in
// labs/cybersecurity/cyb-007-secure-ssh-configuration-review/lab.yaml. Confirmed stricter,
// not weaker: services/verifier/test/cybersecurity.test.ts covers correct, commented-out,
// duplicated/overridden, and subsystem-missing/wrong-path cases for the new definition.
// Changes to instructions or requirements require a new review.
const reviewed = new Map([
  ['CYB-007', 'f66030126b767a46d340913ab16445ca0174000d3e20ca846cf43bd8f1fc11dd'],
  ['CYB-012', 'd24f0d99879f0b38096088af250a9487970d3ae96b11d7e8cccf727942555a5d'],
]);
// Editorial-only Curriculum-020 definitions keep the already-issued technical
// receipt. Each exact hash includes the lab ID and all verifier inputs.
const editorialReceipts: Readonly<Record<string, string>> = curriculumReceipts;
type Lab = ReturnType<LabRegistry['get']>;
export function rubricFor(lab: Lab) {
  // grading_mode (PLATFORM-INTEGRATION-011) is review-routing metadata, not part of
  // what this pin reviews. It defaults onto every lab's parsed object, so it must be
  // excluded here or the pin breaks for CYB-007/CYB-012 the moment the field exists,
  // even though their actual technical definition never changed.
  const { directory, sourcePath, grading_mode, ...definition } = lab;
  const expected = reviewed.get(lab.id);
  if (!expected || lab.track !== 'cybersecurity') return;
  const digest = createHash('sha256').update(JSON.stringify(definition)).digest('hex');
  if (digest === expected) return digest;
}

// A technical receipt can never enable automatic mode. Only rubricFor can do that.
// Keep the reviewed pair fail-closed if either definition changes.
export function technicalRubric(lab: Lab) {
  if (lab.track !== 'cybersecurity') return;
  if (reviewed.has(lab.id)) return rubricFor(lab);
  const { directory, sourcePath, grading_mode, ...definition } = lab;
  const digest = createHash('sha256').update('technical-only/v1/').update(JSON.stringify(definition)).digest('hex');
  return editorialReceipts[digest] ?? digest;
}

// Instructor triage only. Compare a lab-scoped citation line to the verified
// extract without exposing the expected IDs or grading the accompanying prose.
export function reviewEvidence(lab: Lab, notes: string) {
  const extract = lab.requirements.find(r =>
    r.type === 'file_content' && r.comparison === 'record_lines' && r.path.endsWith('/selection.txt'));
  const summary = { lab: lab.id, checks: lab.requirements.length };
  if (extract?.type !== 'file_content' || !extract.equals) return summary;
  const ids = new Set(extract.equals.trim().split(/\r?\n/).map(row => row.split(/\s+/)[0]));
  const lines = notes.split(/\r?\n/).map(row => row.trim()).filter(row => row.startsWith(lab.id + ':'));
  const given = lines[0]?.slice(lab.id.length + 1).split(',').map(id => id.trim()) ?? [];
  const match = lines.length === 1 && given.length === ids.size &&
    new Set(given).size === ids.size && given.every(id => ids.has(id));
  return { ...summary, citations: !lines.length ? 'missing' : match ? 'match' : 'review' };
}

export async function captureEvidence(
  db: PostgresDatabase,
  lab: Lab,
  attemptId: string,
  sessionId: string,
  checks: readonly { id: string; status: string }[],
) {
  const rubric = technicalRubric(lab);
  if (
    !rubric ||
    !checks.length ||
    checks.length !== lab.requirements.length ||
    !lab.requirements.every((r, i) => checks[i]?.id === checkId(r, i) && checks[i]?.status === 'pass')
  )
    return;
  await db.query(
    `INSERT INTO assignment_evidence(attempt_id,rubric)
     SELECT attempt_id,$2 FROM lab_attempts
     WHERE attempt_id=$1 AND lab_id=$3 AND track='cybersecurity' AND session_id=$4
       AND status='PASSED' AND check_count>0
     ON CONFLICT (attempt_id) DO NOTHING`,
    [attemptId, rubric, lab.id, sessionId],
  );
}

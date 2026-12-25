import { createHash } from 'node:crypto';
import type { LabRegistry } from '@jumptotech/lab-orchestrator';
import type { PostgresDatabase } from '@jumptotech/progress';

// Parsed definitions at e2235493. Changes to instructions or requirements require a new review.
const reviewed = new Map([
  ['CYB-007', '0c5a226925f6e337f5be08b00b0ebab1ee4671d634f2a09b76587452180bfe6d'],
  ['CYB-012', 'd24f0d99879f0b38096088af250a9487970d3ae96b11d7e8cccf727942555a5d'],
]);
type Lab = ReturnType<LabRegistry['get']>;
export function rubricFor(lab: Lab) {
  const { directory, sourcePath, ...definition } = lab;
  const expected = reviewed.get(lab.id);
  if (!expected || lab.track !== 'cybersecurity') return;
  const digest = createHash('sha256').update(JSON.stringify(definition)).digest('hex');
  if (digest === expected) return digest;
}

export async function captureEvidence(
  db: PostgresDatabase,
  lab: Lab,
  attemptId: string,
  sessionId: string,
  checks: readonly { status: string }[],
) {
  const rubric = rubricFor(lab);
  if (
    !rubric ||
    !checks.length ||
    checks.length !== lab.requirements.length ||
    !checks.every((c) => c.status === 'pass')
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

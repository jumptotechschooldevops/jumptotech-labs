import { createHash } from 'node:crypto';
import type { LabRegistry } from '@jumptotech/lab-orchestrator';
import type { PostgresDatabase } from '@jumptotech/progress';

// Parsed definitions at 69bf1f95. Changes to instructions or requirements require a new review.
const reviewed = new Map([
  ['CYB-004', '3775c09c0e7fbd868d3b0bb21860909b807f34efa9bc1cfd858bb5b246d7b4c8'],
  ['CYB-012', '4f43bc047d06198663e390c35a05cd655b75db966e0680a91eafa9440a7bd2df'],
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

/** The Terraform catalog from the last evidenced production source, 0503267b. */
const LEGACY_IDS = [
  'TF-001', 'TF-002', 'TF-003', 'TF-004', 'TF-005', 'TF-006',
  'TF-011', 'TF-012', 'TF-016', 'TF-017', 'TF-018', 'TF-025', 'TF-026',
] as const;
const LAB_ID = /^TF-[0-9]{3}$/;
const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const ROLLOUT_REASON = 'This Terraform lab is not yet available to your account.';

interface Lab {
  id: string;
  track: string;
}

export class TerraformRollout {
  constructor(
    private readonly mode: 'closed' | 'cohort' | 'open' = 'closed',
    private readonly existing: ReadonlySet<string> = new Set(LEGACY_IDS),
    private readonly cohort: ReadonlySet<string> = new Set(),
  ) {}

  permits(lab: Lab, userId?: string): boolean {
    return lab.track !== 'terraform' || this.existing.has(lab.id) ||
      this.mode === 'open' || (this.mode === 'cohort' && userId !== undefined && this.cohort.has(userId));
  }
}

export const DEFAULT_TERRAFORM_ROLLOUT = new TerraformRollout();

function readList(raw: string | undefined, pattern: RegExp, name: string): ReadonlySet<string> {
  const values = raw?.trim() ? raw.split(',').map((value) => value.trim()) : [];
  if (values.some((value) => !pattern.test(value)) || new Set(values).size !== values.length) {
    throw new Error(`Invalid ${name}: must be a comma-separated list of unique identifiers`);
  }
  return new Set(values);
}

export function loadTerraformRollout(env: NodeJS.ProcessEnv): TerraformRollout {
  const mode = env.TERRAFORM_NEW_LABS_MODE?.trim() || 'closed';
  if (mode !== 'closed' && mode !== 'cohort' && mode !== 'open') {
    throw new Error('TERRAFORM_NEW_LABS_MODE must be closed, cohort or open');
  }
  const existing = readList(env.TERRAFORM_EXISTING_LAB_IDS, LAB_ID, 'TERRAFORM_EXISTING_LAB_IDS');
  const cohort = readList(env.TERRAFORM_NEW_LABS_COHORT_IDS, USER_ID, 'TERRAFORM_NEW_LABS_COHORT_IDS');
  if (mode === 'cohort' && (cohort.size === 0 || cohort.size > 5)) {
    throw new Error('Terraform cohort mode requires one to five existing account IDs');
  }
  return new TerraformRollout(mode, new Set([...LEGACY_IDS, ...existing]), cohort);
}

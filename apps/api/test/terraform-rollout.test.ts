import { describe, expect, it } from 'vitest';
import { loadTerraformRollout } from '../src/access/terraform-rollout.js';

const newLab = { id: 'TF-007', track: 'terraform' };
const admitted = '00000000-0000-4000-8000-000000000010';
const outside = '00000000-0000-4000-8000-000000000011';

describe('Terraform rollout gate', () => {
  it('preserves historical labs including the non-contiguous IDs', () => {
    const gate = loadTerraformRollout({});
    expect(gate.permits({ id: 'TF-001', track: 'terraform' }, outside)).toBe(true);
    expect(gate.permits({ id: 'TF-026', track: 'terraform' }, outside)).toBe(true);
    expect(gate.permits({ id: 'CYB-001', track: 'cybersecurity' }, outside)).toBe(true);
    expect(gate.permits(newLab, outside)).toBe(false);
  });

  it('requires explicit cohort enrollment and does not infer identity from role or email', () => {
    const gate = loadTerraformRollout({
      TERRAFORM_NEW_LABS_MODE: 'cohort',
      TERRAFORM_NEW_LABS_COHORT_IDS: admitted,
    });
    expect(gate.permits(newLab, admitted)).toBe(true);
    expect(gate.permits(newLab, outside)).toBe(false);
    expect(gate.permits(newLab)).toBe(false);
  });

  it('supports an audited expanded baseline and explicit public rollout', () => {
    expect(loadTerraformRollout({ TERRAFORM_EXISTING_LAB_IDS: 'TF-007' }).permits(newLab)).toBe(true);
    expect(loadTerraformRollout({ TERRAFORM_NEW_LABS_MODE: 'open' }).permits(newLab)).toBe(true);
    expect(loadTerraformRollout({
      TERRAFORM_NEW_LABS_MODE: 'closed', TERRAFORM_NEW_LABS_COHORT_IDS: admitted,
    }).permits(newLab, admitted)).toBe(false);
  });

  it('rejects invalid or empty active cohort configuration', () => {
    expect(() => loadTerraformRollout({ TERRAFORM_NEW_LABS_MODE: 'cohort' })).toThrow();
    expect(() => loadTerraformRollout({
      TERRAFORM_NEW_LABS_MODE: 'cohort', TERRAFORM_NEW_LABS_COHORT_IDS: 'student@example.invalid',
    })).toThrow();
    expect(() => loadTerraformRollout({ TERRAFORM_NEW_LABS_MODE: 'enabled' })).toThrow();
    expect(() => loadTerraformRollout({ TERRAFORM_EXISTING_LAB_IDS: 'CYB-001' })).toThrow();
    expect(() => loadTerraformRollout({ TERRAFORM_EXISTING_LAB_IDS: 'TF-007,TF-007' })).toThrow();
  });
});

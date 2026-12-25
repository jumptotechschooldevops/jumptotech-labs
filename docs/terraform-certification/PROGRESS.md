# Build checkpoints

37 units and 185 checks. Historical snapshot recovered. Two 404s archived. No blocking dependency. Each row passed parsing and ID checks. Rebuild with `python3 -B scripts/terraform-certification/build.py` after appending source rows. Complete bank, interviews, partition, validation and reports in order.

- Recovery — 25 practice, 0 interviews. Remaining 275 practice and 150 interviews.
- Recovery — 50 practice, 0 interviews. Remaining 250 practice and 150 interviews.
- Recovery — 75 practice, 0 interviews. Remaining 225 practice and 150 interviews.
- Recovery — 100 practice, 0 interviews. Remaining 200 practice and 150 interviews.
- Certification — 125 practice, 0 interviews. Remaining 175 practice and 150 interviews.
- Certification — 150 practice, 0 interviews. Remaining 150 practice and 150 interviews.
- Certification — 175 practice, 0 interviews. Remaining 125 practice and 150 interviews.
- Certification — 200 practice, 0 interviews. Remaining 100 practice and 150 interviews.
- Certification — 225 practice, 0 interviews. Remaining 75 practice and 150 interviews.
- Certification — 250 practice, 0 interviews. Remaining 50 practice and 150 interviews.
- Certification — 275 practice, 0 interviews. Remaining 25 practice and 150 interviews.
- Certification — 300 practice, 0 interviews. Remaining 0 practice and 150 interviews.
- Interviews — 300 practice, 25 interviews. Remaining 0 practice and 125 interviews.
- Interviews — 300 practice, 50 interviews. Remaining 0 practice and 100 interviews.
- Interviews — 300 practice, 75 interviews. Remaining 0 practice and 75 interviews.
- Interviews — 300 practice, 100 interviews. Remaining 0 practice and 50 interviews.
- Interviews — 300 practice, 125 interviews. Remaining 0 practice and 25 interviews.
- Interviews — 300 practice, 150 interviews. Remaining 0 practice and 0 interviews.

## Current phase — delivered for independent review

All eight implementation phases completed. The 18 batch checkpoints above cover 300 practice items and 150 interviews. The final draft includes 37 units, 185 checks, all 37 objective mappings, five 60-item forms, five recommendation modes and nine reports.

The build, scoring and structural tests passed. Terraform fmt parsed 33 fragments. The public reference check returned HTTP 200 for all 103 active URLs. Two historical 404s remain quarantined. No implementation dependency is blocked. The separate TF-014 deployment issue limits lab recommendations.

To continue from the repository root, run `python3 -B scripts/terraform-certification/build.py` followed by `python3 -B scripts/terraform-certification/validate.py --hcl`. Start editorial review with review/status.json and the correction list in review/edits.json under content/terraform-certification. Verify against Terraform 1.12, review key accuracy and pilot the forms before releasing. See 08-integration-guide.md for source editing and server integration. No independent educational approval has been recorded.

## TF-CERTIFICATION-001A — local checkpoint

Reviewed 37 units, 185 checks, 300 practice items, 150 prompts, five forms, 37 objectives and five recommendation modes. Fixed drift and migration wording, lab eligibility and review gating. The extended validator passed all scoring combinations and shuffled answer checks. The local sandbox runs 1.9.8 while the course targets 1.12. The draft review queue remains intact. Continue with independent subject-matter review and isolated version testing described in 07-validation-results.md. Rebuild and validate using the preceding commands before approving any revised content.

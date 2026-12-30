# Historical validation before CYBER-EXPANSION-004

See [current results](27-remediation-results.md) for the remediated version.

Each row combines a completed Chromium workflow with the matching
PostgreSQL progress and passed-attempt records observed after restarting
both the API and database. The checks column counts Verify submissions
in a successful attempt, not individual requirements. Two students completed
007 because a separate regression repeated it. Two completed 023 after a
teardown wait expired on the first run. No row relies on fixtures alone.

- **Browser** includes local OIDC, launch, terminal, initial rejection, hint, solution, successful grade, reload, end and a progress read. For 001 the first launch continued in the same student's browser after the runner corrected its session identifier handling.
- **Partial** means another live Verify with just the source extract or just the incident report. A dash means that variant was tested in fixtures only in this run.
- **Fixtures** cover successful, wrong and incomplete submissions. For 001–020 these are requirement mutations. For 021–059 they use independent row selections and answers stored separately from the definitions. For 060 they alter both reports. These tests cannot judge narrative quality.
- **Peer** marks a separate signed-in context testing denial of cross-student actions. A dash means no lab-specific peer probe. Student counts include only distinct students with a passing attempt.
- The 40-lab checkpoint was exercised first. CYB-007 was rechecked after hardening. The last 20 ran with all 60 loaded. All 60 went through final catalog and verifier validation.

| Lab | Browser | Partial | Fixtures | Peer | Verify submissions | Persisted students |
|---|---|---|---|---|---:|---:|
| CYB-001 | Pass | — | Pass | Denied | 2 | 1 |
| CYB-002 | Pass | — | Pass | — | 2 | 1 |
| CYB-003 | Pass | — | Pass | — | 2 | 1 |
| CYB-004 | Pass | — | Pass | — | 2 | 1 |
| CYB-005 | Pass | — | Pass | — | 2 | 1 |
| CYB-006 | Pass | — | Pass | — | 2 | 1 |
| CYB-007 | Pass | — | Pass | Denied | 2 | 2 |
| CYB-008 | Pass | — | Pass | — | 2 | 1 |
| CYB-009 | Pass | — | Pass | — | 2 | 1 |
| CYB-010 | Pass | — | Pass | — | 2 | 1 |
| CYB-011 | Pass | — | Pass | — | 2 | 1 |
| CYB-012 | Pass | — | Pass | — | 2 | 1 |
| CYB-013 | Pass | — | Pass | — | 2 | 1 |
| CYB-014 | Pass | — | Pass | — | 2 | 1 |
| CYB-015 | Pass | — | Pass | — | 2 | 1 |
| CYB-016 | Pass | — | Pass | — | 2 | 1 |
| CYB-017 | Pass | — | Pass | — | 2 | 1 |
| CYB-018 | Pass | — | Pass | — | 2 | 1 |
| CYB-019 | Pass | — | Pass | — | 2 | 1 |
| CYB-020 | Pass | — | Pass | — | 2 | 1 |
| CYB-021 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-022 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-023 | Pass | Rejected | Pass | — | 3 | 2 |
| CYB-024 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-025 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-026 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-027 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-028 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-029 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-030 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-031 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-032 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-033 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-034 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-035 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-036 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-037 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-038 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-039 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-040 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-041 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-042 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-043 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-044 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-045 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-046 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-047 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-048 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-049 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-050 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-051 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-052 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-053 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-054 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-055 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-056 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-057 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-058 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-059 | Pass | Rejected | Pass | — | 3 | 1 |
| CYB-060 | Pass | Rejected | Pass | Denied | 3 | 1 |

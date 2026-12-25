# TF-CERTIFICATION-001 delivery

The repository contains a standalone draft covering all eight domains and all 37 objectives. The 37 units include 185 answered checks. The 300-item private bank includes 101 recovered questions and 199 original additions. There are 150 interview records, five student exam forms, an objective mapping, personalization rules, local scoring and validation.

[Study coverage](02-study-center-inventory.md) · [Practice](03-certification-bank-report.md) · [Interviews](04-interview-bank-report.md) · [Forms](05-practice-exam-report.md) · [Recommendations](06-learning-recommendations.md) · [Validation](07-validation-results.md) · [Integration](08-integration-guide.md)

The working tree started clean at 99f6b232. Deliverables are new uncommitted files under content/terraform-certification, scripts/terraform-certification and docs/terraform-certification. No tracked application or lab changes were needed.

## Release decisions still needed

1. Obtain independent Terraform 1.12 and HCP subject-matter review, including every key and distractor. Check wording, provider-specific claims and learning outcomes. Two historical links failed and are retained only for provenance.
2. Test runnable examples in isolated authorized environments. Confirm live lab eligibility, particularly TF-014, and avoid assuming TF-024 proves test execution.
3. Pilot the forms and interview rubrics. Measure completion time, item discrimination, distractor usage, repeated concepts and rater consistency. Keep the internal 80% rule separate from vendor claims.
4. Version reviewed data and add server-side timing, access checks, attempt persistence and delayed answer release in a separately authorized integration. No deployment, Git commit or production action is part of this delivery.

## TF-CERTIFICATION-001A checkpoint

The original uncommitted delivery described above is the input to the local checkpoint. [QA results](07-validation-results.md) document corrections, expanded grading tests and the local 1.9.8 lab runtime gap. Content stays in draft pending independent review. The local commit does not authorize publication.

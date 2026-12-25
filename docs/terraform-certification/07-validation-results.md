# Validation results

The offline build and validator passed for the current draft. Reproduce from the repository root with Python 3.10 or newer. The optional HCL check also requires Terraform.

```sh
python3 -B scripts/terraform-certification/build.py
python3 -B scripts/terraform-certification/validate.py --hcl
```

| Check | Observed result |
|---|---|
| Inventory and joins | 37 objectives and units, 185 answered checks, 300 practice items, 150 interviews, 35 lab identifiers read from current manifests |
| Integrity | Unique IDs, required fields, nonempty choices, valid correct indices, full incorrect-option coverage, valid study links and 0–5 rubrics |
| Duplicate screening | No normalized duplicates among 635 question stems. Token Jaccard at least 0.45 triggers a second comparison. Reject Jaccard at least 0.80 or sequence similarity at least 0.89. Two similar historical plan and formatting stems were rewritten. |
| Exams | Five disjoint allowlisted payloads, 60 items each. Exact difficulty totals and full objective coverage. Domain, objective, type and option-count distributions differ by at most one. |
| Runtime examples | Each form scored 0, 47, 48 and 60 correctly. Partial multiple selections received zero. Unknown IDs, invalid indices, duplicate choices, booleans and malformed containers were rejected. All five recommendation modes exercised. |
| Configuration | Local Terraform 1.14.6 parsed 33 fragments through fmt on stdin. No backend initialization, provider validation, Terraform tests, plan or apply. |
| Secret screening | No matches for the validator’s AWS key ID, private key, GitHub token and common literal credential patterns. This limited scan cannot prove absence of all secrets. |

## References

The optional network check is `python3 -B scripts/terraform-certification/links.py`. It requests public HashiCorp pages and refreshes review/links.json. Review the changes before rebuilding. In this run 114 of 116 distinct URLs returned final HTTP 200, including all 103 active study and practice URLs. Two historical URLs returned 404 and are excluded from active content.

- `https://developer.hashicorp.com/terraform/language/meta-arguments/resource-provider` was superseded here by [provider configuration](https://developer.hashicorp.com/terraform/language/providers/configuration).
- `https://developer.hashicorp.com/terraform/language/values/ephemeral` was superseded here by [sensitive and ephemeral data](https://developer.hashicorp.com/terraform/language/manage-sensitive-data).

HTTP status does not verify page anchors, release-specific semantics or every associated assertion. The [004 objectives](https://developer.hashicorp.com/terraform/tutorials/certification-004/associate-review-004), [S3 locking](https://developer.hashicorp.com/terraform/language/backend/s3) and sensitive-data guidance received targeted checks. The remaining claim-to-reference pairings need independent technical review. Lexical tests cannot establish semantic uniqueness, fairness or instructional quality.

## TF-CERTIFICATION-001A quality checkpoint

The original validator passed before changes, but it did not independently reconstruct the shuffled answer labels or distinguish HCP configuration drift from state drift. The initial build code would also have rewritten editorial decisions. No independent approvals were present. The build now leaves review/status.json untouched. The scorer now excludes explanations by default. The caller must authorize a final review separately.

The additional pass covered the complete bank and interview set, with targeted documentation comparisons. It remains an AI-assisted editorial review. No human approval or psychometric calibration is implied.

- TFQ-806 incorrectly described HCP detection as state drift. The revised key uses configuration drift, as specified in [health assessments](https://developer.hashicorp.com/terraform/cloud-docs/workspaces/health).
- TFQ-608 now explicitly requests [state migration](https://developer.hashicorp.com/terraform/cli/commands/init). TFQ-812 and the corresponding migration lessons require a fresh destination and a pause in writes under the [HCP migration procedure](https://developer.hashicorp.com/terraform/cloud-docs/migrate).
- TFQ-306 and TFQ-307 distinguish provider schema calls from live resource checks. TFQ-415 distinguishes replacement order from service readiness. TFQ-421 distinguishes temporary provider credentials from write-only resource arguments. TFQ-702 warns that an import plan can contain other changes.
- Revised distractors and shorter answer choices reduce obvious length cues. JQ065 now specifies the actual formatter command. JQ128 asks learners to choose between actual version numbers. JQ171 focuses on isolating provider diagnostics. Interview guidance on mocks, credentials, migration and S3 storage was tightened.
- TF-014 was still linked from U4e, eight practice items and two prompts despite the runtime filter. Active links now exclude it. The 35 current manifests remain the ID authority. The interview recommendation path now includes prompt-specific labs and the TF-024 evidence caveat.

### Runtime comparison

The [004 guide](https://developer.hashicorp.com/terraform/tutorials/certification-004/associate-review-004) targets Terraform 1.12. The [sandbox Dockerfile](../../infrastructure/docker/sandbox-terraform.Dockerfile) pins 1.9.8. The existing local jumptotech/lab-terraform:latest image (ID c670ba698602) reported Terraform v1.9.8 on linux_arm64 using only the version command, with no mounts, networking or image pulls. This verifies the local tag, not a deployed environment.

| Material | Compatibility |
|---|---|
| U4h, TFQ-421, JQ107, JQ109, INT094 and INT126 | [Ephemeral inputs](https://developer.hashicorp.com/terraform/language/manage-sensitive-data) require 1.10. Write-only managed arguments require 1.11 and provider support. Use TF-020 for redaction only. |
| U6b, JQ140 and INT134 | Native [S3 locking](https://developer.hashicorp.com/terraform/language/backend/s3) starts with 1.10. TF-028 uses local locking. |
| JQ015 | The illustrated CLI constraint would reject 1.9.8. The item is a reading exercise. |
| TF-024 | Test syntax and [expected failures](https://developer.hashicorp.com/terraform/language/tests) are separate from trusted evidence that the tests ran. |

No sandbox code changed. No apply, provider installation or live resource validation was performed. The host parser remains 1.14.6. Review version-specific examples on a controlled 1.12 runner before publishing.

### Additional automated coverage

The extended validator reconstructs all 300 correct labels and every distractor rationale from editorial sources before comparing them with shuffled output. It grades each single option and every subset of the 23 multi-select questions, including reversed selection order. All 736 subsets and all 305 possible per-form totals passed, including 47 and 48 on every form. Blank responses score zero. Post-attempt review is tested separately. All five recommendation modes and active lab restrictions passed.

The HTTP check again returned 114 successes and the same two historical 404s. No active URL failed. Semantic equivalence, plausible alternative answers, exact provider behavior, real execution and teaching effectiveness still require independent review.

The first staged whitespace check flagged an extra blank line at the end of build.py. The blank line was removed before checkpointing.

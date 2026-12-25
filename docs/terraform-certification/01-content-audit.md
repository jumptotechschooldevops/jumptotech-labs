# TF-CERTIFICATION-001 discovery

The worktree at ~/jtt-terraform-certification started clean on feat/terraform-certification-center at 99f6b2324997244c104e5ba4e25a0102d7028fc6. The historical source was origin/platform-terraform at 8d2d517d2b8d53ca355fccc905857d3a87db7159. Git tree listing and blob reads recovered the catalog, eight question files and four study files under labs/terraform. No checkout or merge was needed.

[HashiCorp’s 004 content list](https://developer.hashicorp.com/terraform/tutorials/certification-004/associate-review-004) gives eight domains, 37 objectives and Terraform 1.12. The catalog codes and subjects match. Its practice classifications are historical annotations. The counts below use the catalog entries and actual files.

| Material | Findings |
|---|---|
| Objectives | 3, 4, 7, 8, 4, 4, 3 and 4 across domains 1 through 8 |
| TF-C01 | Infrastructure as code, 1a–1c |
| TF-C02 | Backends and locking, 6b–6c |
| TF-C03 | HCP Terraform, 8a–8d |
| TF-C04 | Module version management, 5d |
| Practice | 101 unique IDs, 68 single, 23 multiple and 10 true/false. No duplicate IDs or out-of-choice answers. All historical study question links resolve. |

The JSON snapshot in `content/terraform-certification/review/history.json` preserves historical content, explanations and source links. Its four units are supporting material outside the active count. Original text is quarantined because it includes outdated links and inaccurate statements. Do not import it as another question bank.

## Editorial decisions

All historical keys were compared with their options and objective topics. Original IDs and primary objectives are retained. The active version adds explicit true/false options, indexed feedback and difficulty assignments. Among the corrections were the following.

- TFQ-308 now supplies a replacement marker. Totals alone cannot establish a replacement. TFQ-311 removes a second valid invocation with redundant automatic approval.
- TFQ-403 avoids ambiguity about an explicit resource namespace. TFQ-407 specifies root outputs. TFQ-411 describes the tuple result. TFQ-413 distinguishes built-ins from provider functions.
- TFQ-501 distinguishes portable forms from an absolute path. TFQ-511 limits repeatability claims to exact immutable releases.
- TFQ-606 requires a confirmed abandoned lock from the operator’s own run. TFQ-612 explicitly requires destroy = false for preservation. See [removed block behavior](https://developer.hashicorp.com/terraform/language/block/removed).
- TFQ-708 specifies logging is enabled before selecting a destination. TFQ-811 scopes browser login to interactive use.

These are editorial checks, with no independent sign-off. No examination materials were copied into the new items.

## Lab evidence

The expansion audit [26](../terraform-expansion/26-core-quality-audit.md) inventories the 35 labs. [27](../terraform-expansion/27-grading-integrity-review.md) distinguishes submitted artifacts from trusted execution, particularly TF-024. [28](../terraform-expansion/28-certification-objective-coverage.md) lists 24 full, five partial, three conceptual and five missing objectives when counted by row. [29](../terraform-expansion/29-end-to-end-validation.md) records representative testing and fixes. [30](../terraform-expansion/30-release-readiness.md) reports a deployment blocker for TF-014. The recommendation function excludes that lab. Existing restrictions and verification status must be rechecked at integration time. No lab runtime was tested here.

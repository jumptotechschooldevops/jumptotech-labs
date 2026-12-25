# TF-CERTIFICATION-003 — Certification release readiness

Release status: blocked

Local development preview remains available. No production release is authorized.

## Server gate

The private loader reads the current course once and checks the same in-memory representation it serves. It no longer opens the quarantined historical question archive for domain titles. Student lesson data is projected through named fields. The API composition root selects either an explicitly opted-in development preview or a separately approved edition. The route mount repeats the policy check. The existing origin, OIDC issuer, student role, subject allowlist, Terraform entitlement, database and ownership checks remain in place.

Production selection requires a matching release version, HTTPS OIDC issuer and an independently approved digest in the server's protected release registry. The preview switch cannot activate it. The registry is empty. No environment variable or editorial flag alone can create a trusted release. Tests used synthetic fixtures and production-shaped configuration objects locally. No production service was contacted.

## Required before release

1. Resolve the [TF-009 handoff](23-tf009-handoff.md) and rerun the unchanged security test.
2. Complete independent review of all 492 identifiers. These are 37 units with 185 checks covered by their parent units, 300 practice items, 150 interview prompts and five forms. The current status records zero independent approvals, 492 pending, two failed-reference entries and a quarantined history file. Resolve the reference findings. Keep the archive excluded.
3. Freeze matching files under a new immutable version of the form 004-release-N, with N a positive integer. Run the content validator and obtain independent approval for the exact edition. Verify the ordered JSON representation with editionDigest and record the independently verified digest through server code review. Never reuse a version for changed content.
4. Recheck the complete ID partition, check uniqueness, answer partitions, form coverage, option order, scoring and time limits. The loader rejects mixed, incomplete, mismatched and unpinned releases. Verify retention of older attempt editions separately before any rollout.
5. Complete production UI and access review. The existing link is development-only and the draft presentation remains in place. Confirm the approved presentation and entitlements in an isolated release candidate. Repeat privacy, accessibility, concurrent load and rollback checks. Obtain explicit release authorization.

The server mechanism is implemented. The empty release registry deliberately keeps the feature unavailable outside local preview. This task did not promote content, change the editorial files, enable production routing for any edition or deploy anything.

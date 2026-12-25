# Draft access and release

The draft remains unapproved. The server requires CERT_LOCAL=1, development mode, the exact loopback OIDC issuer and web origin, database configuration, an allowlisted OIDC student subject and Terraform access. Existing authentication and origin checks remain in force. The local issuer is a username-only fixture. Never forward ports or use real data.

Private responses prohibit caching. The catalog omits check answers and interview solutions. The server sends question projections and stores grading keys separately. Feedback is per submitted practice item or completed attempt. Exam restrictions apply to the individual account. Shared practice and exam questions mean students can remember earlier answers. These forms are for practice.

Before release, independently review all educational items and mappings, resolve version and lab caveats, record decisions in the review queue and validate a frozen version. Build a separate approved-only server loader that rejects incomplete or mixed releases. Add production entitlements, privacy and retention controls, audit access, repeat isolation and bundle tests and obtain release approval. Editing a status file alone cannot publish this preview. Exclude private files, draft screenshots and instructor material from public hosting.

## TF-CERTIFICATION-003 update

The server now has an approved-edition loader with an empty release registry. See [current release readiness](22-certification-release-readiness.md) for the remaining review gates.

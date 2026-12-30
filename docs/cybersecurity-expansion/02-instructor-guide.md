# Relocated — instructor-only material

This file's content was moved out of the repository's public tree by
JTT-CYBERSECURITY-INSTRUCTOR-PROTECTION-002, because anything under `docs/`
is reachable by anyone with checkout access to this repository (see
[32-restricted-access-inventory.md](32-restricted-access-inventory.md)).

The full, unmodified content is preserved at
`instructor-protected/cybersecurity/02-instructor-guide.md` in this
worktree, and in this file's prior git history (not rewritten). It is
served to staff only via `GET /api/admin/cyber-materials/first`, which
requires an OIDC session with the `assignments:manage` permission and reads
from the directory named by the `CYBER_INSTRUCTOR_DIR` environment
variable — never from this repository path. See
`apps/api/src/cyberMaterials.ts` and `apps/api/test/cyber-materials.test.ts`.

Do not paste the prior content back into this file.

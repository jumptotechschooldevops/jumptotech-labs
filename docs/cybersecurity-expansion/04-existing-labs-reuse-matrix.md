# Existing Labs Reuse Matrix

**Record.** 2026-12-24. Which existing (non-Cybersecurity-track) labs are
reused for cybersecurity education, and exactly what each contributes.

No lab in this matrix was modified. Reuse means **placement in curriculum**
(the first assignment, the `cybersecurity-analyst` learning path), not code
change.

| Lab ID | Track | What it teaches | Where it is reused |
|---|---|---|---|
| LINUX-001 | Linux | File/directory creation and movement | Today's assignment (mandatory); `cybersecurity-analyst` → `linux-foundations` |
| LINUX-002 | Linux | Reading/setting exact permission bits | Today's assignment (mandatory); `cybersecurity-analyst` → `linux-foundations`; prerequisite of CYB-001 |
| LINUX-003 | Linux | Accounts, groups, shared access | Today's assignment (mandatory); `cybersecurity-analyst` → `linux-foundations`; prerequisite of CYB-005 |
| LINUX-004 | Linux | Process listing, PIDs, signals | Today's assignment (mandatory); `cybersecurity-analyst` → `linux-foundations`; prerequisite of CYB-008 |
| LINUX-005 | Linux | Managing services | `cybersecurity-analyst` → `networking-foundations` (prerequisite of LINUX-006) |
| LINUX-006 | Linux | Interfaces, addresses, listening sockets, local HTTP query | Today's assignment (optional/stretch); `cybersecurity-analyst` → `networking-foundations` |
| LINUX-007 | Linux | Searching/filtering a log for one fact, recording evidence | Today's assignment (mandatory) — the closest existing lab to a real SOC task; `cybersecurity-analyst` → `networking-foundations`; the pattern every Cybersecurity-track log lab (CYB-003, CYB-006, CYB-013, CYB-017) repeats |
| NET-002 | Networking | CIDR, subnet masks, public/private classification | Today's assignment (optional/stretch); `cybersecurity-analyst` → `networking-foundations`; prerequisite of CYB-011 |
| NET-003 | Networking | OSI/TCP-IP layers, failure diagnosis by layer | Today's assignment (optional/stretch); `cybersecurity-analyst` → `networking-foundations` |
| NET-004 | Networking | ARP, link-layer neighbour discovery | `cybersecurity-analyst` → `networking-foundations` (prerequisite of NET-005) |
| NET-005 | Networking | Routing and reachability | `cybersecurity-analyst` → `networking-foundations` (prerequisite of NET-006) |
| NET-006 | Networking | Full socket inventory, loopback vs. reachable, bind-address repair | Today's assignment (optional/stretch); `cybersecurity-analyst` → `networking-foundations` |

## Why these and not others

- `LINUX-008` through `LINUX-019` and `NET-007`/`NET-008` were reviewed and
  are genuinely good platform content, but were not placed in the first
  assignment because the candidate list the task specified was fixed
  (`LINUX-001..004, LINUX-006, LINUX-007, NET-002, NET-003, NET-006, NET-008`)
  and `NET-008` was deliberately left as a further stretch item beyond the
  core five — see [01-first-assignment.md](01-first-assignment.md) for the
  reasoning on sequencing.
- `LINUX-015` (sudo policy) is a close thematic cousin of `CYB-009`
  (restricting an overly broad sudoers grant) but was not placed in the
  Cybersecurity-track stages; it already has its own place in
  `devops-engineer` → `devsecops`, and duplicating its exact exercise would
  not teach anything new. `CYB-009` is deliberately a different account
  (`webapp`, a service account) with a different grant shape (`NOPASSWD: ALL`
  vs. `LINUX-015`'s blanket sudo rule) so the two do not overlap.

## Dependency chain honored in the `cybersecurity-analyst` path

`NET-002 → NET-003 → NET-004 → NET-005 → NET-006` and
`LINUX-004 → LINUX-005 → LINUX-006 → LINUX-007` are each lab's own declared
`prerequisites:` chain, verified by reading every `lab.yaml` in the chain
directly. The `cybersecurity-analyst.yaml` learning path places all of them,
in this order, inside its `networking-foundations` stage — `validateLearningPath`
enforces that a lab is never placed before one of its own prerequisites within
the same path, and the path passes that check (`npm run validate:labs`, 0
errors).

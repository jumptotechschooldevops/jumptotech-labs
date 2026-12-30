# CYBER-EXPANSION-002 first-wave audit

This report supersedes the validation and readiness statements in 01–12.
The handoff contained 60 paths. Six tracked edits covered the documentation
index, flagship path, skill taxonomy, source allowlist and two path tests.
54 new files comprised 20 definitions, 20 seed scripts, one track, one
analyst path and 12 documents. The catalog contained 117 earlier labs and
20 additions. CYB-001 is core in the flagship stage, despite the optional
stage title. The analyst path includes Linux and networking prerequisites.

## Local student sessions

All 001–020 failed baseline grading and passed after terminal edits. A dedicated
Compose project ran PostgreSQL, sandboxd, API, terminal and web using cached
local images, checkout API and service sources, development identity and
network-disabled Linux sandboxes. Tests used HTTP and the authenticated
terminal WebSocket. No browser rendering, OIDC or production checks ran.

For 003, 006, 013 and 016 we read the logs or queue through the terminal,
submitted all-wrong, then incomplete, then correct answers. Passing check
counts were respectively 0/2/3, 0/2/3, 0/1/2 and 0/1/2. Each session was
ended and a fresh progress request returned COMPLETED with one completion.
Other sessions used scripted solution fixtures. A rate limit interrupted
one batch. The remaining sessions ran separately. No limits were disabled.

## Grading review

| Labs | What the grade establishes and where it stops |
|---|---|
| 001, 004 | File modes and findings. Ownership and ACLs remain outside the rubric. |
| 002, 003, 006, 011, 013, 015–017, 019 | Named worksheet answers, including chronology by numbered key. Missing and duplicate answers fail. Reasoning and unrelated extra keys are ungraded. |
| 005 | The original shadow read failed under the student identity. Check account retention, getent shell text and report. Password locking needs manual confirmation. |
| 007 | Literal SSH settings can be satisfied by comments. Review effective settings manually. |
| 008 | Process pattern gone and path reported. A renamed process can escape this check. |
| 009, 010 | Protected paths caused environment errors. Re-tested staged policy and key copies under /opt/audit. Require the single active grant or retained key. Cron evidence is inert. No live enforcement claim. |
| 012, 020 | Reversed rules failed live, including with every other 020 check passing. Correct policies passed. No network traffic is generated. |
| 014 | Zone flags only. No live reachability proof. |
| 018 | Source missing and both message indicators present in quarantine. No byte-for-byte custody proof. |

With file_contains and exact_lines_final enabled, contains defines the
complete multiset of active lines. The last entry must be last. Other
entries may be permuted. Blank lines and full-line # comments are ignored,
horizontal whitespace is normalized and additional active lines fail.
Only use this option for simple line formats with those semantics.

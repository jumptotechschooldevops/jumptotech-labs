# CYBER-EXPANSION-004A engineering checkpoint

24 December 2026 · feat/cybersecurity-labs · local integration review

**Production decision — hold.** The checkpoint supports integration testing
with synthetic accounts. There is no independent educational approval.
Use the [complete inventory](assignment-inventory.json) from this commit,
the [curriculum matrix](18-curriculum-matrix.md) and the
[grading coverage matrix](grading-coverage.csv) together. The historical
40-lab SHA identifies an earlier baseline. Pin the new inventory to its
containing commit when importing it.

## Scope and review

The incoming candidate had 85 tracked edits and 59 untracked files.
All 144 paths matched the manifest in [report 27](27-remediation-results.md).
The 143 stored hashes matched. Report 27 excluded its own hash.
The review covered 60 definitions, 55 changed seed scripts, three learning
path or skill files, seven TypeScript files, two query scripts and 17
documentation, inventory and audit files. Checked all 60 seeds for Bash
syntax, including the five unchanged scripts. Reviewed the changed shared
verifier options, path limit, test fixtures, answer keys and replay tools.

The local pattern review found synthetic database password examples in
001/004, a placeholder account value in 005 and dummy public key strings
in 010. These are part of the exercises. No usable private keys, service
credentials or personal data were identified. The included audit runners
are inert text examples. Generated test logs, temporary issuer and browser
runners, environment files and Docker resources are excluded. The inventory,
decision ledger and grading matrix are intentional handoff artifacts.

Checkpoint updates after the incoming manifest review clarify inventory
provenance, guard automatic final credit in the path test and add this
assessment, its index entries and coverage CSV. The previous report remains
a historical record.

## Audit reassessment

Fixed means the stated technical acceptance condition was demonstrated.
Partial means an implemented control still requires additional evidence,
a human process or a stronger trust boundary. Unresolved means no effective
remedy was demonstrated. The scope is the original 14 findings.
The [replay](audit/README.md) preserves the scenario names and documents
the changed inputs. Its [ledger](audit/decisions.csv) covers 001–040.
The 041–060 checks use separate fixtures and live workflows.

| Finding | Status | Evidence and remaining scope |
|---|---|---|
| P1/01 SSH | Fixed | Active global settings pass. Comments alone, duplicates, conflicts and scoped overrides fail. Historical comments pass. Only the four controls in the teaching grammar are graded. |
| P1/02 message | Fixed | Full quarantine copy and removal pass. Two tokens, changed headers, missing body and retained inbox copy fail. Matching From and Reply-To are explicit. |
| P1/03 filesystem | Fixed | Regular type, original bytes, owner, group and modes pass. Directory, symlink, lost content and wrong bits fail. Identical replacements remain indistinguishable. |
| P1/04 outbound policy | Fixed | A targeted deny before overlapping allow passes. Late denial, wrong port and early default denial fail. Decisions use simulated flows only. |
| P1/05 accounts and grants | Fixed | The accepted manual-lock option is explicit. 005 requires exact account, UID and shell with separate instructor lock approval. 009 accepts root and root:root for one staged command and rejects malformed or broader rules. |
| P1/06 confidence and priority | Partial | Shared-address ambiguity, mailbox semantics and confirmed-impact priority are specified. Two independent scorers must still compare decisions on a changed case. |
| P1/07 reasoning | Partial | Technical checks require source, selection, fields and transfer case. 040 also checks ownership, action and recheck time. The external review gate still needs integration and a witnessed defense. |
| P2/08 line endings | Fixed | All 20 original CRLF variants pass. Deletion, substitution and reordering controls fail. Source text stays exact. |
| P2/09 hints | Partial | Method hints and post-attempt key separated. Verify leakage and comprehension with unaided learners. Keep the repository and instructor key outside the student distribution. |
| P2/10 evidence | Partial | Field and row mutations fail, including stage times, paired logins and effective permission evidence. Reviewers must assess unsupported reasoning and contradictions in free text. |
| P2/11 initial state | Partial | Missing observation and unchanged target fail in 008/010/018/020. Seed observation plus final absence passes. Local receipts cannot prove who acted or protect against privileged changes. |
| P2/12 transfer | Partial | Second cases and local query controls cover changed boundaries, groups and join multiplicity. Independent performance on unseen material and native product operation remain untested. |
| P2/13 prerequisites and duration | Partial | LINUX-007 precedes 003. Worked examples and the 25 + 10 minute split for 040 are present. Novice timings remain unmeasured. |
| P3/14 keys | Fixed | Unknown, mixed-case conflicting and repeated worksheet keys fail. Valid edited zone configuration passes. |

**7 fixed, 7 partially fixed, 0 unresolved.** Partial findings remain open
for educational or operational acceptance.

## Grading boundary

All 60 use real isolated Linux shells with synthetic evidence. Windows,
Active Directory, SIEM, cloud activity and endpoint events are simulated.
The query interpreter runs a small offline subset. No native Kusto,
Sentinel or cloud deployment was exercised.

- 007 and 012 permit automatic final credit only for their configuration tasks.
- 52 hybrid labs need a reviewed evidence note and transfer check.
- 005 and 056–060 require witnessed control or a live defense. Use the
  [teaching guide](20-instructor-guide.md) and [capstone rubric](21-shift-rubric.md).
  A platform completion cannot establish professional competence.
- A human reviewer must collect reports before sandbox deletion. The
  platform stores progress independently of judgments about the reports.

## Release gates

1. In an isolated Assignment Management import, verify the pinned inventory
   and show that 58 technical passes remain pending review. Check 005 and
   060 explicitly. Keep professional competency separate for every lab.
2. Arrange independent scoring and an unaided beginner pilot. Test a changed
   dataset without access to the key. Calibrate hints and time estimates.
3. Verify artifact collection, instructor access and retention before wider
   use. Use trusted external observations if action attribution is required.
4. Retain diagnostics for the earlier intermittent API setup failure. Its
   original failing response was unavailable. A clean run cannot determine
   its cause. Validate release images and the target environment separately.

## Validation evidence

The catalog loaded 177 labs and both learning paths without errors or warnings.
The analyst path includes all 60 in order. DevOps keeps 59 optional and
001 required. Twelve cybersecurity modules total 1,835 estimated minutes
and 387 technical checks. IDs, prerequisites, modules, timing, grading
flags and certification tags match the definitions.

The broad runs below used one Vitest worker. Infrastructure-gated suites
were skipped by default. Separate focused and database runs are reported
without adding their counts to the broad suite.

| Suite | Passed | Skipped |
|---|---:|---:|
| final-verifier | 2126 | 0 |
| final-lab-orchestrator | 1569 | 296 |
| final-api | 1017 | 159 |
| auth | 16 | 0 |
| final-progress | 131 | 2 |
| final-web | 339 | 0 |
| extra-terminal | 261 | 36 |
| extra-sandboxd | 180 | 7 |
| paths-test | 27 | 0 |
| replay | 2 | 0 |
| db-progress | 27 | 0 |
| db-lab-orchestrator | 222 | 0 |
| db-api | 44 | 0 |

The temporary auth suite ran the repository issuer test on loopback port
26821 to avoid a shared port. The DB suites used a separate throwaway
database in the local Compose project. The focused path run includes
the added final-credit assertion. Workspace TypeScript checks and four
offline query tests passed. The two replay tests exercised 231 original
scenarios with documented adaptations. All matched, with 62 accepted
and 169 rejected. All 40 empty audit worlds scored zero.

The verifier suite exercised correct, incorrect and incomplete work for
all 60. For 001–020 the positive states use the rubric, supplemented by
targeted controls. Later tests use separately specified record selections
and answers, then mutate fields and evidence. The capstone tests also
remove sections and alter sources. Neither generated answers nor section
length demonstrate independent judgment.

### Browser and persistence

One Chromium workflow at a time used a dedicated local Compose project,
cached images, mounted API and service sources, a loopback OIDC provider
and separate synthetic accounts. Every lab rejected the initial state.
The runner opened a hint, submitted known answers through the terminal,
verified the grade, reloaded completion, ended the session and read progress.
021–059 rejected selection alone. 060 rejected a single report. Peer access
to session read, terminal, verification, reset and deletion returned 404 on
001, 005 and 060. Other rows have no individual peer probe. PostgreSQL
retained completed progress joined to passed attempts for all 60 IDs
after restarting the API and database.

005 rejected the correct account report with the original interactive
shell. The runner checked the initial synthetic status P, applied nologin
and locked the account, then required status L before the technical pass.
A fresh account with nologin and the correct report also passed the
technical check with status P. This is the manual approval boundary.
Require an instructor to observe L independently. No credential material
was collected. The CSV counts both synthetic completions for 005.

## Резюме для руководства

Проверены 60 лабораторных работ в 12 модулях, 387 технических условий
и два учебных маршрута. Все 60 работ пройдены через браузер на локальном
стенде. После перезапуска прогресс сохранился. Все 231 сценарий повторной
проверки дали ожидаемые решения. Из 14 замечаний семь исправлены полностью
в пределах технических критериев, семь закрыты частично.

Автоматический зачёт допустим только для узких задач 007 и 012. Для 52
работ нужен разбор доказательств, ещё для шести обязательно наблюдение
или защита. В 005 оболочка и отчёт могут пройти проверку при отсутствии
блокировки пароля. Преподаватель должен отдельно подтвердить статус L.

Windows, AD, SIEM и облачные события смоделированы в Linux. Независимая
педагогическая приёмка не проводилась. До выпуска необходимы контроль
ручного зачёта, независимая оценка и пилот с новичками. Следующий шаг —
проверить импорт реестра в изолированной среде Assignment Management
с привязкой к локальному коммиту.

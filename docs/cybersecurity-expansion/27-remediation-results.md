# CYBER-EXPANSION-004 remediation results

24 December 2026 • Internal review candidate • Independent approval pending

Repository `~/jtt-cybersecurity-labs` on `feat/cybersecurity-labs`.
HEAD remains `fb44870a218f9d09b30d67624773ee87e52ac796`, the earlier
40-lab checkpoint. The candidate includes the previously uncommitted
041–060 work. No remediation commit, push, merge or deployment.

## Executive summary in Russian

Проверены все 60 лабораторных работ в 12 модулях. Общая расчётная
продолжительность — 30 ч 35 мин. Из 387 технических проверок нельзя
вывести готовность к работе аналитиком. Только 007 и 012 дают
автоматический зачёт за узкую задачу настройки. Для 52 работ нужен
разбор доказательств, ещё для шести обязательно наблюдение преподавателя
или защита. В 005 блокировка пароля требует отдельного подтверждения.

По всем 14 группам замечаний внесены изменения. Повторены 231 сценарий
исходного аудита с поправками на новый формат. Все решения совпали с
ожидаемыми, 62 приняты и 169 отклонены. Это внутренний результат.
До расширения пилота нужны независимая перепроверка, сравнение оценок
двух преподавателей и прохождение новичками без подсказок автора.
Windows, AD, облако и SIEM представлены имитациями в Linux. Реальные
сервисы не использовались. Итоговая аттестация пока не рекомендована.

## Baseline and evidence

Read both Desktop documents and inspected the supplied snapshot and
evidence under `~/Projects/jtt-cybersecurity-independent-audit`. The
snapshot was based on 69bf1f95 plus local changes. Among the original
40 lab directories only 007 differed at takeover. Its comments, duplicate
and history verdicts were already corrected. Other original findings
remained applicable as technical defects or teaching gaps. The audit did
not cover 041–060. The [decision ledger](audit/decisions.csv) joins all
231 observations by ID and scenario. Snapshot, takeover and remediated
passes were 69, 68 and 62. Three decisions changed before remediation
and 42 changed during it. All 40 empty worlds now score zero.

The [replay protocol](audit/README.md) describes input adaptations. Passing
fixtures derived from the rubric test implementation consistency. They
cannot independently establish an instructional answer. The fresh pilot,
unseen-case defense and two-person scoring remain open. V below refers to
`services/verifier/test/cybersecurity.test.ts`, Q to
`scripts/cyber-query-practice.test.mjs`, T to the
[instructor protocol](20-instructor-guide.md) and D to the decision ledger.
Technical entries describe expected and observed results. Manual checks
are labeled pending.

## Traceability

| Finding | Before | Changed behavior and evidence |
|---|---|---|
| P1/01 • 007 | Earlier snapshot counted commented or duplicate settings. Takeover already rejected those and allowed a historical comment. | Active global parser accepts four settings and historical comments. Rejects conflicts, omissions, ambiguous scopes and duplicates. D, V, Chromium. No running daemon. |
| P1/02 • 018 | Two tokens sufficed and headers conflicted with the lesson. | Require complete unchanged mail, observed inbox then absence, and correct report. From and Reply-To match. Display name deception is separate. V rejects changed header, truncated body and retained copy. D accepts full control. |
| P1/03 • 001/004 | Mode alone let a directory pass. | Require original text, regular type, student owner/group and exact bits. D and V reject directory, symlink, wrong owner, substitution, missing file and special bits. 750 excludes others. Linux ignores setuid on scripts. |
| P1/04 • 020 | A late deny passed by membership. | Destination TCP 443 denial must win before the overlapping allow. Other HTTPS, SSH and DNS allowed, unrelated SMTP denied. D rejects generic late deny and accepts reordered rule. V rejects wrong port and early catch-all. |
| P1/05 • 005/009 | Shell implied lock and file presence implied valid grant. | Exact account, UID zero and shell required. Password explicitly unverified until instructor witnesses L. V rejects shell lookalikes and broad, malformed or included grants. Local visudo accepted root and root:root and rejected malformed syntax. |
| P1/06 • 017/018/020 | Common address implied intent, mailboxes misdescribed, priority ambiguous. | Require two source times, alternative gateway explanation and address comparison. Confirmed ongoing impact precedes historical then suspected activity. Medium B beats critical A. V mutates report fields. Independent scorer agreement pending under T. |
| P1/07 • 021–040 | Extract and three fields could stand for competence. | Require intact sources, evidence, independent transfer field and separate reviewed note. 040 includes both hosts, wait, owner, next action and time. V rejects each omitted or wrong field. T keeps interview pending without defense. |
| P2/08 • 021–040 | 17 multiline CRLF selections failed. | D accepts all 20 CRLF variants. V tests LF, optional final newline, deletion, reversal and modification. Source comparisons remain verbatim. |
| P2/09 • 001–060 | Tasks and hints disclosed solutions. | Reviewed task and three hint levels. Method prompts replace direct answers, including 011, 014, 017 and 019. Separate [post-attempt key](26-instructor-debrief.md). Human leakage and novice evaluation pending. |
| P2/10 • evidence | Labels could omit their support. | Added intervals, paired records and provenance. 015 limits ALLOW to policy. 019 requires source/time per stage. 021 links failure and success. 023 links membership and permission. V mutates exact fields and rows. T rejects unsupported conclusions. |
| P2/11 • 008/010/018/020 | Initial absence could earn removal credit. | Fail-fast seeds record observations. V rejects missing receipt and unchanged target, accepts observed then absent. Live initial submission failed. Witness action separately. |
| P2/12 • 021–040 | One familiar export, joins conflated users and pairs. | V checks changed cases through 059. Q tests projection, grouping, join multiplicity and invalid operations. Three joined rows represent two users in Q. T separates execution from interpretation. Unseen transfer pending. |
| P2/13 • entry and timing | Missing log prerequisite, terminology and timing ambiguity. | LINUX-007 before 003, worked examples in [roadmap](19-student-roadmap.md), 040 uses 25 + 10 minutes. Catalog and path tests. Unaided timing pilot pending. |
| P3/14 • answer keys | Conflicting case variants silently ignored. | Strict allowlists diagnose unknown keys. D rejects all 20 wrong-case duplicates. V rejects extra and duplicate fields. Browser revealed repeated zone labels in 014, converted to comments and tested against the edited seed. |

## Later labs

041–059 require intact records and a second case, with negative controls
for every answer field. 060 requires six intact source documents, eleven
fields and four ordered narrative sections across two reports. Empty prose,
altered sources and missing fields fail. Filler can pass structural checks.
Use the [shift rubric](21-shift-rubric.md) for all five alerts, correlation,
justification, escalation and handover. See [release limits](25-release-readiness.md),
[interview prompts](22-interview-readiness.md) and [objective gaps](23-certification-coverage.md).


## Regression record

All 231 source hashes matched the independent snapshot manifest on recheck.
The catalog command `node --import tsx scripts/validate-labs.ts` loaded 177
definitions, two paths and zero warnings or errors. The 60 cybersecurity
definitions contain 387 technical requirements. Ran Vitest per workspace
with one worker. Counts below overlap targeted reruns and are not additive.

| Test run | Result |
|---|---|
| final-verifier | 2124 passed (2124) |
| final-lab-orchestrator | 1569 passed | 296 skipped (1865) |
| final-api | 1017 passed | 159 skipped (1176) |
| auth | 16 passed (16) |
| final-progress | 131 passed | 2 skipped (133) |
| final-web | 339 passed (339) |
| target4 | 110 passed (110) |
| replay4 | 2 passed (2) |
| Node query interpreter | 4 passed |
| Playwright cybersecurity.spec.ts | 1 passed |
| npm run typecheck | passed |

The broad verifier suite ran during editing. The final focused run covers
88 cybersecurity and 22 key/value tests after the last changes. The two
replay tests exercise all 231 decisions and compare them with the ledger.
Skipped integration suites remain excluded. No external cloud or unrelated
runtime suites were enabled. The local API issuer test ran in a temporary
copy with port 26711 because the default port was occupied. Authentication
logic was unchanged. The earlier intermittent API setup issue remains
unexplained. See [checkpoint investigation](17-browser-checkpoint.md).

Chromium used local OIDC, unique synthetic students, terminal input, a
rejected initial submission, a hint, a successful grade, reload, lab end
and a progress read. The stack used cached local images with mounted API
and service sources. 059 and earlier technical solutions used known fixture
answers, as did the 060 reports. This checks the platform workflow only.
The original run passed 59 cases. The 014 seed contained repeated zone
headers that strict validation refused. After fixing the seed and restarting
the API, 005, 007, 009, 014 and 020 passed. Later hint edits did not require
a new grade. The dedicated SSH test rejected commented directives and
accepted active ones. Peer session read, terminal, grading, reset and
deletion returned 404 for 001 and 060. PostgreSQL was queried after
restarting both it and the API. Only completed progress joined with a
passed attempt counts. All records use synthetic identities.

## Per-lab evidence and classification

See the [inventory](assignment-inventory.json) for prerequisites, module,
grading method, teacher requirements and certification tags. The
[matrix](18-curriculum-matrix.md) links definitions. Each row passed
fixture controls and a local browser workflow. Partial means a second
live submission containing only selected records or only the incident
report. Peer probes apply to 001 and 060 plus the separate 007 spec.
DB columns show maximum submission count within a passed attempt and
distinct synthetic students with completed progress after restart.

| ID | Title | Min | Checks | Grading | Browser | Partial | DB checks | Students |
|---|---|---:|---:|---|---|---|---:|---:|
| CYB-001 | Identify Security Risks | 25 | 15 | HYBRID | pass | fixture | 2 | 1 |
| CYB-002 | CIA Triad Investigation | 20 | 3 | HYBRID | pass | fixture | 2 | 1 |
| CYB-003 | Suspicious Login Event Analysis | 30 | 5 | HYBRID | pass | fixture | 2 | 1 |
| CYB-004 | File Permission Investigation | 25 | 6 | HYBRID | pass | fixture | 2 | 1 |
| CYB-005 | Unauthorized Account Change Review | 30 | 3 | INSTRUCTOR_REVIEW_REQUIRED | pass | fixture | 2 | 2 |
| CYB-006 | Linux Authentication Log Analysis | 35 | 5 | HYBRID | pass | fixture | 2 | 1 |
| CYB-007 | Secure SSH Configuration Review | 30 | 1 | FULLY_AUTOMATED | pass | fixture | 2 | 3 |
| CYB-008 | Unexpected Process Investigation | 25 | 2 | HYBRID | pass | fixture | 2 | 1 |
| CYB-009 | Excessive Privilege Review | 30 | 2 | HYBRID | pass | fixture | 2 | 2 |
| CYB-010 | Linux SOC Incident Investigation | 45 | 7 | HYBRID | pass | fixture | 2 | 1 |
| CYB-011 | Network Traffic Classification | 25 | 3 | HYBRID | pass | fixture | 2 | 1 |
| CYB-012 | Firewall Policy Review | 30 | 1 | FULLY_AUTOMATED | pass | fixture | 2 | 1 |
| CYB-013 | DNS Log Investigation | 30 | 4 | HYBRID | pass | fixture | 2 | 1 |
| CYB-014 | Network Segmentation Analysis | 30 | 3 | HYBRID | pass | fixture | 2 | 1 |
| CYB-015 | Network Security Incident Triage | 40 | 5 | HYBRID | pass | fixture | 2 | 1 |
| CYB-016 | Security Alert Prioritization | 25 | 3 | HYBRID | pass | fixture | 2 | 1 |
| CYB-017 | Failed Authentication Correlation | 30 | 5 | HYBRID | pass | fixture | 2 | 1 |
| CYB-018 | Phishing Email Investigation | 30 | 5 | HYBRID | pass | fixture | 2 | 1 |
| CYB-019 | Incident Timeline Reconstruction | 35 | 8 | HYBRID | pass | fixture | 2 | 1 |
| CYB-020 | SOC Analyst First Shift Challenge | 50 | 5 | HYBRID | pass | fixture | 2 | 2 |
| CYB-021 | Remote logon review | 20 | 8 | HYBRID | pass | rejected | 3 | 1 |
| CYB-022 | Privileged session correlation | 20 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-023 | Folder permission audit | 20 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-024 | Patch verification | 20 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-025 | Audit coverage gap | 20 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-026 | Nested group access | 25 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-027 | Directory change authorization | 25 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-028 | Dormant directory accounts | 25 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-029 | Least privilege role selection | 25 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-030 | Conditional access exceptions | 25 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-031 | SIEM ingestion health | 30 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-032 | KQL event filtering | 30 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-033 | KQL grouped counts | 30 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-034 | KQL join interpretation | 30 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-035 | Three source time correlation | 30 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-036 | Maintenance false positives | 35 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-037 | Incident scope and ownership | 35 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-038 | Evidence custody review | 35 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-039 | Containment decision | 35 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-040 | Recovery handoff challenge | 35 | 10 | HYBRID | pass | rejected | 3 | 1 |
| CYB-041 | Identity Access Review | 25 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-042 | Excessive Permission Investigation | 25 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-043 | MFA and Identity Security | 25 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-044 | Service Account Governance | 25 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-045 | Employee Offboarding Investigation | 25 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-046 | AWS CloudTrail Log Analysis | 30 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-047 | Cloud Storage Exposure Review | 30 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-048 | Cloud Security Group Review | 30 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-049 | IAM Policy Risk Assessment | 30 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-050 | Cloud Security Incident Investigation | 30 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-051 | Incident Severity Classification | 35 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-052 | Phishing Investigation | 35 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-053 | Endpoint Alert Investigation | 35 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-054 | Incident Timeline Reconstruction | 35 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-055 | Incident Response and Escalation | 35 | 7 | HYBRID | pass | rejected | 3 | 1 |
| CYB-056 | SOC Analyst Interview Challenge | 40 | 7 | INSTRUCTOR_REVIEW_REQUIRED | pass | rejected | 3 | 1 |
| CYB-057 | SIEM Investigation Challenge | 40 | 7 | INSTRUCTOR_REVIEW_REQUIRED | pass | rejected | 3 | 1 |
| CYB-058 | Identity Incident Challenge | 40 | 7 | INSTRUCTOR_REVIEW_REQUIRED | pass | rejected | 3 | 1 |
| CYB-059 | Cloud Security Interview Challenge | 40 | 7 | INSTRUCTOR_REVIEW_REQUIRED | pass | rejected | 3 | 1 |
| CYB-060 | Final SOC Analyst Shift Simulation | 55 | 19 | INSTRUCTOR_REVIEW_REQUIRED | pass | rejected | 3 | 1 |

## Exact candidate paths

144 paths relative to HEAD including the carried-forward 003 work
and this report. SHA-256 identifies the candidate without committing it.
The lab comparison column uses the saved worktree immediately before 004.
Other paths are listed relative to HEAD without attributing all changes
to this audit. Temporary runners and disposable stack files are excluded.

| Path | Comparison | SHA-256 |
|---|---|---|
| `docs/README.md` | tracked update | beaca2122272a5f52356ad6b8ab708e40b54298ac226af323b9f6ec52cf47b0c |
| `docs/cybersecurity-expansion/18-curriculum-matrix.md` | untracked | 80eaf2104865c53875577958f0f2c0ab05c07696e7048a99fc9957a945edbc42 |
| `docs/cybersecurity-expansion/19-student-roadmap.md` | untracked | b47c6a780067cec442e097196814141f5d2564b71085155e46591fa5a5de0ffd |
| `docs/cybersecurity-expansion/20-instructor-guide.md` | untracked | 9ccf3e92d40bdbdea80fdc2a750032eb92f633e02e9c2ab1a59b71b3a9b96a6d |
| `docs/cybersecurity-expansion/21-shift-rubric.md` | untracked | c9b9019f9dd08558b60e4481384aad62fbd4b4c75b60cdf2fa63793c0cec0e5d |
| `docs/cybersecurity-expansion/22-interview-readiness.md` | untracked | 3e0b8576574eb0b4265f41ddb971ca25afbb36ac950ac99dd2513653846e59e1 |
| `docs/cybersecurity-expansion/23-certification-coverage.md` | untracked | 5b0a5229f330b3f90212feae327e045c6ff5e8133e5893f7c7bfb83526b10b36 |
| `docs/cybersecurity-expansion/24-validation-coverage.md` | untracked | 5bad6ff283dc74ca664a0dfe2ed95c0d4ef72d61abf8109af1d9d310338e63cf |
| `docs/cybersecurity-expansion/25-release-readiness.md` | untracked | 74c44eddf25a38e88f0bc9603280e512a94e5141b544de3018f632c3d16dd779 |
| `docs/cybersecurity-expansion/26-instructor-debrief.md` | untracked | da72222826a9c26b311169cbae92aecb68de67b5e679f5b5cf66e8b87203dd6b |
| `docs/cybersecurity-expansion/27-remediation-results.md` | untracked | self |
| `docs/cybersecurity-expansion/assignment-checkpoint-40.txt` | untracked | c53560ba2e9d54bf2ac6b4aed2caa4b2b5e158c77c4cbf9bdd48436468147f4a |
| `docs/cybersecurity-expansion/assignment-inventory.json` | untracked | a72c0f8c08e21c455452728b059978bcf75502e15ddb14756e4e446a17e72c14 |
| `docs/cybersecurity-expansion/audit/README.md` | untracked | 1692597398ad97886356e4416fa84f496902a7b7f03a9c42716e752f56a6a508 |
| `docs/cybersecurity-expansion/audit/browser.cjs.txt` | untracked | ef590ca9a3d716a904d9a3c542f69ec89a280c630cc4084468a93824871a6a59 |
| `docs/cybersecurity-expansion/audit/decisions.csv` | untracked | a029d6e9ba1466864105eb9294fe04235d1250becd4c58c40da47cb2b9031bb0 |
| `docs/cybersecurity-expansion/audit/replay.test.ts.txt` | untracked | 9609e455dcb1f399e2c67eec17606e21d59c88256badab65aea2777c1d449130 |
| `labs/cybersecurity/cyb-001-identify-security-risks/lab.yaml` | 004 modified | c2d014932fc8d1ae81a0a0521953f6bd826922c27a72dbe60397bae6c5424dbe |
| `labs/cybersecurity/cyb-001-identify-security-risks/setup/seed.sh` | 004 modified | 9191184202f8729f49e3a760ea22334a9f429fb202e83fd8401f14af80cf527d |
| `labs/cybersecurity/cyb-002-cia-triad-investigation/lab.yaml` | 004 modified | efaa498d3a6bcd69514a89c2f71bc7d76437937bac4fad10c07b6a52c6396614 |
| `labs/cybersecurity/cyb-003-suspicious-login-event-analysis/lab.yaml` | 004 modified | 5e2b1507da3a504c18e4689d43a796b089abe9f2a3c4a2296299ebec119689a1 |
| `labs/cybersecurity/cyb-003-suspicious-login-event-analysis/setup/seed.sh` | 004 modified | 8d92ccaa9fb4fd58d3fe68a435146d97a8a6692f7667f45f95842313c2e2a73c |
| `labs/cybersecurity/cyb-004-file-permission-investigation/lab.yaml` | 004 modified | c3a2569719f1b973f65412bb7b01a869f0c541b4c5cdc03340d33d306c2b4ae0 |
| `labs/cybersecurity/cyb-004-file-permission-investigation/setup/seed.sh` | 004 modified | 874b0b123b460be8c17a4cb3c927c50d018226402b0e68e3100ea33a88bf8bc5 |
| `labs/cybersecurity/cyb-005-unauthorized-account-change-review/lab.yaml` | 004 modified | 291367d325b7f8399698c0594ccc1a6876b2a36a28442d61271027f7d5761ddd |
| `labs/cybersecurity/cyb-006-linux-authentication-log-analysis/lab.yaml` | 004 modified | 9651e41a1e002938f763f072405cb84ac9c289144aec6d22746f381efff5430d |
| `labs/cybersecurity/cyb-006-linux-authentication-log-analysis/setup/seed.sh` | 004 modified | 621d1bc91d2f0fec4e6afda8c70ca60a811141bb5e6b43e025014a47bc089072 |
| `labs/cybersecurity/cyb-007-secure-ssh-configuration-review/lab.yaml` | 004 modified | d2f495630ef574b885634ac69a87b6d21ff374a92cbf44b98f635bf70bba589e |
| `labs/cybersecurity/cyb-008-unexpected-process-investigation/lab.yaml` | 004 modified | 991d5ed572f7ac989a366f22025de1411ae9372916d818b940431dba4c829ddf |
| `labs/cybersecurity/cyb-008-unexpected-process-investigation/setup/seed.sh` | 004 modified | 0f747843b21f496b0cbf1a20d3bb4f5550b2fd77d6d478ed7f4c1f880593d689 |
| `labs/cybersecurity/cyb-009-excessive-privilege-review/lab.yaml` | 004 modified | 4a7c598d73d929f55e77fe05b2164744059bbc837a0b3c3ca59565fd78ef55e6 |
| `labs/cybersecurity/cyb-010-linux-soc-incident-investigation/lab.yaml` | 004 modified | ce65b7608b359b0e79d98851fb18bf1b20758e3ef7d6bf2fedaddd80d1e729e6 |
| `labs/cybersecurity/cyb-010-linux-soc-incident-investigation/setup/seed.sh` | 004 modified | 1f64d0b9800881b95e2ed3e6fabaabdb5d3043aebd92ab993b8bc80c7ff54b08 |
| `labs/cybersecurity/cyb-011-network-traffic-classification/lab.yaml` | 004 modified | d2803531d4e3bf658b164ba11044691e19bc20d3a15fbd8606b65c681a9bfd58 |
| `labs/cybersecurity/cyb-011-network-traffic-classification/setup/seed.sh` | 004 modified | 441bd9a31b1b3b4c9e628ad0a99f47b8cb2d67bae7333b35768d8f2f92446a15 |
| `labs/cybersecurity/cyb-012-firewall-policy-review/lab.yaml` | 004 modified | 389273b2dcd3d349bc0d5c9696042c5856c5ac797552c649c76d2bc1110cff30 |
| `labs/cybersecurity/cyb-013-dns-log-investigation/lab.yaml` | 004 modified | b78549f10dbb59c72cf0b35ebe691307371cb4ac280084b98693db5cb00290a5 |
| `labs/cybersecurity/cyb-013-dns-log-investigation/setup/seed.sh` | 004 modified | 2d40687197c0055eb8137fd603ec6509463143dd35d19ec005638ed511ae642a |
| `labs/cybersecurity/cyb-014-network-segmentation-analysis/lab.yaml` | 004 modified | 9d4818f3961b4819ceeafbaed2c1aaff9d53f7e4ab525f5e2469739cb5e34d4d |
| `labs/cybersecurity/cyb-014-network-segmentation-analysis/setup/seed.sh` | 004 modified | 492a6caa6cd99bb6d0a3d551ea025f43c831a6bb76e8cae6f6899af1115a9a30 |
| `labs/cybersecurity/cyb-015-network-security-incident-triage/lab.yaml` | 004 modified | 1bce11571597045f470c533a508b86060ba4b2f1b64b4e7787c09a82064044e3 |
| `labs/cybersecurity/cyb-015-network-security-incident-triage/setup/seed.sh` | 004 modified | f4d313c31899c470f5182ea28bd01bebc8077a544ff04619846f3acd398039d7 |
| `labs/cybersecurity/cyb-016-security-alert-prioritization/lab.yaml` | 004 modified | f2cdeb57da7d449fb212614472c04d64dfbdf2f28f471138dc22bc346d782a30 |
| `labs/cybersecurity/cyb-016-security-alert-prioritization/setup/seed.sh` | 004 modified | a09d3af2abbca357fb0b766d309226c2fdacc1453563cce15bea1db1c9b3092d |
| `labs/cybersecurity/cyb-017-failed-authentication-correlation/lab.yaml` | 004 modified | 96403377da78f600bd7e440ff88c46981b061422168d46c50315b3291ffe582e |
| `labs/cybersecurity/cyb-017-failed-authentication-correlation/setup/seed.sh` | 004 modified | 0f0c8c65646039ccc17a2b93bf14469fdccf4352954c22cbca43c4fde3a54d22 |
| `labs/cybersecurity/cyb-018-phishing-email-investigation/lab.yaml` | 004 modified | d9bb2440bda612c08a87de6a5cbd49c09044171f970f0453c6ba0ed7b3de4a6a |
| `labs/cybersecurity/cyb-018-phishing-email-investigation/setup/seed.sh` | 004 modified | c059e5ccc1d66c15236a25e0a6343da0fdbe27fe6f5decc2fbebf1c73a7c00d6 |
| `labs/cybersecurity/cyb-019-incident-timeline-reconstruction/lab.yaml` | 004 modified | cdc684fe9743d1fbddc7d4c986d49b4243fb0e4cf5a2cccc183c6cd5d224e90a |
| `labs/cybersecurity/cyb-019-incident-timeline-reconstruction/setup/seed.sh` | 004 modified | c19d05a6b8bc0a865d1d1a71bde1317b118c8eef51f56ea49eb0efd4b9579e6a |
| `labs/cybersecurity/cyb-020-soc-analyst-first-shift-challenge/lab.yaml` | 004 modified | b9a43eb1bb09b324d2962fc973e703ec7ffd2c3d4f76e478a33f7a2bc6fb1b9e |
| `labs/cybersecurity/cyb-020-soc-analyst-first-shift-challenge/setup/seed.sh` | 004 modified | f7e130922d4def486043d9a6b5a82f211580fa8db7c2f02aafb4d3b2e371ce93 |
| `labs/cybersecurity/cyb-021-remote-logon-review/lab.yaml` | 004 modified | 93e6bead72ecb5018fc5422ae8e0bd35fdad1d9ff7f174c172a820e3dff25390 |
| `labs/cybersecurity/cyb-021-remote-logon-review/setup/seed.sh` | 004 modified | 784fdb9256f2c1cc478720063b1c74752449212bb2b9f9955b98cbd7b26b2ac8 |
| `labs/cybersecurity/cyb-022-privileged-session-correlation/lab.yaml` | 004 modified | f2b1676dacb9c20bc4c33251486cb494ef999b0ed7ee18df06ea45f6c8ff5d8d |
| `labs/cybersecurity/cyb-022-privileged-session-correlation/setup/seed.sh` | 004 modified | a7ef1aeddf9e51e9df40b51329db056b966670a9babffd4388ed7078c3182c58 |
| `labs/cybersecurity/cyb-023-folder-permission-audit/lab.yaml` | 004 modified | a774249d37924362d9d93743060f889a7a5a0841a140fbbab5e75baf77fa891a |
| `labs/cybersecurity/cyb-023-folder-permission-audit/setup/seed.sh` | 004 modified | 84adf0a92382689d5aae245a0899634ad0a4cbeb8278df725b3b16304ca784dc |
| `labs/cybersecurity/cyb-024-patch-verification/lab.yaml` | 004 modified | c11214044b49102117dedc4d5f88b257af26725ed1c689774bbd6720838a11dd |
| `labs/cybersecurity/cyb-024-patch-verification/setup/seed.sh` | 004 modified | 222411f3711fd59f18dd32a9eabac77da26c7681a6cd583f037cc5fb20ccca59 |
| `labs/cybersecurity/cyb-025-audit-coverage-gap/lab.yaml` | 004 modified | d4ecdb981febf8cef5ddf11cf504da2cf30eab5f4467867c70e2bdbbfd75a6c6 |
| `labs/cybersecurity/cyb-025-audit-coverage-gap/setup/seed.sh` | 004 modified | 370c5d6ec26ebe7388f6ffa0f219e794af6b271b071c4f6c25bce0d9e6d5cb10 |
| `labs/cybersecurity/cyb-026-nested-group-access/lab.yaml` | 004 modified | 8289bebf3b04c4982488fd4d8815d81d720482a05a85cf72915b94a0fb020d87 |
| `labs/cybersecurity/cyb-026-nested-group-access/setup/seed.sh` | 004 modified | 77dede9fd8ade87dac044d9cb9f1833ee178861b05a969327bd03f7561343854 |
| `labs/cybersecurity/cyb-027-directory-change-authorization/lab.yaml` | 004 modified | 4e632e218db85cd411a9811caa60f01ca06b69033debbcd8087b238162a4b405 |
| `labs/cybersecurity/cyb-027-directory-change-authorization/setup/seed.sh` | 004 modified | e42dfb45116d2eeb8dae9baa72f4a993e8a9978b60226d6223b00667600d1f91 |
| `labs/cybersecurity/cyb-028-dormant-directory-accounts/lab.yaml` | 004 modified | 7f7f938c8ca87ad327c7f363e46d98d065cf14527a2fc084cb673399abd83c8b |
| `labs/cybersecurity/cyb-028-dormant-directory-accounts/setup/seed.sh` | 004 modified | b3657c55417f000ad166b76ab9f5cc66cae142df7491de76fee676967f1be4f3 |
| `labs/cybersecurity/cyb-029-least-privilege-role-selection/lab.yaml` | 004 modified | e35522ce719e9c5ce5ce1c4f704ac8e1ba9b3572f2985417a9e4a1fadd594df6 |
| `labs/cybersecurity/cyb-029-least-privilege-role-selection/setup/seed.sh` | 004 modified | 7716bc718b0e4bf9311f7261c88afbbc3a650d2a5ff486733388cbbedbf42194 |
| `labs/cybersecurity/cyb-030-conditional-access-exceptions/lab.yaml` | 004 modified | 5834d1efc8178ec8992e76ca191a741b37e3de24d27cb22d51f63b85542754d5 |
| `labs/cybersecurity/cyb-030-conditional-access-exceptions/setup/seed.sh` | 004 modified | 8b5355e3507d3f3b5256713d5a7b47d6f9faca5b9ddce06b3a36e647a707c202 |
| `labs/cybersecurity/cyb-031-siem-ingestion-health/lab.yaml` | 004 modified | bd55e6617a6ef79fb4345e44f31cff1f6543974fa4a9f217d07c9f7ddcf62329 |
| `labs/cybersecurity/cyb-031-siem-ingestion-health/setup/seed.sh` | 004 modified | 26f94b4712ff1ddcfe5143f82c4e9bb45fe53820f5933164cda5c87ff68bc1ca |
| `labs/cybersecurity/cyb-032-kql-event-filtering/lab.yaml` | 004 modified | 55bf9dc3585c498d3eb6e1b2068d200488568abd097df52787b39a8f88f21bae |
| `labs/cybersecurity/cyb-032-kql-event-filtering/setup/seed.sh` | 004 modified | b0efcb11269f650c4ba86945a4c584f145ec5e57d34273b6d2f18ea7ff4078c1 |
| `labs/cybersecurity/cyb-033-kql-grouped-counts/lab.yaml` | 004 modified | 3c54f710e99eb40b217e1df74e9419839d9a7835df072364af86b6bf24107fd3 |
| `labs/cybersecurity/cyb-033-kql-grouped-counts/setup/seed.sh` | 004 modified | fd5c35e4202d4336fe5f8f37196f70984a826297aa4882dbf476afc8c4b4d35e |
| `labs/cybersecurity/cyb-034-kql-join-interpretation/lab.yaml` | 004 modified | fbbe08cfef34d1523f90691072bc607b97897b5150149c069ed2d0578332d472 |
| `labs/cybersecurity/cyb-034-kql-join-interpretation/setup/seed.sh` | 004 modified | 031bec44631da76c310a807a2cb19a4760fd62300e28147b1853dc66cfaef2c6 |
| `labs/cybersecurity/cyb-035-three-source-time-correlation/lab.yaml` | 004 modified | 9dc978b2ffa1634abade9853629b01d386e06efd0fd28d325b9703e0eee5a821 |
| `labs/cybersecurity/cyb-035-three-source-time-correlation/setup/seed.sh` | 004 modified | d486ae405e4131ec7f49213775829b1ca4279f925cc86b187a50469659393539 |
| `labs/cybersecurity/cyb-036-maintenance-false-positives/lab.yaml` | 004 modified | 72bd8dbf5db2acce77590a305aeaa1171874bc8b6d6d79fd895dd83f2b937f00 |
| `labs/cybersecurity/cyb-036-maintenance-false-positives/setup/seed.sh` | 004 modified | e4c3457e678216aa98a5c41f10ffe862bd4a84a39e0dfe71179c1d7c9c04a3db |
| `labs/cybersecurity/cyb-037-incident-scope-and-ownership/lab.yaml` | 004 modified | 2c82efe38d687ae8407938a24b7aa4c82166b4818388946e5ca8cd6da6f3d647 |
| `labs/cybersecurity/cyb-037-incident-scope-and-ownership/setup/seed.sh` | 004 modified | bbd37745a32f1ada1cdc54055b01827ee0d938537e895dae762ac7f83f007185 |
| `labs/cybersecurity/cyb-038-evidence-custody-review/lab.yaml` | 004 modified | 836166e85550b71c8a24fb834e64bfa2482a97419caaf3c4c4bc478a760691f8 |
| `labs/cybersecurity/cyb-038-evidence-custody-review/setup/seed.sh` | 004 modified | 06ad0c782c26688af627f4f019b1bad69b6581fce6a5be5b189d14481e2007f5 |
| `labs/cybersecurity/cyb-039-containment-decision/lab.yaml` | 004 modified | 6031db3dd123c21a88465d5904daf6beba10eff1f13827d5fcac6adda35a55f0 |
| `labs/cybersecurity/cyb-039-containment-decision/setup/seed.sh` | 004 modified | 288786d500369c2d5f6eab9ce745827e80c2ceaad7add48ae90f9e2546c694e1 |
| `labs/cybersecurity/cyb-040-recovery-handoff-challenge/lab.yaml` | 004 modified | 83e1dc2933e6012b0151ce9c3469bd5f484c54b5c65bdce81755466a486ab37c |
| `labs/cybersecurity/cyb-040-recovery-handoff-challenge/setup/seed.sh` | 004 modified | 53e2c6a71e2dfd49adb2de3488db89d3e48078cc8e8b1d8e4041574b065820db |
| `labs/cybersecurity/cyb-041-identity-access-review/lab.yaml` | 004 modified | 3caa71f0e61790a0d576ad3a3ce65fe5b969a4a303104c1e235846cb9ebfa3e5 |
| `labs/cybersecurity/cyb-041-identity-access-review/setup/seed.sh` | 004 modified | c596c0b10ec2d6e368414f0c4ccd772d0de65f243b8e0ec5a9f7e46c7b5cfd96 |
| `labs/cybersecurity/cyb-042-excessive-permission-investigation/lab.yaml` | 004 modified | 0ee7480a7f0a6ff7b6a8b2226c100c0a3440444016528fcc7199ad63376265df |
| `labs/cybersecurity/cyb-042-excessive-permission-investigation/setup/seed.sh` | 004 modified | 4c2a66e946bd64aa189616d4c7c78d52012eb958e1c1d211b7971ba37b02b219 |
| `labs/cybersecurity/cyb-043-mfa-and-identity-security/lab.yaml` | 004 modified | 61206eecd5127887ae878b263f182cf9cf08567b2e63b1bc7c5fa149f9a84483 |
| `labs/cybersecurity/cyb-043-mfa-and-identity-security/setup/seed.sh` | 004 modified | 6d8494d51ec2d3ce7b722351b988ac5d9cb57add53d50bc283847cd058663b59 |
| `labs/cybersecurity/cyb-044-service-account-governance/lab.yaml` | 004 modified | 70ebf52165191210d24bbbd29ef912f8a5a30ed704d1d45fdd2ce11d1d459c2b |
| `labs/cybersecurity/cyb-044-service-account-governance/setup/seed.sh` | 004 modified | 233c6ea90d79b50f7b147597372f7848cee0c40f5732f2e37d96c4c69a1ab7fb |
| `labs/cybersecurity/cyb-045-employee-offboarding-investigation/lab.yaml` | 004 modified | f611c0539c3e1846747d0f1af6936554c781ad0bf05f75ebcf4dde8185015fe1 |
| `labs/cybersecurity/cyb-045-employee-offboarding-investigation/setup/seed.sh` | 004 modified | b200a21dd08fc385b60b4b8d5cc3b1d6ca52566555f68acfed4478d37de44210 |
| `labs/cybersecurity/cyb-046-aws-cloudtrail-log-analysis/lab.yaml` | 004 modified | fb476515e88f707cd3fec463ef486f3312e2849121b8eb1f89bb1f38872f37b5 |
| `labs/cybersecurity/cyb-046-aws-cloudtrail-log-analysis/setup/seed.sh` | 004 modified | eb64482bae598c286263e4e80afc54813fec94cdf9d6363dd1af0bbcb260084f |
| `labs/cybersecurity/cyb-047-cloud-storage-exposure-review/lab.yaml` | 004 modified | fef9de54397f496c2bbf97676060d2d674414abbf2e25b9e8483504bdb85d4b2 |
| `labs/cybersecurity/cyb-047-cloud-storage-exposure-review/setup/seed.sh` | 004 modified | 828f03fab6ce8c4daccad647ac26cb7e4fb39db6f862ed587cea8b85a0b57f81 |
| `labs/cybersecurity/cyb-048-cloud-security-group-review/lab.yaml` | 004 modified | 3018a9b0608f2e467bc45f28584c9ef13996141b1b2b6ba0ec5683ff6b9ff3b0 |
| `labs/cybersecurity/cyb-048-cloud-security-group-review/setup/seed.sh` | 004 modified | 6cd2b7632151353752a9c82f5a554847fd1b9530685b2aa90fbf115162920d1f |
| `labs/cybersecurity/cyb-049-iam-policy-risk-assessment/lab.yaml` | 004 modified | 92bc20389813bfbbdb4668aa2630181d1f8ed60cd63b9f4d82e9ffb97d39ed27 |
| `labs/cybersecurity/cyb-049-iam-policy-risk-assessment/setup/seed.sh` | 004 modified | 50f4b010a96ebf4ffde3e229ad65c649cd56540814e8c78a839c1e881948fd10 |
| `labs/cybersecurity/cyb-050-cloud-security-incident-investigation/lab.yaml` | 004 modified | 98a6aecd6de2c160ca60b9cf2ed1d1d69e1ae8adc4a0c8e46199230c133ac04f |
| `labs/cybersecurity/cyb-050-cloud-security-incident-investigation/setup/seed.sh` | 004 modified | 4bf5d7e7db8cbb504b344858515c570baaeb3b17630534af6305ce5b2ef3a926 |
| `labs/cybersecurity/cyb-051-incident-severity-classification/lab.yaml` | 004 modified | 637b7f1e9fb39d88a2c1a76322b9059ee6cc566cbc0857e96cbf32163ca16343 |
| `labs/cybersecurity/cyb-051-incident-severity-classification/setup/seed.sh` | 004 modified | b6d9d0ac27606c1998682ad5644014b98b6856f0e36e48df146d156f41e50f0f |
| `labs/cybersecurity/cyb-052-phishing-investigation/lab.yaml` | 004 modified | 66000f2f50061ef96a747d06674404379cfaa25a190657062da44660f7082f4e |
| `labs/cybersecurity/cyb-052-phishing-investigation/setup/seed.sh` | 004 modified | c08e157cad6617a5aabcc493b60901f6b9a035f8a097f843504ed9d7dd5afbbe |
| `labs/cybersecurity/cyb-053-endpoint-alert-investigation/lab.yaml` | 004 modified | 6b42987439383c7559c643fcb8d5cce8aebf2a180b8cbe3cc275ca60fee2a920 |
| `labs/cybersecurity/cyb-053-endpoint-alert-investigation/setup/seed.sh` | 004 modified | 04b92e07a502b58aec4b13aa6acbb7da7b2a7c8d8a916d1ede416e0f41c40050 |
| `labs/cybersecurity/cyb-054-incident-timeline-reconstruction/lab.yaml` | 004 modified | 02dc7fc942e8e861941eb223358bec91d7ca19a1cc691859fa81601cd108ee46 |
| `labs/cybersecurity/cyb-054-incident-timeline-reconstruction/setup/seed.sh` | 004 modified | 0a9e84c85159726916faf695721137080bdec2f586840aea01b7c8a55da238d4 |
| `labs/cybersecurity/cyb-055-incident-response-and-escalation/lab.yaml` | 004 modified | 9c37ddb927ecedfa428e3e956b4924375fd548a2cdab4f5c5ef04af07451ab9d |
| `labs/cybersecurity/cyb-055-incident-response-and-escalation/setup/seed.sh` | 004 modified | dbdff9385b5084943da096a025783a56ab746271507810c55410903d82135eae |
| `labs/cybersecurity/cyb-056-soc-analyst-interview-challenge/lab.yaml` | 004 modified | 826dbca42df1434306d8a17bde6a5ed44a8c7b3e331e56ec2d0fb82773884b3b |
| `labs/cybersecurity/cyb-056-soc-analyst-interview-challenge/setup/seed.sh` | 004 modified | e70ddf898dab5b547efd27f63cc18fba329775ace760ce7c4efb8c370af58734 |
| `labs/cybersecurity/cyb-057-siem-investigation-challenge/lab.yaml` | 004 modified | 283a39530a57f1ae8d1237f6c15bdb789d9818a73cf92fa316111f613ac7bd32 |
| `labs/cybersecurity/cyb-057-siem-investigation-challenge/setup/seed.sh` | 004 modified | 46a2ca4f8b718ff8fe476b3f4695a03591d5cc676fe85ce6f7a0f15793c8deae |
| `labs/cybersecurity/cyb-058-identity-incident-challenge/lab.yaml` | 004 modified | 5b78b24b43df54901c16e7d6b293f60da6721c3aa2af0a49a89d0409ce0f7b8e |
| `labs/cybersecurity/cyb-058-identity-incident-challenge/setup/seed.sh` | 004 modified | ff646eaac743a56a9d189e4d5f2dc17a26831c5e50d957593bac4201f3170cf5 |
| `labs/cybersecurity/cyb-059-cloud-security-interview-challenge/lab.yaml` | 004 modified | e9ca5ffd2e8ff46fbdff85fcf001153d52f3b7a8d39362256dfeede8a25870a6 |
| `labs/cybersecurity/cyb-059-cloud-security-interview-challenge/setup/seed.sh` | 004 modified | f0d25fb9ebc22d0cb68de667b5fff0564af6b748e22fdd771a8073c2fed08790 |
| `labs/cybersecurity/cyb-060-final-soc-analyst-shift-simulation/lab.yaml` | 004 modified | 1913dd040c44b0657a030f0afa38bb8c6c1608ef3044fc1142bb8a035831f747 |
| `labs/cybersecurity/cyb-060-final-soc-analyst-shift-simulation/setup/seed.sh` | 003 carried | 259b7aa2b9e86e872448228b23e6a7bb4bf0b7a9324bf425716952354ecfe48e |
| `labs/learning-paths/cybersecurity-analyst.yaml` | tracked update | 62bd3d00100951947928e1a5762e49c679aa59ce106dfa73bb0f1de2d22ef6bc |
| `labs/learning-paths/devops-engineer.yaml` | tracked update | d69b0c71527cb8177f324dfff0b11086ac8868d6a6cf58c39d46a8e9d4e4d870 |
| `labs/learning-paths/skills.yaml` | tracked update | 70fe766d5150786707054dfb4019e845b46b90460032afe55d3ee8415bd9228c |
| `scripts/cyber-query-practice.mjs` | untracked | da48b952a9ab7e72c093c77f4bd568f9611671169335ba6fa313bef1547eec32 |
| `scripts/cyber-query-practice.test.mjs` | untracked | 28d3c8a1c198b78ce9195576869c05bf598a23c292616d1ac3805e8e38cf4431 |
| `services/lab-orchestrator/src/learning-paths.ts` | tracked update | a0e2bf4d1efd3f1eb42dedb43674ac0b3b076dcfa7047543b983909f261ad946 |
| `services/lab-orchestrator/src/requirements.ts` | tracked update | aca3bbd3731b2a66949448b634bdd61e601df8bb5f5c600d399544c366047625 |
| `services/lab-orchestrator/test/learning-paths.test.ts` | tracked update | f219b49a16c8049a50937cf1f42940ca80bdd41eb31537bcc30d2571c0e1dfd6 |
| `services/verifier/src/handlers/filesystem.ts` | tracked update | 155f3db729903109759e0f841f1a78c0176bbbd6e62ac9c25590e9fdeb712e65 |
| `services/verifier/src/handlers/linux.ts` | tracked update | 1541144e50e9a502b8dc7dfbc7e9e13715e5200f5e7b04ae80644924ad87cd4a |
| `services/verifier/src/handlers/teaching-policy.ts` | untracked | cce237d880ce5a1d89e21ac3ae9fb405cf6505f559dc232097c622eb03b2e6c5 |
| `services/verifier/test/cybersecurity.test.ts` | tracked update | 512d4687133725c9994c6fbce7220d6ce4a17328122b1cd00013a1181d916723 |

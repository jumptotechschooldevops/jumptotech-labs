# CYBER-INTEGRATION-001 • Local classroom checkpoint

24 December 2026. Integration branch `integration/cyber-assignments-001`.
The first parent is Assignment Management
`8aa35d99d6ccff1f1e22a7dab5c242a67cac07d6`.
The second is Cybersecurity Labs
`e2235493b6e3d37fe98b432b719f9aac6484cb3c`.
The integration tree contains the existing labs from both parents. No new labs
or certification publications were made.

## Резюме для руководства

В отдельной локальной рабочей копии объединены практикум по кибербезопасности
и управление заданиями. Каталог содержит 199 лабораторных работ, из них
60 по кибербезопасности. Все 60 доступны преподавателю и проверены через
учебные задания. Исходные ветки сохранены.

Автоматический зачёт разрешён для 007 и 012 в пределах конкретных настроек.
52 работы требуют разбора доказательств, ещё шесть — наблюдения преподавателя
или защиты. После выполнения всех заданий первым студентом 58 работ остались
на проверке. Во втором сценарии преподаватель дал обратную связь и отдельно
утвердил оценку 94% за 005. После перезапуска PostgreSQL оценка, комментарии
и ожидающие проверки работы сохранились.

Стенд использует вымышленные учётные записи и изолированные контейнеры Linux.
Windows, AD, SIEM и облачные события смоделированы. Интеграция готова к локальной
проверке. До выпуска нужны независимая оценка качества обучения, пилот с
новичками, проверка нагрузки и защищённый порядок передачи отчётов. Запуска
в производственной среде и публикации материалов сертификации не было.

## What the integration enforces

| Inventory classification | Count | Result with full technical evidence |
|---|---:|---|
| FULLY_AUTOMATED | 2 | CYB-007 and CYB-012 may receive automatic credit with matching server proof. |
| HYBRID | 52 | Provisional score only until instructor approval. |
| INSTRUCTOR_REVIEW_REQUIRED | 6 | CYB-005 and CYB-056 through CYB-060 require explicit instructor approval. Instructor mode withholds a provisional score. |

The [inventory](../cybersecurity-expansion/assignment-inventory.json) is
checked against the merged registry. The previous pins for 004 and 012
were obsolete. Assignment evidence now recognizes only the reviewed
parsed definitions of 007 and 012. A changed definition loses automatic
eligibility. An automatic assignment containing cybersecurity labs requires
every selected pass even with a lower percentage threshold. Unverified
claims supplied by the browser received zero credit.

A pending cybersecurity submission cannot be approved until its saved
snapshot contains every required technical pass. A later pass requires
revision and resubmission. Override cannot replace initial review.
Feedback alone leaves the submission pending. The instructor must check
the separate lock indicator for 005 and both reports and defense for 060.
The software records the instructor decision. It cannot verify the quality
of that decision. Instructor-led and hybrid tasks can combine labs.
Approval is per submission for the entire assigned set.

## Local verification

- The catalog validator loaded 199 definitions and both paths with zero
  errors or warnings. All 60 cybersecurity IDs and grading classifications
  matched the instructor API. All 14 classroom templates were available.
  The assignment picker displayed 60 cybersecurity entries.
- Chrome used four synthetic OIDC identities on loopback. The main run
  used browser-authenticated requests and the WebSocket terminal. One
  learner received 14 cybersecurity assignments covering all 60 labs,
  plus LINUX-001 and NET-002. Each started in an isolated Linux container,
  failed its initial check, passed after scripted fixture work, and was
  verified from both instructor and student accounts. Only 007 and 012
  produced cybersecurity proof rows. Linux completed and Networking
  remained pending.
- The first instructor dashboard shows 16 assignments, 2 completed and
  14 awaiting review. The latter represent **13 cybersecurity submissions
  covering 58 labs plus one Networking submission**. The other class used
  the actual UI to create, publish, start, launch and submit 005. A pending
  override and a student approval were rejected. Instructor feedback
  preceded the explicit 94% approval. This separate exercise explains
  the 61 successful cybersecurity attempts across two students.
- Unauthorized student actions, foreign instructor access and cross-student
  read, terminal, grading, reset and deletion were rejected. Fresh browser
  contexts checked both rosters, feedback, score, saved passes and pending
  status after restarting the private PostgreSQL server.
- The workspace TypeScript checks passed. The following distinct suites
  passed. Ten database-gated cases skipped in the initial API run were
  enabled in the isolated database run. The earlier targeted web run
  overlaps the full web suite and is omitted.

| Suite | Passed |
|---|---:|
| Assignment, classroom and path API | 80 |
| API authorization and session controls | 47 |
| Database integration, including assignment and progress persistence | 12 |
| Web | 353 |
| Cybersecurity and Linux verifiers | 152 |
| Learning paths | 27 |
| Total | 671 |

The permanent API tests in `apps/api/test/cyber-assignments.test.ts`
exercise all 60 records individually. The browser run tested grouped
homework and one separate UI approval. Screenshots show synthetic accounts.

[Instructor dashboard](screenshots/instructor-dashboard.png) ·
[Pending capstone review](screenshots/instructor-pending.png) ·
[Instructor grade](screenshots/instructor-grade.png) ·
[Student homework](screenshots/student-homework.png) ·
[Student awaiting review](screenshots/student-pending.png) ·
[Student grade and feedback](screenshots/student-approved.png)

## Remaining limits

This is a local engineering checkpoint. The proof digest covers parsed
definitions, excluding paths. It does not attest to seed or verifier
binaries. Older grades were not migrated or backfilled. Rehearse upgrades
with synthetic historical data before release. This run did not test
concurrent class load, real directory or security products, production
configuration or independent student reasoning. Keep instructor keys and
synthetic answer fixtures out of learner distribution. Confirm how reports
are retained before disposable sessions end and resolve the open items in
the [education review](../cybersecurity-expansion/28-engineering-checkpoint.md).

[CYBER-INTEGRATION-002 · Проверка нагрузки, восстановления и пилот](002-release-validation.md)

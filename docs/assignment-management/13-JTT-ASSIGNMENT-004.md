# JTT-ASSIGNMENT-004 • 2026-12-24

## Итоги

На отдельном стенде подтверждено реальное выполнение LINUX-001 и LINUX-002. Сервер засчитал одно задание из двух и выставил 50% при первой отправке. После второго прохождения и новой отправки результат стал 100%. Повтор запроса не создал дополнительной оценки. Прогресс обновляется по проверкам, итоговая оценка фиксируется при отправке. Рабочий демостенд на 45911 сохранён с отключённым запуском лабораторий.

## Root cause and scope

The classroom preview explicitly sets LAB_LAUNCHES_PAUSED=true and LINUX_PROVIDER_ENABLED=false. It can display stored evidence but cannot provision a new Linux container. The grading path worked unchanged with a functioning runtime. No production authorization or scoring change was needed.

## Reproduce locally

From the assignment worktree use the existing macOS dependencies, local PostgreSQL binaries, Chrome, Docker Desktop socket and installed arm64 jumptotech/lab-linux:latest image. Reserve loopback ports 45931–45937. Start only when free.

~~~sh
bash scripts/assignment-management/live-qa.sh
~~~

In another terminal run the following commands separately. Review mode keeps Chrome open until the coach window closes. Run the UI check in another shell while the assignments are still current.

~~~sh
node scripts/assignment-management/live-browser.mjs --review
node scripts/assignment-management/live-browser.mjs --verify-ui
bash scripts/assignment-management/regression.sh
npm test -w services/verifier -- linux-verifier.test --maxWorkers=1
~~~

Open http://127.0.0.1:45931/#/assignments in the dedicated QA profile. Local OIDC identities are coach, coach-two, student-one and student-two. Use only this disposable issuer. Ctrl-C in the QA launcher stops its own services and reports leftover owner-scoped containers. The private temporary cluster and logs remain local after shutdown. Never share that directory.

## Evidence

The authenticated Chrome contexts used the actual assignment and session HTTP endpoints for writes and the browser WebSocket terminal for commands. UI checks covered login, reload, status badges, both links, progress bars and final scores. This was a protocol and browser test, not a click-by-click walkthrough of every form. Only synthetic identities were provisioned directly. No completion inserts or mock verification in the live run.

- First run passed both labs and confirmed duplicate rejection. Expanded run observed a failed baseline for both labs, then 5/5 and 7/7 successful checks. A third container tested partial work followed by a fresh LINUX-001 pass.
- Read-only PostgreSQL aggregate across both runs showed three PASSED LINUX-001 attempts and two PASSED LINUX-002 attempts, each checked twice. No remaining containers matched the private runtime owner after teardown of lab sessions.
- The student could not supply a score. A second student could neither start the assignment nor check the first student's session. The second instructor could not see the work.
- Fresh-only credit started empty despite historical passes. One new pass produced 1/2. Previous credit enabled produced 2/2. A locked deadline rejected submission despite 2/2. Late-enabled submission earned 100%. Repeated lab success preserved the earlier grade.
- Screenshots show [coach](screenshots/004/coach.png), [student](screenshots/004/student.png), [deadlines](screenshots/004/deadlines.png) and [status comparison](screenshots/004/status.png).

## Regression

The initial API run stalled because the test issuer used 45931. Interrupted only that regression job. The fixture now requests a free loopback port and propagates listener errors. Signature and rejection assertions remain intact.

Tests: 653 passed, 0 failed across final targeted runs. API 80, web 351, Linux verifier 64, progress 155 plus 3 host guard cases skipped under database mode and passed separately. Web build, API/web/progress typechecks and git diff --check passed. Conventional regression fixtures include simulated state. They are separate from live evidence.

## Release limits

Local QA only. The development terminal uses a private loopback copy with local PTY helper permissions. Production requires an approved isolated runtime, restricted terminal broker, managed identity, durable database, monitored progress writes and capacity testing. Results cover two Linux labs only. No verification of other tracks, production infrastructure or concurrent classroom load.

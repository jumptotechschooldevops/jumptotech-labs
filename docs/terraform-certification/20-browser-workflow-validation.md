# TF-CERTIFICATION-003 — Browser workflow validation

The final Chromium walkthrough passed against the already running disposable preview at `http://127.0.0.1:45871/#/tracks/terraform/certification`. The original API process stayed up. Its loaded code predates the new release loader. The new code was exercised separately in API and database tests. The preview now contains synthetic activity for student-one and student-two. No test account was reset.

## Workflow evidence

- [Student dashboard](screenshots/qa-003/dashboard.png) and [certification overview](screenshots/qa-003/overview.png) loaded through local OIDC.
- [Study](screenshots/qa-003/lesson.png) found the locking lesson, accepted a written check and displayed comparison feedback. Completion survived refresh.
- [Interview](screenshots/qa-003/interviews.png) saved the synthetic answer and a self-rating of three. The reloaded record retained the rating.
- [Practice](screenshots/qa-003/practice.png) retained the bookmark and attempt ID after reload, accepted five submissions, revealed feedback after submission and displayed the score.
- [Exam selection](screenshots/qa-003/forms.png), [active exam](screenshots/qa-003/exam.png) and [results](screenshots/qa-003/results.png) covered autosave, review flags, confirmation, result history and authorized review.
- The recommendation opened practice with the selected objective. Recomputing counts from the recorded practice and exam attempts confirmed a zero-correct objective was selected.
- [Tablet overview](screenshots/qa-003/tablet.png), [mobile overview](screenshots/qa-003/mobile.png) and [mobile exam](screenshots/qa-003/mobile-exam.png) passed viewport overflow checks. Desktop was 1440 × 1024, tablet 768 × 1024 and mobile 390 × 844.

The first automated walkthrough timed out matching the exact label of a select with nested option text. The updated test uses the accessible combobox role and checks the exact selected objective. The final run passed. Synthetic written responses and identity text are masked in these internal captures. Browser tests block external page requests. These are emulated viewport checks, not a physical device or assistive technology audit.

## Reproduction

Use only an isolated development preview with disposable students and no active assessments. With Playwright and a compatible local Chromium installed, run the following from the repository root.

```sh
node scripts/terraform-certification/browser.mjs
```

Set CHROME to the installed Chromium executable if Playwright cannot find it. Each run writes synthetic attempts and replaces the QA screenshots. Never point the walkthrough at production or real accounts.

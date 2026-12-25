# Local QA on 95923164 plus working changes

| Check | Outcome |
| --- | --- |
| Content validator with --hcl | Passed inventory, answer mappings, 736 multi-select subsets, five forms, 33 parsed snippets and documentation checks |
| Workspace typecheck and web build | Passed |
| Web Vitest | 341 passed |
| Progress Vitest with disposable PostgreSQL | 155 passed, 3 skipped including suite-specific exclusions |
| API Vitest | 1,058 passed, 121 skipped, 2 failed on full run |
| Targeted API rerun | 34 passed including all 27 certification tests and the reliability simulation. One TF-009 failure remains |

The seed 7 five-student simulation failed once and passed on rerun. Investigate intermittency separately. platform-sec-expected-values.test.ts reports that a TF-009 published check label contains a graded value. The lab and test match the baseline. Refer this to lab QA. No lab implementation was changed.

Certification tests cover exact sets, deadlines, access checks, denied review and 47, 48 and 60 correct. An overdue synthetic E2 record in disposable PostgreSQL finalized without a browser at its deadline with zero points and revision advancing from one to two.

Chromium through test OIDC passed the study, interview, quiz and exam flows, autosave and reload, flags, review, cross-user denial, anonymous and unauthorized denial, concurrent start conflict, malformed save rollback and Vite file restrictions. See [screenshots](11-student-interface.md). An exact-string scan of built assets and maps found no bank explanation or interview answer or technical explanation. This is a regression check with limited scope.

Run sequentially from the repository root with local dependencies installed.

```sh
python3 -B scripts/terraform-certification/validate.py --hcl
npm run typecheck
npm run build -w @jumptotech/web
npm test -w @jumptotech/web -- --no-file-parallelism
npm test -w @jumptotech/api -- --no-file-parallelism
```

Run database tests only with RUN_DB_TESTS=1 and TEST_DATABASE_URL pointing at a separate empty disposable test database. Never target the preview database with the regression suite. Live lab launches, production identity, real mobile devices, screen readers and independent educational approval remain outside these results.

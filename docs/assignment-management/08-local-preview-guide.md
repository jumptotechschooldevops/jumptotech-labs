# Disposable local preview

The application uses the existing monorepo dependencies, PostgreSQL client and server utilities on PATH, Bash, OpenSSL, curl and lsof. From a fresh terminal on this Mac run the following only when the assignment preview is stopped.

```sh
cd ~/jtt-terraform-certification
bash scripts/assignment-management/preview.sh
```

Open [Assignments](http://127.0.0.1:45911/#/assignments). Choose Sign in. Use coach or coach-two for separate instructors and student-one, student-two or student-three for learners. The existing local E2E identity fixture accepts a username alone. Use a private window for the second account. Never enter a real credential. This fixture has no production identity verification.

The web server uses port 45911, API 45912, OIDC fixture 45913, PostgreSQL 45914 and metrics 45915, all loopback. [API health](http://127.0.0.1:45912/health) checks the new instance. The launcher creates a fresh cluster and seeds five synthetic identities. Launches are paused. Use Hybrid or Instructor for a manual walkthrough. Stop with Ctrl-C in the launching terminal. Private disposable files remain in the reported temporary directory. Never commit them.

The separate [Certification Center preview](http://127.0.0.1:45871/#/tracks/terraform/certification) continues on its original ports. Use student-one there. The older running API does not serve the new assignment endpoint. The assignment instance does not receive certification draft privileges.

## Repeat validation

```sh
cd ~/jtt-terraform-certification
bash scripts/assignment-management/regression.sh
npm run typecheck -w apps/api
npm run typecheck -w apps/web
npm run typecheck -w services/progress
CHROME="$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-mac-arm64/chrome-headless-shell" node scripts/assignment-management/browser.mjs
```

Regression creates its own temporary PostgreSQL cluster on 45916. The browser script needs the assignment preview and a locally installed Playwright Chromium executable. It writes synthetic records and replaces screenshots. Run on a clean disposable preview for reproducible images.

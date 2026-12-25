# Local preview on macOS

Use Node 22, npm, PostgreSQL utilities (initdb and pg_ctl), openssl, curl and lsof on PATH. Use a trusted local machine with free loopback ports 45871 through 45874. With dependencies already installed, skip the npm ci line.

```sh
cd ~/jtt-terraform-certification
npm ci --ignore-scripts --no-audit --no-fund
bash scripts/terraform-certification/preview.sh
```

Open `http://127.0.0.1:45871/#/tracks/terraform`, select Sign in, enter `student-one` or `student-two` and press Enter. Select Certification Center or go directly to `http://127.0.0.1:45871/#/tracks/terraform/certification`. Use separate browser profiles for isolation. Use synthetic text only.

The launcher starts Vite on 45871, API on 45872, fixture issuer on 45873 and PostgreSQL on 45874. Keep the terminal open. It prints a private directory for logs and data. Empty Kubernetes configuration may cause reaper warnings. Lab launches are paused. Do not add cloud credentials. Ctrl-C stops this preview and retains the private temporary directory. A new launch creates a fresh cluster. Keep logs, password and database files out of Git.

For the walkthrough, use fresh accounts and a locally installed Playwright Chromium. From a second terminal in the repository run `node scripts/terraform-certification/browser.mjs`. Set CHROME to the absolute path of a compatible Chromium executable if outside Playwright's default location. This writes test progress and replaces the ten screenshots.

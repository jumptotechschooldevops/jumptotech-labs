/**
 * The quality gates are wired to the code they claim to cover.
 *
 * Each of these was a way for CI to stay green while checking less than it
 * said, found in the release-engineering audit:
 *
 *   · `npm run typecheck` walked the workspaces only. scripts/ is not one, so
 *     validate-labs, production-config-check, verify-network-policy, tls-check
 *     and the five-student gate ran under tsx — which strips types without
 *     checking them — and were never typechecked at all.
 *   · `test:security` names its suites as vitest filters. vitest exits 0 when
 *     one filter matches nothing as long as another matches something, so a
 *     renamed security suite would silently leave the gate (measured:
 *     `vitest run test/does-not-exist.test.ts test/protocol.test.ts` → exit 0).
 *   · `sandbox-image-binaries-integration.test.ts` (BETA-P0-019: the suite that
 *     found `/usr/bin/stat` missing from the Alpine images) was never invoked by
 *     any CI job, Make target or npm script.
 *
 * Read from the files, not by running CI: what is asserted is the wiring.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (file: string): string => readFileSync(path.join(REPO_ROOT, file), 'utf8');

interface Manifest {
  workspaces?: string[];
  scripts?: Record<string, string>;
}
const rootManifest = JSON.parse(read('package.json')) as Manifest;
const rootScripts = rootManifest.scripts ?? {};
const workflow = read('.github/workflows/quality-gates.yml');
const makefile = read('Makefile');

/** Workspace directories, resolved from the same globs npm uses. */
function workspaces(): string[] {
  const found: string[] = [];
  for (const pattern of rootManifest.workspaces ?? []) {
    const segments = pattern.split('/');
    const candidates =
      segments.length === 2 && segments[1] === '*'
        ? readdirSync(path.join(REPO_ROOT, segments[0]!)).map((entry) => `${segments[0]}/${entry}`)
        : [pattern];
    for (const candidate of candidates) {
      if (existsSync(path.join(REPO_ROOT, candidate, 'package.json'))) found.push(candidate);
    }
  }
  return found.sort();
}

function workspaceScripts(workspace: string): Record<string, string> {
  return (JSON.parse(read(`${workspace}/package.json`)) as Manifest).scripts ?? {};
}

/** Every `--root <ws> ... test/x.test.ts` pair in a command string. */
function suitesNamedBy(command: string): string[] {
  const suites: string[] = [];
  for (const segment of command.split('&&')) {
    const tokens = segment.trim().split(/\s+/);
    const root = tokens[tokens.indexOf('--root') + 1];
    if (!tokens.includes('--root') || !root) continue;
    for (const token of tokens) if (/^test\/.+\.test\.tsx?$/.test(token)) suites.push(`${root}/${token}`);
  }
  return suites;
}

/** A Make target's recipe: the indented lines under `name:`. */
function makeRecipe(target: string): string {
  const lines = makefile.split('\n');
  const start = lines.findIndex((line) => line.startsWith(`${target}:`));
  if (start < 0) return '';
  const recipe: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('\t')) break;
    recipe.push(line);
  }
  return recipe.join('\n');
}

/**
 * Everything the workflow runs, with the Make targets and npm scripts it calls
 * expanded (recursively), and the terminal test image's default command for
 * the targets that run that image without naming a suite.
 */
function expandedWorkflow(source = workflow, { imageCommands = true } = {}): string {
  const seen = new Set<string>();
  let text = source;
  for (let pass = 0; pass < 5; pass += 1) {
    let added = '';
    for (const [, target] of text.matchAll(/\bmake ([a-z][a-z0-9-]*)/g)) {
      if (seen.has(`make:${target}`)) continue;
      seen.add(`make:${target}`);
      added += `\n${makeRecipe(target!)}`;
    }
    for (const [, script] of text.matchAll(/\bnpm run (?:--silent )?([a-z][a-z0-9:-]*)/g)) {
      if (seen.has(`npm:${script}`) || !rootScripts[script!]) continue;
      seen.add(`npm:${script}`);
      added += `\n${rootScripts[script!]}`;
    }
    if (imageCommands && text.includes('terminal-test.Dockerfile') && !seen.has('image:terminal-test')) {
      seen.add('image:terminal-test');
      const cmd = /^CMD \[(.+)\]$/m.exec(read('infrastructure/docker/terminal-test.Dockerfile'));
      added += `\n${(cmd?.[1] ?? '').replace(/[",]/g, ' ')}`;
    }
    if (!added) break;
    text += added;
  }
  return text;
}

function integrationSuites(): string[] {
  const suites: string[] = [];
  for (const workspace of workspaces()) {
    const dir = path.join(REPO_ROOT, workspace, 'test');
    if (!existsSync(dir) || !statSync(dir).isDirectory()) continue;
    for (const file of readdirSync(dir)) {
      if (/-integration\.test\.tsx?$/.test(file)) suites.push(`${workspace}/test/${file}`);
    }
  }
  return suites.sort();
}

describe('typecheck', () => {
  it('reaches every workspace', () => {
    const missing = workspaces().filter((workspace) => !workspaceScripts(workspace).typecheck);
    expect(missing, 'workspaces with no `typecheck` script are skipped by --if-present').toEqual([]);
  });

  it('reaches the TypeScript under scripts/, which is not a workspace', () => {
    expect(rootScripts.typecheck).toMatch(/npm run typecheck:scripts\b/);
    expect(rootScripts['typecheck:scripts']).toBe('tsc -p scripts');
    const tsconfig = read('scripts/tsconfig.json');
    expect(tsconfig).toMatch(/"include":\s*\[\s*"\*\*\/\*\.ts"\s*\]/);
    expect(tsconfig).toMatch(/"noEmit":\s*true/);
  });

  it('is what CI runs', () => {
    expect(workflow).toMatch(/run: npm run typecheck\n/);
  });
});

describe('test', () => {
  it('reaches every workspace that has tests', () => {
    const missing = workspaces().filter((workspace) => {
      const dir = path.join(REPO_ROOT, workspace, 'test');
      return existsSync(dir) && !workspaceScripts(workspace).test;
    });
    expect(missing).toEqual([]);
  });
});

describe('test:security', () => {
  const suites = suitesNamedBy(rootScripts['test:security'] ?? '');

  it('names suites, and every one of them exists', () => {
    expect(suites.length).toBeGreaterThan(40);
    const missing = suites.filter((suite) => !existsSync(path.join(REPO_ROOT, suite)));
    expect(missing, 'vitest would drop these filters without failing').toEqual([]);
  });

  it('chains every workspace run with &&, so one failure fails the gate', () => {
    const script = rootScripts['test:security'] ?? '';
    expect(script).not.toMatch(/;|\|\||(?<!&)&(?!&)/);
    expect(script.split('&&').every((part) => /^\s*vitest run /.test(part))).toBe(true);
  });

  it('names only unit suites, which `npm test` in the gates job also runs', () => {
    // CI has no separate `test:security` step: the gates job's `npm test` runs
    // every one of these. An integration suite listed here would skip itself
    // there (no RUN_*_TESTS) and only ever run on a laptop.
    expect(suites.filter((suite) => /-integration\.test\.tsx?$/.test(suite))).toEqual([]);
    expect(workflow).toMatch(/run: npm test\n/);
  });
});

describe('suites named by CI, Make and npm scripts', () => {
  it('all exist', () => {
    const named = [
      ...Object.values(rootScripts).flatMap(suitesNamedBy),
      ...[...workflow.matchAll(/\btest\/[A-Za-z0-9_.-]+\.test\.tsx?/g)].map(([match]) => match),
    ];
    const missing: string[] = [];
    for (const suite of named) {
      if (suite.startsWith('test/')) {
        // A workflow reference; its --root is on the same or the next line, so
        // check the file exists in some workspace.
        if (!workspaces().some((ws) => existsSync(path.join(REPO_ROOT, ws, suite)))) missing.push(suite);
      } else if (!existsSync(path.join(REPO_ROOT, suite))) {
        missing.push(suite);
      }
    }
    expect(missing).toEqual([]);
  });
});

describe('every integration suite', () => {
  it('is run by some CI job', () => {
    const text = expandedWorkflow();
    // `vitest run --root <ws>` with no file filter runs the whole workspace.
    const wholeWorkspaces = [
      ...text.matchAll(/(?:vitest run|strict-vitest\.ts) --root (\S+?)(?=\s*(?:&&|$|\n))/gm),
    ].map(([, ws]) => ws);
    const unwired = integrationSuites().filter((suite) => {
      const file = path.basename(suite);
      const stem = file.replace(/-integration\.test\.tsx?$/, '');
      const workspace = suite.slice(0, suite.indexOf('/test/'));
      return !(
        text.includes(file) ||
        // `for suite in docker009 docker010 …; do … "test/${suite}-integration.test.ts"`
        new RegExp(`for suite in [^\\n;]*\\b${stem}\\b`).test(text) ||
        wholeWorkspaces.includes(workspace)
      );
    });
    expect(unwired, 'suites no CI job runs — add them to .github/workflows/quality-gates.yml').toEqual([]);
  });

  it('runs strictly in CI, where a skip means the job did not do its one job', () => {
    expect(workflow).not.toMatch(/\bnpx vitest\b/);
    expect(workflow).toContain('npx tsx test-support/strict-vitest.ts');
    for (const target of ['test-terminal-container', 'test-sandboxd-container']) {
      expect(makeRecipe(target), target).toContain('npx tsx test-support/strict-vitest.ts');
    }
  });

  it('runs strictly behind every Make target and npm script a runtime job calls, too', () => {
    // The check above reads the workflow's own lines. `postgres-integration`
    // runs `make test-db` → `npm run test:db`, which was bare `vitest run`: all
    // four persistence suites `describe.skip` themselves without RUN_DB_TESTS
    // and TEST_DATABASE_URL, and vitest exits 0 on an all-skipped run, so a
    // drifted variable name would have left that job green having tested
    // nothing. Every job but the hermetic `gates` one exists to provide the
    // infrastructure its suites would otherwise skip without.
    //
    // The terminal test image's own CMD is left out: both Make targets that run
    // the image replace it with a strict command (asserted above).
    const jobs = workflow.slice(workflow.indexOf('\njobs:\n')).split(/\n(?=  [a-z][a-z0-9-]*:\n)/).slice(1);
    const runtimeJobs = jobs.filter((job) => !job.startsWith('  gates:'));
    expect(runtimeJobs.length).toBeGreaterThanOrEqual(9);
    const bare = runtimeJobs.flatMap((job) => {
      const name = job.slice(2, job.indexOf(':'));
      return expandedWorkflow(job, { imageCommands: false })
        .split('\n')
        .filter((line) => /\bvitest run\b/.test(line) && !/^\s*#/.test(line))
        .map((line) => `${name}: ${line.trim()}`);
    });
    expect(bare, 'a runtime job reaches a bare `vitest run`; use npx tsx test-support/strict-vitest.ts').toEqual([]);
  });

  it('includes the sandbox-image binaries suite, in the job that builds those images', () => {
    const job = workflow.slice(workflow.indexOf('\n  sandbox-integration:'), workflow.indexOf('\n  networking-integration:'));
    expect(job).toContain('npm run sandbox:build');
    expect(job).toContain('test/sandbox-image-binaries-integration.test.ts');
  });

  it('runs the catalog sweep with the verified standard and TF-014 OpenTofu images', () => {
    const job = workflow.slice(workflow.indexOf('\n  catalog-runtime:'), workflow.indexOf('\n  networking-integration:'));
    expect(job).toContain('runs-on: ubuntu-24.04');
    expect(job).toContain('TERRAFORM_SANDBOX_IMAGE: jumptotech/lab-opentofu:catalog-standard');
    expect(job).toContain('TERRAFORM_TF014_SANDBOX_IMAGE: jumptotech/lab-opentofu:catalog-tf014');
    expect(job).toContain("SANDBOX_PREBUILT_OPENTOFU: '1'");
    const build = job.indexOf('release-opentofu/native/github-worker.sh catalog');
    const sweep = job.indexOf('test/catalog-runtime-integration.test.ts');
    expect(build).toBeGreaterThanOrEqual(0);
    expect(sweep).toBeGreaterThan(build);
  });
});

describe('the workflows', () => {
  const files = readdirSync(path.join(REPO_ROOT, '.github/workflows'))
    .filter((file) => /\.ya?ml$/.test(file))
    .map((file) => [file, read(`.github/workflows/${file}`)] as const);

  it('use only GitHub-maintained actions', () => {
    // The release workflow pins the reviewed checkout commit. Other workflows
    // permit only major tags of GitHub-maintained actions.
    const nativeCheckout = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1';
    const foreign = files.flatMap(([file, text]) =>
      [...text.matchAll(/uses:\s*([^\s#]+)/g)]
        .map(([, action]) => action!)
        .filter((action) => {
          if (file === 'opentofu-native.yml' && action.startsWith('actions/checkout@')) {
            return action !== nativeCheckout;
          }
          return !/^(actions|github)\/[A-Za-z0-9_.\/-]+@v\d+$/.test(action);
        })
        .map((action) => `${file}: ${action}`),
    );
    expect(foreign).toEqual([]);
  });

  it('never leave the checkout token in .git/config', () => {
    for (const [file, text] of files) {
      const checkouts = text.split(/uses:\s*actions\/checkout@/).slice(1);
      expect(checkouts.length, file).toBeGreaterThan(0);
      for (const rest of checkouts) {
        expect(rest.split(/\n\s*- /)[0], `${file}: a checkout without persist-credentials: false`).toMatch(
          /persist-credentials:\s*false/,
        );
      }
    }
  });

  it('grant nothing beyond read at workflow level', () => {
    for (const [file, text] of files) {
      const top = /^permissions:[ \t]*(\{\}|\n(?:[ \t]+\S.*\n)+)/m.exec(text);
      expect(top, `${file} has no top-level permissions block`).not.toBeNull();
      expect(top![1]).not.toMatch(/write/);
    }
  });

  it('never cancel a run for a commit pushed to main', () => {
    for (const [file, text] of files) {
      if (!/\n\s+push:/.test(text)) continue;
      expect(text, file).toMatch(/group: [^\n]*github\.event_name == 'pull_request' && github\.ref \|\| github\.sha/);
      expect(text, file).toMatch(/cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/);
    }
  });

  it('run every quality-gate step with pipefail', () => {
    // GitHub's default `run:` shell is `bash -e {0}`: `a | b` succeeds when
    // `a` fails. `shell: bash` is `bash --noprofile --norc -eo pipefail {0}`.
    expect(workflow).toMatch(/^defaults:\n {2}run:\n {4}shell: bash\n/m);
    // A step may not opt back out to a pipefail-less shell.
    expect(workflow).not.toMatch(/^\s+shell: (sh|bash -e \{0\})\s*$/m);
  });

  it('verify every binary they download before installing it', () => {
    for (const [file, text] of files) {
      for (const [, target] of text.matchAll(/curl -fsSLo (\S+)/g)) {
        expect(text, `${file}: ${target} is installed unverified`).toContain(`${target}" | sha256sum -c -`);
      }
    }
  });
});

describe('one Node version', () => {
  // .nvmrc is the single source: CI reads it (setup-node node-version-file),
  // `nvm use` reads it, and the images and engines must agree with it.
  const major = read('.nvmrc').trim().replace(/^v/, '').split('.')[0]!;

  it('is what every Node image is built FROM', () => {
    const dockerDir = path.join(REPO_ROOT, 'infrastructure/docker');
    const froms = readdirSync(dockerDir)
      .filter((file) => file.endsWith('.Dockerfile'))
      .flatMap((file) => [...readFileSync(path.join(dockerDir, file), 'utf8').matchAll(/^FROM (node:\S+)/gm)].map(([, image]) => `${file}: ${image}`));
    expect(froms.length).toBeGreaterThan(0);
    for (const from of froms) expect(from).toMatch(new RegExp(`node:${major}-`));
    expect(read('e2e/docker-compose.e2e.yml')).toMatch(new RegExp(`image: node:${major}-`));
  });

  it('is the lowest major package.json admits, so no untested older Node is claimed', () => {
    const engines = (JSON.parse(read('package.json')) as { engines?: { node?: string } }).engines?.node ?? '';
    expect(engines).toMatch(new RegExp(`^>=${major}(\\.\\d+)* <\\d+$`));
  });

  it('is what CI installs', () => {
    for (const file of ['quality-gates.yml']) {
      const text = read(`.github/workflows/${file}`);
      const setups = text.split('actions/setup-node@').slice(1);
      expect(setups.length).toBeGreaterThan(0);
      for (const setup of setups) expect(setup.split(/\n\s*- /)[0]).toMatch(/node-version-file: \.nvmrc/);
    }
  });
});

describe('values the workflow repeats from elsewhere', () => {
  // Each of these is written twice. Nothing broke when one copy moved and the
  // other did not until a runner failed for a reason no diff showed.
  const envValues = (name: string): string[] =>
    [...workflow.matchAll(new RegExp(`^ {6}${name}: (\\S+)$`, 'gm'))].map(([, value]) => value!);

  it('install one kind and one kubectl, the same in every job that installs them', () => {
    for (const name of ['KIND_VERSION', 'KIND_SHA256', 'KUBECTL_VERSION', 'KUBECTL_SHA256']) {
      const values = envValues(name);
      expect(values.length, name).toBeGreaterThanOrEqual(2);
      expect(new Set(values).size, `${name} differs between jobs: ${values.join(', ')}`).toBe(1);
    }
  });

  it('install the kubectl the images carry, checked against the same amd64 checksum', () => {
    const dockerDir = path.join(REPO_ROOT, 'infrastructure/docker');
    const images = readdirSync(dockerDir)
      .filter((file) => file.endsWith('.Dockerfile'))
      .map((file) => readFileSync(path.join(dockerDir, file), 'utf8'))
      .filter((text) => /^ARG KUBECTL_VERSION=/m.test(text));
    expect(images.length).toBeGreaterThan(0);
    for (const text of images) {
      expect(/^ARG KUBECTL_VERSION=(\S+)$/m.exec(text)![1]).toBe(envValues('KUBECTL_VERSION')[0]);
      expect(/^ARG KUBECTL_SHA256_AMD64=(\S+)$/m.exec(text)![1]).toBe(envValues('KUBECTL_SHA256')[0]);
    }
  });

  it('point the browser suite at the ports e2e/stack.sh starts the stack on', () => {
    // The job runs `stack.sh up` with no port overrides, then hands Playwright
    // literal URLs: they must be stack.sh's defaults.
    const stack = read('e2e/stack.sh');
    const job = workflow.slice(workflow.indexOf('\n  browser-e2e:'));
    expect(job).not.toMatch(/E2E_(WEB|API)_PORT/);
    for (const [variable, port] of [
      ['E2E_BASE_URL', /^WEB_PORT="\$\{E2E_WEB_PORT:-(\d+)\}"$/m.exec(stack)?.[1]],
      ['E2E_API_URL', /^API_PORT="\$\{E2E_API_PORT:-(\d+)\}"$/m.exec(stack)?.[1]],
    ] as const) {
      expect(port, `stack.sh default behind ${variable}`).toBeDefined();
      expect(job).toContain(`${variable}=http://127.0.0.1:${port} `);
    }
  });
});

describe('the lockfile', () => {
  // `npm ci` installs exactly what this file names, so it is the supply chain.
  // Every package comes from the public registry with an integrity hash: a git
  // URL, a tarball URL or a second registry would install code npm cannot
  // verify against the hash it recorded, and would arrive in a lockfile diff
  // few reviewers read line by line.
  const lock = JSON.parse(read('package-lock.json')) as {
    lockfileVersion: number;
    packages: Record<string, { resolved?: string; integrity?: string; link?: boolean }>;
  };
  const installed = Object.entries(lock.packages).filter(([key]) => key.includes('node_modules/'));

  it('installs every package from the npm registry, pinned by integrity', () => {
    expect(lock.lockfileVersion).toBe(3);
    expect(installed.length).toBeGreaterThan(100);
    const unverified = installed
      .filter(([, entry]) => !entry.link)
      .filter(([, entry]) => !entry.resolved?.startsWith('https://registry.npmjs.org/') || !/^sha512-/.test(entry.integrity ?? ''))
      .map(([key, entry]) => `${key}: ${entry.resolved ?? 'no resolved URL'}`);
    expect(unverified).toEqual([]);
  });

  it('links only to the repository\'s own workspaces', () => {
    const links = installed.filter(([, entry]) => entry.link);
    expect(links.length).toBe(workspaces().length);
    expect(links.filter(([, entry]) => !workspaces().includes(entry.resolved ?? '')).map(([key]) => key)).toEqual([]);
  });
});

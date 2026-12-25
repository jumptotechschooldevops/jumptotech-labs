/**
 * The rollback boundary a migration draws (disaster-recovery audit).
 *
 * Migrations are forward-only. Once release B has applied a migration release A
 * does not ship, A's code is running against a schema it was never written
 * for. Before this, the runner refused a *modified* migration but skipped a
 * version it did not know, so rolling the code back after a migration started
 * without a word — the one step of a rollback that most needs a decision.
 *
 * Proven against a scripted SQL session, not a server: what matters is which
 * statements run, and in what order, before the runner refuses.
 */
import { readFileSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, MigrationError, loadMigrations, migrate, verifySchema } from '../src/postgres/migrator.js';
import type { QueryResult, SqlExecutor } from '../src/postgres/database.js';

async function migrationsDir(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'jtt-migrations-'));
  for (const [name, sql] of Object.entries(files)) await writeFile(path.join(dir, name), sql);
  return dir;
}

/** A database whose ledger already holds `recorded`; logs every statement. */
function scriptedDatabase(recorded: Array<{ version: string; checksum: string }>) {
  const statements: string[] = [];
  const client: SqlExecutor = {
    async query<R>(text: string): Promise<QueryResult<R>> {
      statements.push(text.trim().replace(/\s+/g, ' '));
      if (/^SELECT version, checksum FROM schema_migrations/.test(text.trim())) {
        return { rows: recorded as R[], rowCount: recorded.length } as QueryResult<R>;
      }
      return { rows: [] as R[], rowCount: 0 } as QueryResult<R>;
    },
  };
  return {
    statements,
    database: { session: <T>(work: (c: SqlExecutor) => Promise<T>) => work(client) },
  };
}

const FILES = {
  '001_one.sql': 'CREATE TABLE one (id int);',
  '002_two.sql': 'CREATE TABLE two (id int);',
};

describe('a database migrated by a newer release', () => {
  it('is refused before anything is applied, naming the versions this release does not ship', async () => {
    const dir = await migrationsDir(FILES);
    const shipped = await loadMigrations(dir);
    const { database, statements } = scriptedDatabase([
      { version: '001_one', checksum: shipped[0]!.checksum },
      { version: '003_three', checksum: 'f'.repeat(64) },
    ]);

    const run = migrate(database, { dir });
    await expect(run).rejects.toBeInstanceOf(MigrationError);
    await expect(run).rejects.toThrow(/003_three/);
    // 002 is pending, and was not applied: the refusal comes first.
    expect(statements.some((s) => s.startsWith('CREATE TABLE two'))).toBe(false);
    expect(statements).not.toContain('BEGIN');
    // The lock is released on the way out.
    expect(statements.at(-1)).toMatch(/pg_advisory_unlock/);
  });

  it('names the explicit override and the restore in its remediation', async () => {
    const dir = await migrationsDir(FILES);
    const { database } = scriptedDatabase([{ version: '009_future', checksum: 'a'.repeat(64) }]);
    const error = await migrate(database, { dir }).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(MigrationError);
    if (!(error instanceof MigrationError)) return;
    expect(error.remediation).toMatch(/DATABASE_ALLOW_NEWER_SCHEMA=true/);
    expect(error.remediation).toMatch(/pre-upgrade/);
  });

  it('runs only when the newer schema is explicitly allowed, and reports what it does not know', async () => {
    const dir = await migrationsDir(FILES);
    const shipped = await loadMigrations(dir);
    const logged: string[] = [];
    const { database, statements } = scriptedDatabase([
      { version: '001_one', checksum: shipped[0]!.checksum },
      { version: '003_three', checksum: 'f'.repeat(64) },
    ]);

    const report = await migrate(database, {
      dir,
      allowNewerSchema: true,
      logger: (m) => logged.push(m),
    });
    expect(report.unknown).toEqual(['003_three']);
    expect(report.applied).toEqual(['002_two']);
    expect(statements.some((s) => s.startsWith('CREATE TABLE two'))).toBe(true);
    expect(logged.join('\n')).toMatch(/003_three/);
  });

  it('a database this release fully knows reports nothing unknown', async () => {
    const dir = await migrationsDir(FILES);
    const shipped = await loadMigrations(dir);
    const { database } = scriptedDatabase(shipped.map((m) => ({ version: m.version, checksum: m.checksum })));
    const report = await migrate(database, { dir });
    expect(report).toMatchObject({ applied: [], skipped: ['001_one', '002_two'], unknown: [] });
  });
});

/**
 * Recovered or re-created? (disaster-recovery audit)
 *
 * A database that comes back on an empty volume is healthy by every measure
 * the api exported: it accepts connections, and once auto-migrate has run it
 * reports the newest migration version — exactly what a restored database
 * reports. The runner now says when it built the schema from nothing, and when
 * the ledger was started: a restore keeps the original applied_at, a
 * re-creation stamps a new one.
 */
describe('a database initialised from nothing', () => {
  function ledgerDatabase(
    recorded: Array<{ version: string; checksum: string }>,
    startedAt: string | null,
  ) {
    const statements: string[] = [];
    const client: SqlExecutor = {
      async query<R>(text: string): Promise<QueryResult<R>> {
        const sql = text.trim().replace(/\s+/g, ' ');
        statements.push(sql);
        if (sql.startsWith('SELECT version, checksum FROM schema_migrations')) {
          return { rows: recorded as R[], rowCount: recorded.length } as QueryResult<R>;
        }
        if (sql.includes('min(applied_at)')) {
          return { rows: [{ started_at: startedAt }] as R[], rowCount: 1 } as QueryResult<R>;
        }
        return { rows: [] as R[], rowCount: 0 } as QueryResult<R>;
      },
    };
    return { statements, database: { session: <T>(work: (c: SqlExecutor) => Promise<T>) => work(client) } };
  }

  it('reports initialised when the ledger was empty, with the time the ledger started', async () => {
    const dir = await migrationsDir(FILES);
    const { database } = ledgerDatabase([], '2026-09-21T04:00:00.000Z');
    const report = await migrate(database, { dir });
    expect(report.initialized).toBe(true);
    expect(report.applied).toEqual(['001_one', '002_two']);
    expect(report.ledgerStartedAt?.toISOString()).toBe('2026-09-21T04:00:00.000Z');
  });

  it('a populated database is not initialised, and keeps its original ledger start', async () => {
    const dir = await migrationsDir(FILES);
    const shipped = await loadMigrations(dir);
    const { database } = ledgerDatabase(
      [{ version: '001_one', checksum: shipped[0]!.checksum }],
      '2026-01-02T03:04:05.000Z',
    );
    const report = await migrate(database, { dir });
    expect(report.initialized).toBe(false);
    expect(report.applied).toEqual(['002_two']);
    expect(report.ledgerStartedAt?.toISOString()).toBe('2026-01-02T03:04:05.000Z');
  });
});

/**
 * The same boundary with DATABASE_AUTO_MIGRATE=false (production-deployment
 * audit). The api used to only ping the database on that path, so an older
 * release started on a newer schema without a word, and a newer release started
 * on a schema missing its migrations and failed on its first query instead.
 */
describe('verifying the schema without migrating', () => {
  /** `recorded` null: the ledger table does not exist. */
  function readOnlyDatabase(recorded: Array<{ version: string; checksum: string }> | null) {
    const statements: string[] = [];
    const client: SqlExecutor = {
      async query<R>(text: string): Promise<QueryResult<R>> {
        const sql = text.trim().replace(/\s+/g, ' ');
        statements.push(sql);
        if (sql.includes('to_regclass')) {
          return { rows: [{ ledger: recorded === null ? null : 'schema_migrations' }] as R[], rowCount: 1 } as QueryResult<R>;
        }
        if (sql.startsWith('SELECT version, checksum FROM schema_migrations')) {
          return { rows: (recorded ?? []) as R[], rowCount: recorded?.length ?? 0 } as QueryResult<R>;
        }
        // A ledger from before `older_code_runs` (migration-rollback-class.test.ts has the rest).
        if (sql.includes('information_schema.columns')) {
          return { rows: [{ present: false }] as R[], rowCount: 1 } as QueryResult<R>;
        }
        throw new Error(`unexpected statement: ${sql}`);
      },
    };
    return { statements, database: { session: <T>(work: (c: SqlExecutor) => Promise<T>) => work(client) } };
  }

  it('accepts a database that holds exactly what this release ships, and changes nothing', async () => {
    const dir = await migrationsDir(FILES);
    const shipped = await loadMigrations(dir);
    const { database, statements } = readOnlyDatabase(shipped.map((m) => ({ version: m.version, checksum: m.checksum })));
    const report = await verifySchema(database, { dir });
    expect(report).toMatchObject({ applied: [], skipped: ['001_one', '002_two'], unknown: [] });
    // Only reads: no lock, no ledger creation, no DDL.
    expect(statements.every((s) => s.startsWith('SELECT'))).toBe(true);
    expect(statements.join('\n')).not.toMatch(/advisory|CREATE|BEGIN/);
  });

  it('refuses a database a newer release migrated, unless the rollback is explicit', async () => {
    const dir = await migrationsDir(FILES);
    const shipped = await loadMigrations(dir);
    const recorded = [
      ...shipped.map((m) => ({ version: m.version, checksum: m.checksum })),
      { version: '003_three', checksum: 'f'.repeat(64) },
    ];
    await expect(verifySchema(readOnlyDatabase(recorded).database, { dir })).rejects.toThrow(/003_three/);
    const report = await verifySchema(readOnlyDatabase(recorded).database, { dir, allowNewerSchema: true });
    expect(report.unknown).toEqual(['003_three']);
  });

  it('refuses a database missing a migration this release needs, naming it and db:migrate', async () => {
    const dir = await migrationsDir(FILES);
    const shipped = await loadMigrations(dir);
    const { database } = readOnlyDatabase([{ version: '001_one', checksum: shipped[0]!.checksum }]);
    const error = await verifySchema(database, { dir, allowNewerSchema: true }).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(MigrationError);
    if (!(error instanceof MigrationError)) return;
    expect(error.message).toMatch(/002_two/);
    expect(error.remediation).toMatch(/db:migrate/);
  });

  it('refuses an empty database with no ledger rather than creating one', async () => {
    const dir = await migrationsDir(FILES);
    const { database, statements } = readOnlyDatabase(null);
    await expect(verifySchema(database, { dir })).rejects.toThrow(/001_one, 002_two/);
    expect(statements).toHaveLength(1);
  });

  it('refuses a migration edited after it was applied', async () => {
    const dir = await migrationsDir(FILES);
    const shipped = await loadMigrations(dir);
    const { database } = readOnlyDatabase([
      { version: '001_one', checksum: '0'.repeat(64) },
      { version: '002_two', checksum: shipped[1]!.checksum },
    ]);
    await expect(verifySchema(database, { dir })).rejects.toThrow(/001_one\.sql was modified/);
  });
});

/**
 * The runbooks tell an operator when the previous release may run on a newer
 * schema with DATABASE_ALLOW_NEWER_SCHEMA=true. That guidance went stale once:
 * it still said "every migration to date, 001–007, is additive" after 010
 * re-keyed access_entitlements, on which every pre-010 access change fails.
 * Each shipped migration must be classified here, and the runbooks must say
 * the same, so a new migration cannot land without someone deciding it.
 */
describe('the rollback guidance in the runbooks', () => {
  // Older code runs on these (DATABASE_ALLOW_NEWER_SCHEMA=true is a choice)...
  const ADDITIVE_THROUGH = '009';
  // ...and not on these: rolling back across one means restoring the pre-migration archive.
  const ADDITIVE_AFTER_BILLING = ['011', '012', '013', '014'];
  const OLDER_CODE_CANNOT_RUN = ['010'];

  const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const read = (file: string) => readFileSync(path.join(REPO_ROOT, file), 'utf8').replace(/\s+/g, ' ');

  it('classifies every migration this release ships', async () => {
    const versions = (await loadMigrations(MIGRATIONS_DIR)).map((m) => m.version.slice(0, 3));
    const unclassified = versions.filter((v) => v > ADDITIVE_THROUGH && !ADDITIVE_AFTER_BILLING.includes(v) && !OLDER_CODE_CANNOT_RUN.includes(v));
    expect(
      unclassified,
      'decide whether the previous release can run on each new migration, then update this list and ' +
        'docs/runbooks/disaster-recovery.md §4.2, docs/runbooks/private-beta-deployment.md §7.3 and ' +
        'docs/development/production-host-readiness.md §21.2',
    ).toEqual([]);
  });

  it.each([
    'docs/runbooks/disaster-recovery.md',
    'docs/runbooks/private-beta-deployment.md',
    'docs/development/production-host-readiness.md',
  ])('%s states the same classification', (file) => {
    const text = read(file);
    expect(text).toContain(`001–${ADDITIVE_THROUGH}`);
    for (const version of ADDITIVE_AFTER_BILLING) expect(text).toContain(version + ' is additive');
    for (const version of OLDER_CODE_CANNOT_RUN) {
      expect(text).toMatch(new RegExp(`\\b${version}\\b[^.]*(not safe for older code|older code cannot run on)|[Nn]ot across ${version}\\b`));
    }
    expect(text).not.toMatch(/001–00[0-8]\b/);
  });
});

/**
 * The PostgreSQL connection pool, and the only place `pg` is imported.
 *
 * Everything above this file talks to `SqlExecutor`, which has exactly one
 * method: `query(text, params)`. There is no string-building helper, no
 * `where()` builder, and no way to pass an interpolated statement — the
 * parameter array is the only channel for a value, so a repository method
 * cannot accidentally concatenate one in.
 */
import pg from 'pg';
import { defaultQueryTimeoutMs, describeDatabase, type DatabaseConfig } from './config.js';
import { assertNoConnectionStringTls, databaseTlsOptions } from './tls.js';

/**
 * Postgres returns `bigint` as a string to avoid silent precision loss, which
 * is right for ids but wrong for the counters this schema uses — `COUNT(*)`
 * comes back as `"3"`. Only `int8` (OID 20) is affected; `integer` columns are
 * already numbers. The rows here are small enough that this is always safe.
 */
pg.types.setTypeParser(20, (value: string) => Number.parseInt(value, 10));

export interface QueryResult<R> {
  rows: R[];
  rowCount: number;
}

/** A thing that can run a parameterised statement: the pool, or one client. */
export interface SqlExecutor {
  query<R>(text: string, params?: readonly unknown[]): Promise<QueryResult<R>>;
}

export class PostgresDatabase implements SqlExecutor {
  readonly #pool: pg.Pool;
  readonly #description: string;
  #onPoolError: (message: string) => void = () => undefined;

  constructor(pool: pg.Pool, description: string) {
    this.#pool = pool;
    this.#description = description;
    // An idle client erroring (server restart, network blip) must not take the
    // process down; the pool discards it and the next query gets a fresh one.
    // pg-pool removes its idle error listener while a client is checked out.
    // A server restart can reject the query AND emit a separate socket error.
    // Keep one listener for the client's lifetime, including late errors during
    // rollback. The driver marks failed sockets unusable and discards them on
    // release. Never replay a transaction whose commit outcome is unknown.
    const reported = new WeakSet<Error>();
    const report = (error: Error) => {
      if (reported.has(error)) return;
      reported.add(error);
      this.#onPoolError(error.message);
    };
    this.#pool.on('error', report);
    this.#pool.on('connect', client => {
      client.on('error', report);
    });
  }

  /**
   * Where a pool error goes — PLATFORM-003.
   *
   * A setter rather than a constructor argument because the database is built
   * inside `buildProgressRuntime`, before the composition root has finished
   * assembling. Until it is set the handler is a no-op, which is the same
   * behaviour as before with one fewer unstructured line on stdout.
   */
  onPoolError(handler: (message: string) => void): void {
    this.#onPoolError = handler;
  }

  /**
   * Connection pool counters, for `jtt_db_pool_connections`.
   *
   * `waiting` is the one worth alerting on: above zero while the database is
   * still answering means the application is starved of connections rather than
   * the database being dead — a different incident with a different fix, and
   * one that otherwise presents identically as "everything is slow".
   */
  poolStats(): { total: number; idle: number; waiting: number } {
    return {
      total: this.#pool.totalCount,
      idle: this.#pool.idleCount,
      waiting: this.#pool.waitingCount,
    };
  }

  static fromConfig(config: DatabaseConfig): PostgresDatabase {
    // BETA-P0-012. A hand-built config gets the same refusal the loader applies:
    // `pg` merges URL TLS parameters over `ssl`, so one could undo it.
    if (config.url) assertNoConnectionStringTls(config.url);
    const pool = new pg.Pool({
      ...(config.url ? { connectionString: config.url } : {}),
      ...(config.host ? { host: config.host } : {}),
      ...(config.port ? { port: config.port } : {}),
      ...(config.database ? { database: config.database } : {}),
      ...(config.user ? { user: config.user } : {}),
      ...(config.password ? { password: config.password } : {}),
      // Always explicit: verified TLS or none. Leaving it undefined would let
      // `pg` read PGSSLMODE, whose `no-verify` turns verification off.
      ssl: databaseTlsOptions(config),
      max: config.maxConnections,
      connectionTimeoutMillis: config.connectionTimeoutMs,
      idleTimeoutMillis: config.idleTimeoutMs,
      statement_timeout: config.statementTimeoutMs,
      // The server cannot enforce its timeout from the far side of a dead
      // socket. This bound, and keepalive for idle connections, are what free
      // a pool slot when the database goes silent instead of refusing.
      query_timeout: config.queryTimeoutMs ?? defaultQueryTimeoutMs(config.statementTimeoutMs),
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      application_name: config.applicationName,
    });
    return new PostgresDatabase(pool, describeDatabase(config));
  }

  /** Host/port/database, never a credential. Safe to log. */
  get description(): string {
    return this.#description;
  }

  async query<R>(text: string, params: readonly unknown[] = []): Promise<QueryResult<R>> {
    return run<R>(this.#pool, text, params);
  }

  /**
   * Run a unit of work in one transaction.
   *
   * Used wherever two writes have to agree — recording a pass touches
   * `lab_attempts` and `lab_progress`, and a crash between them would leave a
   * student's dashboard disagreeing with their own attempt history.
   */
  async transaction<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    const client = await this.#pool.connect();
    // Set when the connection can no longer be trusted: a ROLLBACK that fails
    // means the reply to an earlier statement never came (a client-side query
    // timeout) or the socket is gone. Released normally, that connection would
    // be handed, still wedged, to the next caller; released with an error, the
    // pool destroys it.
    let broken: Error | undefined;
    try {
      await client.query('BEGIN');
      const result = await work(executorFor(client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch((rollbackError: unknown) => {
        broken = rollbackError instanceof Error ? rollbackError : new Error(String(rollbackError));
      });
      throw error;
    } finally {
      client.release(broken);
    }
  }

  /**
   * Hold one connection for the duration of `work`.
   *
   * Session-scoped state — advisory locks especially — must be taken and
   * released on the *same* connection, which a pool cannot promise across two
   * separate queries. The migration runner is the only caller.
   */
  async session<T>(work: (client: SqlExecutor) => Promise<T>): Promise<T> {
    const client = await this.#pool.connect();
    let failed: Error | undefined;
    try {
      return await work(executorFor(client));
    } catch (error) {
      // Session state (an advisory lock) or a timed-out statement may still be
      // on this connection; destroy it rather than hand it to another caller.
      failed = error instanceof Error ? error : new Error(String(error));
      throw error;
    } finally {
      client.release(failed);
    }
  }

  async ping(): Promise<void> {
    await this.query('SELECT 1');
  }

  async close(): Promise<void> {
    await this.#pool.end();
  }
}

/**
 * Run a statement, using the simple query protocol when there are no
 * parameters.
 *
 * `pg` switches to the extended (prepared) protocol as soon as a values array
 * is present — even an empty one — and that protocol permits exactly one
 * statement per message. The migration files are multi-statement by nature, so
 * a parameterless call has to stay on the simple protocol. Values still travel
 * as parameters and are never interpolated into the text.
 */
async function run<R>(
  executor: pg.Pool | pg.PoolClient,
  text: string,
  params: readonly unknown[],
): Promise<QueryResult<R>> {
  const result = await (params.length > 0
    ? executor.query(text, params as unknown[])
    : executor.query(text));

  /*
   * A simple query carrying several statements comes back as an array of
   * results, one per statement — which is exactly what a migration file
   * produces. The last one is the meaningful result for our callers (nothing
   * here asks a multi-statement query for rows), and flattening it here keeps
   * every call site working with one shape.
   */
  const last = Array.isArray(result) ? result[result.length - 1] : result;
  const rows = (last?.rows ?? []) as R[];
  return { rows, rowCount: last?.rowCount ?? rows.length };
}

function executorFor(client: pg.PoolClient): SqlExecutor {
  return {
    query: <R>(text: string, params: readonly unknown[] = []) => run<R>(client, text, params),
  };
}

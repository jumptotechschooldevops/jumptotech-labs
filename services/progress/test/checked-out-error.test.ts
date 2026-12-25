import { EventEmitter } from 'node:events';
import type pg from 'pg';
import { expect, it, vi } from 'vitest';
import { PostgresDatabase } from '../src/postgres/database.js';

it('reports socket errors while checked out and discards a client whose rollback failed', async () => {
  const client = Object.assign(new EventEmitter(), {
    query: vi.fn(async (sql: string) => {
      if (sql === 'ROLLBACK') throw new Error('socket closed');
    }),
    release: vi.fn(),
  });
  const pool = Object.assign(new EventEmitter(), { connect: async () => client });
  const db = new PostgresDatabase(pool as unknown as pg.Pool, 'fixture');
  const log = vi.fn();
  db.onPoolError(log);
  pool.emit('connect', client);
  const failure = new Error('database restarted');
  await expect(db.transaction(async () => {
    client.emit('error', failure);
    throw failure;
  })).rejects.toBe(failure);
  expect(client.release).toHaveBeenCalledTimes(1);
  expect(client.release).toHaveBeenCalledWith(expect.any(Error));
  pool.emit('error', failure);
  expect(log).toHaveBeenCalledExactlyOnceWith(failure.message);
  expect(client.listenerCount('error')).toBe(1);
});

import { describe, expect, it } from 'vitest';
import { AccessControl } from '../src/access/entitlements.js';
import { PostgresAccessStore, type AccessSqlExecutor } from '../src/access/postgres-store.js';

const ids = Array.from({length: 30}, (_, i) => '00000000-0000-4000-8000-' + String(i).padStart(12, '0'));
const noPool = async (): Promise<never> => { throw new Error('nested checkout'); };
const access = new AccessControl(new PostgresAccessStore({query: noPool, transaction: noPool}), 'entitlement');

describe('assignment roster access in a caller-owned transaction', () => {
  it('reads once for a class, denies unknown accounts and rechecks every request', async () => {
    let calls = 0;
    const tx: AccessSqlExecutor = {
      async query<R>(text: string, params?: readonly unknown[]) {
        calls++;
        expect(text).toContain('ANY($1::uuid[])');
        expect(params).toEqual([ids]);
        const rows = ids.slice(0,-1).map((user_id,i) => ({
          user_id, status: calls > 1 || i === 0 ? 'REVOKED' : 'ACTIVE',
          starts_at: new Date(0), expires_at: i === 1 ? new Date(1) : null,
          granted_via: 'operator', kind: 'paid', plan_id: i === 2 ? 'missing-plan' : null,
          created_at: new Date(0), updated_at: new Date(0),
        }));
        return {rows: rows as R[]};
      },
    };
    const roster = new Set(ids);
    expect(await access.allowedWithin(tx, roster, 'cybersecurity')).toEqual(new Set(ids.slice(3,-1)));
    expect(calls).toBe(1);
    expect(await access.allowedWithin(tx, roster, 'cybersecurity')).toEqual(new Set());
    expect(calls).toBe(2);
  });

  it('does not grant on database failure or issue queries for an empty roster', async () => {
    const tx = {query: noPool};
    expect(await access.allowedWithin(tx, new Set(), 'cybersecurity')).toEqual(new Set());
    await expect(access.allowedWithin(tx, new Set(ids), 'cybersecurity')).rejects.toThrow('nested checkout');
  });
});

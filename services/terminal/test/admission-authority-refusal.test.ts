/**
 * `AUTH_NOT_ADMITTED` must close an already-open terminal, exactly like
 * `AUTH_SESSION_ENDED` and the entitlement refusals already do.
 *
 * The activity watchdog (`server.ts`'s `reportActivity`/`revoke`) only acts on
 * a refusal code that is in `AUTHORITY_REFUSALS`; a code outside that set is
 * logged and otherwise ignored, which would leave a revoked student's shell
 * open for as long as they kept typing. See docs/authentication.md §4.9 and
 * `apps/api/test/terminal-admission.test.ts` for the end-to-end proof against
 * the real `/internal/sessions/:id/activity` route.
 */
import { describe, expect, it } from 'vitest';
import { AUTHORITY_REFUSALS } from '../src/activity.js';

describe('AUTHORITY_REFUSALS', () => {
  it('includes AUTH_NOT_ADMITTED alongside every other way a terminal loses its authority', () => {
    expect(AUTHORITY_REFUSALS.has('AUTH_NOT_ADMITTED')).toBe(true);
    expect([...AUTHORITY_REFUSALS]).toEqual(
      expect.arrayContaining([
        'AUTH_SESSION_ENDED',
        'SESSION_NOT_OWNED',
        'OWNER_REQUIRED',
        'ACCESS_NOT_ACTIVE',
        'LAB_NOT_IN_PLAN',
        'ACCESS_PLAN_UNAVAILABLE',
        'AUTH_NOT_ADMITTED',
      ]),
    );
  });
});

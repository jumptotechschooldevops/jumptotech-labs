import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { createLabRoutes } from '../src/routes/labs.js';
import type { SessionRoutesDeps } from '../src/routes/sessions.js';

const LAB = { id: 'TF-007', track: 'terraform', environment: { provider: 'terraform' } };
const user = { userId: '00000000-0000-4000-8000-000000000001', role: 'STUDENT', source: 'oidc' };

describe('Terraform rollout HTTP handlers without a listening socket', () => {
  for (const [method, path] of [['GET', '/:id'], ['POST', '/:id/start']] as const) {
    it(`refuses ${method} ${path} before probing or opening an attempt`, async () => {
      const statuses = vi.fn();
      const start = vi.fn();
      const ensureStudent = vi.fn();
      const deps = {
        config: {},
        registry: { get: () => LAB },
        sessions: { start, providers: { statuses } },
        progress: { ensureStudent },
      } as unknown as SessionRoutesDeps;
      const router = createLabRoutes(deps);
      const route = router.stack.find((layer) => layer.route?.path === path)?.route;
      expect(route).toBeDefined();
      const handler = route!.stack.at(-1)!.handle;
      const result = await new Promise<{ status: number; code: string }>((resolve, reject) => {
        let status = 0;
        const res = {
          status(value: number) { status = value; return this; },
          json(body: { error: { code: string } }) { resolve({ status, code: body.error.code }); },
        };
        handler({ method, params: { id: LAB.id }, user } as unknown as Request, res as unknown as Response, reject);
      });
      expect(result).toEqual({ status: 403, code: 'LAB_ROLLOUT_DENIED' });
      expect(statuses).not.toHaveBeenCalled();
      expect(start).not.toHaveBeenCalled();
      expect(ensureStudent).not.toHaveBeenCalled();
    });
  }
});

import { Router } from 'express';
import type { PostgresDatabase } from '@jumptotech/progress';
import type { LabRegistry, SessionManager } from '@jumptotech/lab-orchestrator';
import type { AccessControl } from '../access/entitlements.js';
import { asyncRoute, sendError, sendOk } from '../http.js';
import { labStartability } from '../routes/learning-paths.js';
import { Course, empty, Problem } from './course.js';
import type { Progress } from './types.js';

import type { ApiConfig } from '../config.js';

export function previewEnabled(
  config: Pick<ApiConfig, 'nodeEnv' | 'auth' | 'allowedOrigins'>,
  optIn: string | undefined,
) {
  return (
    optIn === '1' &&
    config.nodeEnv === 'development' &&
    config.auth.mode === 'oidc' &&
    config.auth.oidc?.issuer === 'http://127.0.0.1:45873' &&
    config.allowedOrigins.length === 1 &&
    config.allowedOrigins[0] === 'http://127.0.0.1:45871'
  );
}

type GateConfig = Pick<ApiConfig, 'nodeEnv' | 'auth' | 'allowedOrigins'>;
export function courseEnabled(config: GateConfig, course: Course, env: NodeJS.ProcessEnv) {
  if (course.mode === 'preview') return previewEnabled(config, env.CERT_LOCAL);
  return (
    config.nodeEnv === 'production' &&
    config.auth.mode === 'oidc' &&
    config.auth.oidc?.issuer.startsWith('https://') === true &&
    env.CERT_RELEASE === course.version &&
    !env.CERT_LOCAL
  );
}

export function configuredCourse(config: GateConfig, env: NodeJS.ProcessEnv) {
  if (previewEnabled(config, env.CERT_LOCAL)) return Course.preview();
  if (config.nodeEnv !== 'production' || !env.CERT_RELEASE || env.CERT_LOCAL) return undefined;
  const approved = Course.approved();
  return approved && courseEnabled(config, approved, env) ? approved : undefined;
}

export interface Preview {
  db: PostgresDatabase;
  course: Course;
  subjects: string[];
  issuer: string;
}

export function certificationRouter(
  preview: Preview,
  access: AccessControl,
  sessions: SessionManager,
  registry: LabRegistry,
  paused: boolean,
) {
  const course = preview.course;
  const router = Router();
  router.use((req, res, next) => {
    void (async () => {
      res.set('Cache-Control', 'private, no-store');
      const user = req.user;
      if (
        !user ||
        user.source !== 'oidc' ||
        user.issuer !== preview.issuer ||
        user.role !== 'STUDENT' ||
        !preview.subjects.includes(user.subject) ||
        !(await access.decide(user.userId, { track: 'terraform' })).allowed
      ) {
        sendError(res, 403, {
          code: 'PREVIEW_DENIED',
          message: 'This local preview is not available to this account.',
        });
        return;
      }
      next();
    })().catch(next);
  });
  router.get('/available', (_req, res) => sendOk(res, true));
  router.get(
    '/catalog',
    asyncRoute(async (req, res) => {
      const ready = paused ? () => false : await labStartability(sessions).catch(() => () => false);
      const ids: string[] = [];
      for (const lab of registry.labsForTrack('terraform')) {
        if (ready(lab.provider) && (await access.decide(req.user!.userId, { labId: lab.id })).allowed)
          ids.push(lab.id);
      }
      sendOk(res, course.catalog(ids));
    }),
  );
  const handle = asyncRoute(async (req, res) => {
    const write = req.method === 'POST';
    if (
      write &&
      (!req.is('application/json') || !req.body || typeof req.body !== 'object' || Array.isArray(req.body))
    ) {
      return sendError(res, 400, { code: 'BAD_INPUT', message: 'Expected a JSON command.' });
    }
    try {
      const snapshot = await preview.db.transaction(async (tx) => {
        const params = [req.user!.userId, course.version];
        await tx.query(
          'INSERT INTO certification_progress (user_id,course_version) VALUES ($1,$2) ON CONFLICT DO NOTHING',
          params,
        );
        const result = await tx.query<{ state: Progress }>(
          'SELECT state FROM certification_progress WHERE user_id=$1 AND course_version=$2 FOR UPDATE',
          params,
        );
        const stored = result.rows[0]!.state;
        const s = stored.revision === undefined ? empty() : stored;
        const before = s.revision,
          now = Date.now();
        // Commit expiry even if the request that observed it was a late save.
        const expired = course.expire(s, now);
        const value = course.run(s, now, write && !expired ? req.body : undefined);
        if (before !== s.revision) {
          await tx.query(
            'UPDATE certification_progress SET state=$3::jsonb,updated_at=now() WHERE user_id=$1 AND course_version=$2',
            [...params, JSON.stringify(s)],
          );
        }
        return value;
      });
      sendOk(res, snapshot);
    } catch (e) {
      if (!(e instanceof Problem)) throw e;
      sendError(res, e.status, { code: 'CERTIFICATION_REQUEST', message: e.message });
    }
  });
  router.get('/state', handle);
  router.post('/action', handle);
  return router;
}

// Finalize even when the browser is closed. Interactive requests also enforce
// the deadline under the same row lock, independent of this sweep interval.
export async function expireDue(db: PostgresDatabase, course: Course, now = Date.now()) {
  return db.transaction(async (tx) => {
    const due = await tx.query<{ user_id: string; state: Progress }>(
      `
      SELECT user_id, state FROM certification_progress
      WHERE course_version=$1 AND state #>> '{attempts,0,ended}' IS NULL
        AND (state #>> '{attempts,0,deadline}')::bigint <= $2
      LIMIT 100 FOR UPDATE SKIP LOCKED`,
      [course.version, now],
    );
    for (const row of due.rows) {
      if (course.expire(row.state, now)) {
        await tx.query(
          'UPDATE certification_progress SET state=$3::jsonb, updated_at=now() WHERE user_id=$1 AND course_version=$2',
          [row.user_id, course.version, JSON.stringify(row.state)],
        );
      }
    }
  });
}

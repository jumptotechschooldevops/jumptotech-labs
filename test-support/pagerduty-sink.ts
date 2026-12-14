// ---------------------------------------------------------------------------
// A validation-only PagerDuty Events API v2-compatible endpoint.
//
// `createPagerDutySink()` builds the server; it never listens on its own —
// `scripts/pagerduty-sink.ts` is the thin CLI entry point that does, and
// apps/api/test/pagerduty-sink.test.ts is what proves this file's own
// behavior, the same split every other file in this package uses (data and
// pure logic here, a running process or a consuming test elsewhere).
//
// Accepts exactly the request shape Alertmanager's `pagerduty_configs`
// sends (routing_key, event_action, dedup_key, payload — see
// infrastructure/observability/alertmanager/secrets/README.md's own
// trigger/resolve curl example, which this mirrors), answers the way the
// real API does on success (202, {status:"success",...}) and on a
// malformed request (400, matching the real API's actual contract so a
// genuinely broken delivery is rejected rather than silently accepted),
// and records every accepted event so a validation run can confirm what
// was actually delivered.
//
// This process makes no outbound network call of any kind, to anything —
// it only answers requests sent to it. It never reads, requires, or
// forwards a real PagerDuty routing key; the value is recorded verbatim
// but never inspected for validity against the real service, and never
// leaves this process.
//
//   GET  /events         -> JSON array of every accepted event, in order
//   POST /events/reset   -> clears recorded events (fresh state between runs)
//   POST /v2/enqueue      -> the PagerDuty Events API v2 endpoint itself
//
// To make a trigger request fail deterministically (proving a genuine
// delivery failure is still detected downstream, not swallowed), send
// routing_key "SINK-SIMULATE-FAILURE" — every other routing_key value is
// accepted regardless of its content.
// ---------------------------------------------------------------------------
import http from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const VALID_ACTIONS = new Set(['trigger', 'acknowledge', 'resolve']);
export const SIMULATED_FAILURE_ROUTING_KEY = 'SINK-SIMULATE-FAILURE';

export interface RecordedEvent {
  receivedAt: string;
  event_action: string;
  dedup_key: string | null;
  payload: unknown;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error('request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) });
  res.end(text);
}

/**
 * A fresh sink: its own event log, its own http.Server, not yet listening.
 * Exported so a test can create one per test case with no shared state and
 * no process to spawn, and so the CLI entry point below is the only code
 * that calls `.listen()` outside a test.
 */
export function createPagerDutySink(): { server: http.Server; events: RecordedEvent[] } {
  const events: RecordedEvent[] = [];

  const server = http.createServer((req, res) => {
    void (async () => {
      try {
        if (req.method === 'GET' && req.url === '/events') {
          send(res, 200, events);
          return;
        }
        if (req.method === 'POST' && req.url === '/events/reset') {
          events.length = 0;
          send(res, 200, { ok: true });
          return;
        }
        if (req.method === 'GET' && (req.url === '/' || req.url === '/health')) {
          send(res, 200, { status: 'ok', recorded: events.length });
          return;
        }
        if (req.method === 'POST' && req.url === '/v2/enqueue') {
          const raw = await readBody(req);
          let parsed: Record<string, unknown>;
          try {
            parsed = JSON.parse(raw) as Record<string, unknown>;
          } catch {
            send(res, 400, { status: 'invalid event', message: 'body is not valid JSON' });
            return;
          }

          if (parsed.routing_key === SIMULATED_FAILURE_ROUTING_KEY) {
            send(res, 500, { status: 'invalid event', message: 'simulated delivery failure (routing_key=SINK-SIMULATE-FAILURE)' });
            return;
          }

          const errors: string[] = [];
          if (typeof parsed.routing_key !== 'string' || parsed.routing_key.length === 0) errors.push('routing_key is required');
          if (typeof parsed.event_action !== 'string' || !VALID_ACTIONS.has(parsed.event_action)) {
            errors.push("event_action must be one of 'trigger', 'acknowledge', 'resolve'");
          }
          if (parsed.event_action === 'trigger') {
            const p = parsed.payload as Record<string, unknown> | undefined;
            if (!p || typeof p.summary !== 'string' || typeof p.source !== 'string' || typeof p.severity !== 'string') {
              errors.push('payload.summary, payload.source and payload.severity are required for a trigger event');
            }
          }
          if (errors.length > 0) {
            // Mirrors the real API: a malformed event is REJECTED, not
            // silently accepted. This is what lets a test prove a genuine
            // delivery failure still surfaces through Alertmanager (and
            // AlertNotificationsFailing) instead of being swallowed.
            send(res, 400, { status: 'invalid event', message: errors.join('; ') });
            return;
          }

          const dedupKey = typeof parsed.dedup_key === 'string' ? parsed.dedup_key : null;
          const event: RecordedEvent = {
            receivedAt: new Date().toISOString(),
            event_action: parsed.event_action as string,
            dedup_key: dedupKey,
            payload: parsed.payload ?? null,
          };
          events.push(event);
          send(res, 202, { status: 'success', message: 'Event processed', dedup_key: dedupKey ?? `sink-generated-${events.length}` });
          return;
        }
        send(res, 404, { status: 'invalid event', message: 'not found' });
      } catch (error) {
        send(res, 500, { status: 'invalid event', message: error instanceof Error ? error.message : String(error) });
      }
    })();
  });

  return { server, events };
}

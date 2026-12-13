/**
 * test-support/pagerduty-sink.ts — the validation-only PagerDuty Events API
 * v2 endpoint used to prove alert delivery during the five-student gate
 * without ever reaching the real PagerDuty service or a production
 * credential.
 *
 * Exercises a real http.Server over a real socket (no mocking of Node's own
 * HTTP stack), matching how Alertmanager's `pagerduty_configs` actually
 * talks to it: a plain POST of JSON to /v2/enqueue.
 */
import { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPagerDutySink, SIMULATED_FAILURE_ROUTING_KEY, VALID_ACTIONS, type RecordedEvent } from '@jumptotech/test-support/pagerduty-sink';

let sink: ReturnType<typeof createPagerDutySink>;
let baseUrl: string;

beforeEach(async () => {
  sink = createPagerDutySink();
  await new Promise<void>((resolve) => sink.server.listen(0, '127.0.0.1', resolve));
  const { port } = sink.server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve) => sink.server.close(() => resolve()));
});

function post(path: string, body: unknown) {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function recordedEvents(): Promise<RecordedEvent[]> {
  return (await fetch(`${baseUrl}/events`)).json() as Promise<RecordedEvent[]>;
}

const VALID_TRIGGER = {
  routing_key: 'FAKE-ROUTING-KEY-FOR-STRUCTURAL-VALIDATION-ONLY',
  event_action: 'trigger',
  dedup_key: 'jtt-test-1',
  payload: { summary: 'test incident', source: 'five-student-gate', severity: 'critical' },
};

describe('pagerduty-sink — trigger and resolve', () => {
  it('accepts a trigger event exactly like the real API (202, status success) and records it', async () => {
    const res = await post('/v2/enqueue', VALID_TRIGGER);
    expect(res.status).toBe(202);
    const body = (await res.json()) as { status: string; message: string; dedup_key: string };
    expect(body).toMatchObject({ status: 'success', message: 'Event processed', dedup_key: 'jtt-test-1' });

    const events = await recordedEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ event_action: 'trigger', dedup_key: 'jtt-test-1', payload: VALID_TRIGGER.payload });
  });

  it('accepts a resolve event for the same dedup_key, recorded as its own event', async () => {
    await post('/v2/enqueue', VALID_TRIGGER);
    const res = await post('/v2/enqueue', { routing_key: VALID_TRIGGER.routing_key, event_action: 'resolve', dedup_key: 'jtt-test-1' });
    expect(res.status).toBe(202);

    const events = await recordedEvents();
    expect(events.map((e) => e.event_action)).toEqual(['trigger', 'resolve']);
    expect(events[1]!.dedup_key).toBe('jtt-test-1');
  });

  it('/events/reset clears recorded events, giving a fresh state between runs', async () => {
    await post('/v2/enqueue', VALID_TRIGGER);
    const resetRes = await fetch(`${baseUrl}/events/reset`, { method: 'POST' });
    expect(resetRes.status).toBe(200);
    expect(await recordedEvents()).toEqual([]);
  });

  it('accepts every valid event_action the real API defines', async () => {
    expect([...VALID_ACTIONS].sort()).toEqual(['acknowledge', 'resolve', 'trigger']);
    for (const action of VALID_ACTIONS) {
      const body = action === 'trigger' ? VALID_TRIGGER : { routing_key: VALID_TRIGGER.routing_key, event_action: action, dedup_key: 'jtt-test-2' };
      const res = await post('/v2/enqueue', body);
      expect(res.status, action).toBe(202);
    }
  });
});

describe('pagerduty-sink — genuine failures remain detectable', () => {
  it('rejects a trigger missing required payload fields (400), and records nothing', async () => {
    const res = await post('/v2/enqueue', { routing_key: 'x', event_action: 'trigger', payload: { summary: 'missing source and severity' } });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe('invalid event');
    expect(await recordedEvents()).toEqual([]);
  });

  it('rejects an unknown event_action (400)', async () => {
    const res = await post('/v2/enqueue', { routing_key: 'x', event_action: 'snooze' });
    expect(res.status).toBe(400);
  });

  it('rejects a missing routing_key (400)', async () => {
    const res = await post('/v2/enqueue', { event_action: 'resolve', dedup_key: 'jtt-test-3' });
    expect(res.status).toBe(400);
  });

  it('rejects a non-JSON body (400), not a crash', async () => {
    const res = await fetch(`${baseUrl}/v2/enqueue`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'not json' });
    expect(res.status).toBe(400);
  });

  it('simulates a genuine delivery failure on demand (500), for a deliberate negative test', async () => {
    const res = await post('/v2/enqueue', { ...VALID_TRIGGER, routing_key: SIMULATED_FAILURE_ROUTING_KEY });
    expect(res.status).toBe(500);
    // A simulated failure is not a recorded success — it must still look
    // like a real failure to whatever is watching delivery, same as a
    // genuine outage would.
    expect(await recordedEvents()).toEqual([]);
  });
});

describe('pagerduty-sink — never the real API', () => {
  it('serves /health without requiring any routing key or credential', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok' });
  });

  it('404s anything outside the three endpoints this sink implements', async () => {
    const res = await fetch(`${baseUrl}/v2/some-other-path`);
    expect(res.status).toBe(404);
  });
});

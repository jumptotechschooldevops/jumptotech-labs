import { once } from 'node:events';
import type { Express } from 'express';
import { onTestFinished } from 'vitest';

// Keep one listener for the entire scenario. Otherwise Supertest binds
// and closes a new wildcard listener for each individual HTTP request.
export async function loopbackServer(app: Express) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  onTestFinished(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return server;
}

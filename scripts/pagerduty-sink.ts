#!/usr/bin/env node
// ---------------------------------------------------------------------------
// Starts the validation-only PagerDuty Events API v2-compatible endpoint
// (@jumptotech/test-support/pagerduty-sink) as a standalone process, for the
// isolated validation stack's Alertmanager to deliver critical alerts to
// instead of the real PagerDuty API.
//
//   tsx scripts/pagerduty-sink.ts [--port 18091]
//
// See test-support/pagerduty-sink.ts for what it actually does and why; this
// file is only the CLI entry point.
// ---------------------------------------------------------------------------
import { createPagerDutySink } from '@jumptotech/test-support/pagerduty-sink';

const portFlagIndex = process.argv.indexOf('--port');
const port = Number(portFlagIndex !== -1 ? process.argv[portFlagIndex + 1] : (process.env.PORT ?? 18091));

const { server } = createPagerDutySink();
server.listen(port, '0.0.0.0', () => {
  console.log(`pagerduty-sink listening on :${port} — validation only, never the real PagerDuty API`);
});

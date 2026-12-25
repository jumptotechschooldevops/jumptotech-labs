export const zones = ['America/Chicago', 'America/New_York', 'America/Denver', 'America/Los_Angeles', 'UTC'];
export const local = (ms: number, zone = 'America/Chicago') =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short', timeStyle: 'short' })
    .format(ms)
    .replace(' ', 'T');
export const date = (ms: number, zone = 'America/Chicago') =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(ms);
// Try supported US offsets and UTC. Require an unambiguous wall time, even during fall-back.
export function instant(input: string, zone = 'America/Chicago') {
  if (!input) return 0;
  const candidates = ['Z', '-04:00', '-05:00', '-06:00', '-07:00', '-08:00']
    .map((offset) => Date.parse(input + offset))
    .filter((n) => Number.isFinite(n) && local(n, zone) === input);
  if (candidates.length !== 1) throw Error('Choose a valid local time outside the clock change.');
  return candidates[0]!;
}

import { it, expect } from 'vitest';
import { local, instant } from '../src/lib/assignmentTime';
it.each(['2026-03-08T02:30', '2026-11-01T01:30', '2030-02-30T09:30'])(
  'rejects invalid or ambiguous Chicago time %s',
  (input) => expect(() => instant(input)).toThrow(),
);
it.each([
  ['2026-03-08T01:30', '2026-03-08T07:30:00.000Z'],
  ['2026-03-08T03:30', '2026-03-08T08:30:00.000Z'],
])('round trips Chicago %s', (input, utc) => {
  expect(new Date(instant(input!)).toISOString()).toBe(utc);
  expect(local(Date.parse(utc!))).toBe(input);
});
import { rosterCsv } from '../src/lib/assignmentCsv';
it('handles multiple time zones and fall-back ambiguity', () => {
  expect(instant('2026-07-02T10:00', 'America/New_York')).toBe(instant('2026-07-02T14:00', 'UTC'));
  expect(() => instant('2026-11-01T01:20', 'America/Los_Angeles')).toThrow();
});
it('escapes quotes and neutralizes CSV formulas and embedded newlines', () => {
  expect(rosterCsv([['  =1+1', '@x', 'a"b', 'a\nb']])).toBe('\uFEFF"\'=1+1","\'@x","a""b","a b"');
});

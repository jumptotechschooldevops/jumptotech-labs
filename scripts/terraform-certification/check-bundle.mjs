// Scan the final Vite distribution including source maps. Do not print matched private text.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (name) =>
  JSON.parse(readFileSync(join(root, 'content/terraform-certification', name + '.json'), 'utf8'));
const dist = join(root, 'apps/web/dist');
const paths = readdirSync(dist, { recursive: true })
  .map((p) => join(dist, p))
  .filter((p) => statSync(p).isFile());
if (!paths.some((p) => p.endsWith('.js')) || !paths.some((p) => p.endsWith('.map')))
  throw Error('Build the web app with source maps first.');
const text = paths.map((p) => readFileSync(p, 'utf8')).join('\n');
const checks = read('study').flatMap((u) => u.checks);
// Short answers include ordinary words and numbers. Report substring
// collisions separately, then check every question, ID and answer field.
const plain = checks.filter((c) => text.includes(c.answer));
console.log(
  'Standalone answer substrings',
  plain.length,
  'longest',
  Math.max(0, ...plain.map((c) => c.answer.length)),
);
const groups = {
  privateFiles: ['review/history.json', 'review/status.json', 'bank.json', 'interviews.json'],
  bank: read('bank').flatMap((q) => [q.id, q.question, q.explanation, ...Object.values(q.incorrect)]),
  interviews: read('interviews').flatMap((q) => [q.id, q.answer, q.technical, q.misconception]),
  checks: checks.flatMap((c) => [
    c.id,
    c.question,
    JSON.stringify(c),
    ...(c.answer.length >= 13 ? [c.answer] : []),
  ]),
};
let hits = 0;
for (const [name, items] of Object.entries(groups)) {
  const matched = items.filter((s) => text.includes(s) || text.includes(JSON.stringify(s).slice(1, -1)));
  console.log(name, items.length, 'checked', matched.length, 'hits');
  hits += matched.length;
}
// A literal answer field is forbidden regardless of the answer length.
if (/[{,]\s*["']?answer["']?\s*:\s*["'`]/.test(text)) {
  hits++;
  console.error('Embedded answer literal detected');
}
if (/["']?correct["']?\s*:\s*\[\s*\d/.test(text)) {
  hits++;
  console.error('Embedded answer index array detected');
}
console.log(paths.length, 'assets inspected');
if (hits) process.exitCode = 1;

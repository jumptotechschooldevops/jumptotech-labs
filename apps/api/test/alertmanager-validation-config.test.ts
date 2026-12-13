/**
 * infrastructure/observability/alertmanager/alertmanager.validation.yml is
 * meant to be the real production alertmanager.yml with exactly one line
 * changed — the pagerduty receiver's `url:`, pointed at the validation-only
 * sink instead of the real PagerDuty API — so the five-student gate's
 * isolated run proves the actual routing/grouping/inhibition pipeline a
 * critical alert goes through, not a stand-in for it.
 *
 * This pins that invariant mechanically rather than trusting a comment: any
 * future edit to either file that changes routing, grouping, receivers or
 * inhibit_rules in a way that makes the two files diverge beyond that one
 * line fails this test.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (file: string) => readFileSync(path.join(repoRoot, file), 'utf8');

/** Comments and blank lines are prose for a human, not the configuration. */
function significantLines(yamlText: string): string[] {
  return yamlText
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0 && !line.trim().startsWith('#'));
}

describe('alertmanager.validation.yml vs. the real alertmanager.yml', () => {
  it('is the real config with exactly one line changed: the pagerduty url', () => {
    const production = significantLines(read('infrastructure/observability/alertmanager/alertmanager.yml'));
    const validation = significantLines(read('infrastructure/observability/alertmanager/alertmanager.validation.yml'));

    expect(validation.length).toBe(production.length + 1);

    let i = 0;
    while (i < production.length && production[i] === validation[i]) i++;

    expect(validation[i]).toMatch(/^\s*url:\s*http:\/\/pagerduty-sink:18091\/v2\/enqueue\s*$/);
    // Everything before the inserted line matched in lockstep (the while
    // loop above); everything after must too — a real divergence anywhere
    // else in routing, grouping, receivers or inhibit_rules fails here.
    expect(validation.slice(i + 1)).toEqual(production.slice(i));
  });

  it('routes the pagerduty receiver at the local sink, never the real PagerDuty endpoint', () => {
    const text = read('infrastructure/observability/alertmanager/alertmanager.validation.yml');
    expect(text).toContain('url: http://pagerduty-sink:18091/v2/enqueue');
    // The only mention of the real endpoint is the explanatory comment
    // naming what this file deliberately does NOT point at — never as a
    // `url:` value.
    expect(text).not.toMatch(/url:\s*https:\/\/events\.pagerduty\.com/);
  });

  it('never references the production backup bucket or the production domain', () => {
    const text = read('infrastructure/observability/alertmanager/alertmanager.validation.yml');
    expect(text).not.toMatch(/jtt-private-beta-backups/);
    expect(text).not.toMatch(/labs\.jump2techdevops\.com/);
  });
});

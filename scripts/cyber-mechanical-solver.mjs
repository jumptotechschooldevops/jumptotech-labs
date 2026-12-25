#!/usr/bin/env node
// PLATFORM-INTEGRATION-009: generate a mechanical solve-script for a cybersecurity lab
// directly from its own public lab.yaml `requirements:` block. This is NOT secret
// instructor content -- every value here is already present, verbatim, in the lab's
// own grading spec (file_mode targets, file_key_value `equals`, file_content `equals`,
// the exact approved line in `contains`, etc.). The script below just performs the
// actions that satisfy those already-public declarative checks, the same role
// CYB-001's hand-written SOLUTIONS entry plays. Revised after real-container testing
// (PLATFORM-INTEGRATION-009) surfaced four genuine gaps in the first version:
//   - teaching_policy / exact_lines_final file_contains checks need the file REWRITTEN
//     to exactly the approved line(s), not appended to whatever the baseline left.
//   - section_keys/section_citations checks (CYB-060 only, so far) need a structured
//     key=value-then-headed-narrative document, built from the verifier's own
//     documented algorithm (services/verifier/src/handlers/teaching-policy.ts
//     reportSections()) -- still mechanical, just a different shape.
//   - a `command_output` getent/passwd nologin-shell check needs an explicit usermod,
//     not just "assume another requirement already covers it".
//   - every write needs its parent directory created first; some paths are not
//     pre-created by setup/seed.sh.
//
// Usage: node scripts/cyber-mechanical-solver.mjs <lab-dir-name>
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import yaml from 'js-yaml';

const labDir = process.argv[2];
if (!labDir) {
  console.error('usage: cyber-mechanical-solver.mjs <lab-dir-name>');
  process.exit(1);
}
const manifestPath = join('labs/cybersecurity', labDir, 'lab.yaml');
const doc = yaml.load(readFileSync(manifestPath, 'utf8'));
const reqs = doc.requirements || [];

const lines = ['set -e'];
const byFile = new Map(); // path -> array of {key, equals} for file_key_value
const unsupported = [];

function sh(s) {
  return `'${String(s).replace(/'/g, `'\\''`)}'`;
}
function mkdirFor(path) {
  lines.push(`sudo mkdir -p ${sh(dirname(path))}`);
}
function writeExact(path, content) {
  mkdirFor(path);
  const tag = 'SOLVE_EOF_' + Math.random().toString(36).slice(2, 8).toUpperCase();
  lines.push(`sudo tee ${sh(path)} > /dev/null <<'${tag}'\n${content.replace(/\n$/, '')}\n${tag}`);
}

for (const r of reqs) {
  switch (r.type) {
    case 'file_exists':
    case 'directory_exists':
    case 'user_exists':
      break; // already satisfied by setup/seed.sh
    case 'file_mode':
      lines.push(`sudo chmod ${sh(r.mode)} ${sh(r.path)}`);
      break;
    case 'file_owner':
      lines.push(`sudo chown ${sh(r.owner)} ${sh(r.path)}`);
      break;
    case 'file_group':
      lines.push(`sudo chgrp ${sh(r.group)} ${sh(r.path)}`);
      break;
    case 'file_key_value': {
      if (!byFile.has(r.path)) byFile.set(r.path, []);
      byFile.get(r.path).push({ key: r.key, equals: r.equals });
      break;
    }
    case 'file_content': {
      if ((r.comparison === 'verbatim' || r.comparison === 'record_lines') && typeof r.equals === 'string') {
        writeExact(r.path, r.equals);
      } else {
        unsupported.push(`file_content (non-verbatim/record_lines) at ${r.path}`);
      }
      break;
    }
    case 'file_contains': {
      if (r.section_keys) {
        // Structured document: key=value lines for every key in r.section_keys (in
        // any order, each exactly once), then each heading in `contains` order
        // followed by a >=25-char narrative line, citing r.section_citations.ids as
        // whole tokens in the narrative under the matching heading. Mirrors
        // reportSections() in services/verifier/src/handlers/teaching-policy.ts.
        const kvLines = (byFile.get(r.path) || []).map((kv) => `${kv.key}=${equalsText(kv.equals)}`);
        const headings = r.contains;
        const docLines = [...kvLines];
        for (const heading of headings) {
          docLines.push(heading);
          if (r.section_citations && r.section_citations.heading === heading) {
            const ids = r.section_citations.ids.join(' ');
            docLines.push(
              `Reviewed supporting records ${ids} before reaching this conclusion; the narrative above is long enough to explain the reasoning in full.`,
            );
          } else {
            docLines.push('No further supporting detail beyond the fields above was required for this section of the review.');
          }
        }
        writeExact(r.path, docLines.join('\n') + '\n');
        byFile.delete(r.path); // already written as part of the structured doc
      } else if (r.exact_lines_final || r.teaching_policy) {
        // File must contain exactly these lines and nothing else -- rewrite, don't
        // append. For `teaching_policy: outbound` the lab.yaml's `contains` list is
        // just the checklist of required lines, NOT the correct firewall order: the
        // verifier's outboundPolicy() uses first-match semantics, so a specific-host
        // DENY must be written before a wildcard-host ALLOW on the same port, or the
        // wildcard ALLOW wins first and the policy is wrong even though every
        // required line is present (found via real container testing on CYB-020).
        // Reorder: specific-destination rules first (own relative order preserved),
        // then wildcard-destination rules, with the final catch-all rule pinned last.
        let ordered = r.contains;
        if (r.teaching_policy === 'outbound') {
          const specific = r.contains.filter((l) => l.split(' ')[2] !== '*' && l !== r.contains.at(-1));
          const wildcard = r.contains.filter((l) => l.split(' ')[2] === '*' && l !== r.contains.at(-1));
          ordered = [...specific, ...wildcard, r.contains.at(-1)];
        }
        writeExact(r.path, ordered.join('\n') + '\n');
      } else {
        mkdirFor(r.path);
        const vals = Array.isArray(r.contains) ? r.contains : [r.contains];
        for (const v of vals) {
          lines.push(`grep -qxF ${sh(v)} ${sh(r.path)} 2>/dev/null || echo ${sh(v)} | sudo tee -a ${sh(r.path)} > /dev/null`);
        }
      }
      break;
    }
    case 'path_absent':
      lines.push(`sudo rm -rf ${sh(r.path)}`);
      break;
    case 'process_not_running': {
      // Plain `pkill -f` also matches the invoking `bash -c "<this whole script>"`
      // process itself, because the pattern text (e.g. the malicious path) appears
      // verbatim in this script's own command line above -- that self-match sends
      // SIGTERM to the running solve script (exit 143), discovered via real
      // container testing. Exclude the current shell's own PID explicitly.
      const pattern = r.pattern || r.path;
      lines.push(
        `for _pid in $(pgrep -f ${sh(pattern)} 2>/dev/null || true); do [ "$_pid" != "$$" ] && sudo kill "$_pid" 2>/dev/null || true; done`,
      );
      break;
    }
    case 'process_running':
      break; // baseline-only, never seen in `requirements`
    case 'command_output': {
      if (r.command === 'getent' && Array.isArray(r.args) && r.args[0] === 'passwd' && r.passwd_shell && r.contains) {
        const user = r.args[1];
        lines.push(`sudo usermod -s ${sh(r.contains)} ${sh(user)}`);
      } else {
        unsupported.push(`command_output: ${r.command} ${JSON.stringify(r.args || [])} -- no generic handler for this shape`);
      }
      break;
    }
    case 'command_exit_code':
      // Every instance seen so far (`test -f <path>`) is presence-only and already
      // satisfied by the file_contains/file_content write above for the same path.
      lines.push(`# command_exit_code '${r.command} ${JSON.stringify(r.args || [])}' is presence-only, satisfied above`);
      break;
    default:
      unsupported.push(`unknown type ${r.type}`);
  }
}

// YAML auto-parses an unquoted ISO date like `2026-05-02` into a JS Date; stringify
// it back to the plain YYYY-MM-DD the lab.yaml author actually wrote (discovered via
// real container testing on CYB-030, where Date#toString() produced the wrong text).
function equalsText(v) {
  return v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
}

for (const [path, kvs] of byFile) {
  mkdirFor(path);
  const body = kvs.map((kv) => `${kv.key}=${equalsText(kv.equals)}`).join('\\n');
  // Use sudo tee, not a bare redirect: some key-value files live under a root-owned
  // directory (e.g. /etc/jumptotech/...), where a plain `>` as the student user
  // fails with Permission denied (discovered via real container testing on CYB-014).
  lines.push(`printf ${sh(body + '\\n')} | sudo tee ${sh(path)} > /dev/null`);
}

if (unsupported.length) {
  console.log('# UNSUPPORTED -- needs manual review, not auto-solved:');
  for (const u of unsupported) console.log('#   - ' + u);
}
console.log(lines.join('\n'));

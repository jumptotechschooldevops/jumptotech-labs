#!/usr/bin/env node
// CYBER-RELEASE-001: lightweight local faculty acceptance dashboard.
//
// Dependency-free (Node core http only). Reads lab.yaml + the mechanical
// solver + the real execution checkpoint directly from this repo; persists
// Approve/Reject decisions through the EXACT SAME index file and format as
// scripts/cyber-lab-acceptance-review-cli.mjs, by shelling out to that CLI
// for every write — so the CLI and this dashboard always agree, and nothing
// in this file can ever mark a lab Approved except a real POST from a human
// clicking the button in the browser.
//
// Usage:
//   CYBER_LAB_ACCEPTANCE_DIR=~/cyber-lab-acceptance-001 node scripts/cyber-faculty-dashboard-server.mjs

import { createServer } from 'node:http';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import yaml from 'js-yaml';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..');
const LABS_DIR = join(REPO_ROOT, 'labs/cybersecurity');
const CLI = join(__dirname, 'cyber-lab-acceptance-review-cli.mjs');
const SOLVER = join(__dirname, 'cyber-mechanical-solver.mjs');
const CHECKPOINT = process.env.CYB_CHECKPOINT ||
  '/Users/aisalkyn/jtt-terraform-expansion/CYBER-RELEASE-001-independent-qa/checkpoints/cyb-mechanical-solve-checkpoint.json';
const ACCEPTANCE_DIR = process.env.CYBER_LAB_ACCEPTANCE_DIR;
const PORT = Number(process.env.PORT || 5319);

if (!ACCEPTANCE_DIR) {
  console.error('Set CYBER_LAB_ACCEPTANCE_DIR (same value you use with the CLI).');
  process.exit(1);
}

function loadAcceptanceIndex() {
  const p = join(ACCEPTANCE_DIR, '_acceptance-index.json');
  if (!existsSync(p)) return { labs: {} };
  return JSON.parse(readFileSync(p, 'utf8'));
}

function loadCheckpoint() {
  if (!existsSync(CHECKPOINT)) return { labs: {} };
  return JSON.parse(readFileSync(CHECKPOINT, 'utf8'));
}

// CYBER-RELEASE-004: read-only. Reuses scripts/cyber-faculty-quality-checks.mjs's
// in-memory findings so the dashboard can show "missing requirement" indicators
// and prior automated findings next to each lab, without writing anything or
// duplicating the check logic.
async function loadQualityFindings() {
  try {
    const mod = await import('./cyber-faculty-quality-checks.mjs');
    const report = mod.checkAllLabs ? mod.checkAllLabs() : null;
    return new Map((report?.labs || []).map((l) => [l.dir, l]));
  } catch {
    return new Map();
  }
}

async function getLabs() {
  const acceptance = loadAcceptanceIndex();
  const checkpoint = loadCheckpoint();
  const quality = await loadQualityFindings();
  const dirs = readdirSync(LABS_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith('cyb-'))
    .map((e) => e.name)
    .sort();

  return dirs.map((dir) => {
    const doc = yaml.load(readFileSync(join(LABS_DIR, dir, 'lab.yaml'), 'utf8'));
    const checkpointEntry = checkpoint.labs?.[dir] || { status: 'not_started' };
    const acceptanceEntry = acceptance.labs?.[dir] || { status: 'Pending Review', reviewer: null, comment: null };
    const qualityEntry = quality.get(dir) || null;

    let expectedSolution = null;
    let solverNote = null;
    try {
      const r = spawnSync('node', [SOLVER, dir], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 10000 });
      if (r.status === 0 && r.stdout.startsWith('set -e')) {
        expectedSolution = r.stdout;
      } else {
        solverNote = 'Mechanical solve script unavailable for this lab (see scripts/cyber-mechanical-solver.mjs).';
      }
    } catch {
      solverNote = 'Mechanical solve script could not be generated.';
    }

    return {
      dir,
      id: doc.id,
      title: doc.title,
      difficulty: doc.difficulty,
      gradingMode: doc.grading_mode,
      objectives: doc.objectives || [],
      story: doc.story || '',
      instructions: doc.task?.description || doc.task?.summary || '',
      requirements: (doc.requirements || []).map((r) => r.label || r.type),
      expectedSolution,
      solverNote,
      executionResult: checkpointEntry.status,
      executionEvidence: checkpointEntry.evidence || checkpointEntry.note || null,
      reviewStatus: acceptanceEntry.status,
      reviewer: acceptanceEntry.reviewer,
      comment: acceptanceEntry.comment,
      instructorReviewRequired: doc.grading_mode === 'instructor_review',
      qualityClassification: qualityEntry?.classification || 'unknown',
      qualityFindings: qualityEntry?.findings || [],
    };
  });
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

const PAGE = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Cybersecurity Faculty Acceptance</title>
<style>
  :root { color-scheme: light dark; }
  body { font-family: -apple-system, system-ui, sans-serif; max-width: 900px; margin: 0 auto; padding: 16px; }
  h1 { font-size: 1.2rem; }
  .summary { position: sticky; top: 0; background: Canvas; padding: 8px 0; border-bottom: 1px solid #8884; margin-bottom: 12px; }
  .lab { border: 1px solid #8884; border-radius: 8px; padding: 14px; margin-bottom: 12px; }
  .lab h2 { margin: 0 0 6px; font-size: 1rem; }
  .meta { font-size: 0.8rem; opacity: 0.75; margin-bottom: 8px; }
  details summary { cursor: pointer; font-size: 0.85rem; margin: 4px 0; }
  pre { white-space: pre-wrap; font-size: 0.78rem; background: #8881; padding: 8px; border-radius: 4px; max-height: 220px; overflow: auto; }
  .pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 0.72rem; font-weight: 600; margin-right: 4px; }
  .pill.pass { background: #16a34a33; color: #16a34a; }
  .pill.fail { background: #dc262633; color: #dc2626; }
  .pill.pending { background: #ca8a0433; color: #ca8a04; }
  .pill.approved { background: #16a34a33; color: #16a34a; }
  .pill.rejected { background: #dc262633; color: #dc2626; }
  .pill.findings { background: #ea580c33; color: #ea580c; }
  .pill.clean { background: #6b728033; color: #6b7280; }
  textarea { width: 100%; box-sizing: border-box; font-family: inherit; font-size: 0.85rem; margin: 6px 0; }
  button { padding: 6px 14px; border-radius: 6px; border: 1px solid #8884; cursor: pointer; font-weight: 600; margin-right: 6px; }
  button.approve { background: #16a34a; color: white; border-color: #16a34a; }
  button.reject { background: #dc2626; color: white; border-color: #dc2626; }
  .reviewed-by { font-size: 0.78rem; opacity: 0.7; margin-top: 4px; }
  .filters { display: flex; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; }
  .filters input, .filters select { padding: 6px; border-radius: 6px; border: 1px solid #8884; }
  .progress-track { background: #8882; border-radius: 999px; height: 8px; overflow: hidden; margin-top: 6px; }
  .progress-fill { background: #16a34a; height: 100%; }
</style>
</head>
<body>
<h1>Cybersecurity faculty acceptance — CYB-001..060</h1>
<div class="summary" id="summary">Loading…</div>
<div id="progressWrap" class="progress-track"><div id="progressFill" class="progress-fill" style="width:0%"></div></div>
<div class="filters">
  <input id="searchBox" placeholder="Search by lab number, id or title (e.g. 017, CYB-017)" style="flex:2;">
  <select id="difficultyFilter"><option value="">All difficulties</option><option>beginner</option><option>intermediate</option><option>advanced</option></select>
  <select id="statusFilter"><option value="">All faculty statuses</option><option>Pending Review</option><option>Approved</option><option>Rejected</option></select>
  <label style="display:flex;align-items:center;gap:4px;font-size:0.85rem;"><input type="checkbox" id="missingOnly"> Findings only</label>
</div>
<input id="reviewerName" placeholder="Your name (required to Approve/Reject)" style="width:100%;box-sizing:border-box;padding:6px;margin-bottom:12px;">
<div id="labs">Loading…</div>
<script>
let ALL_LABS = [];

function render() {
  const search = document.getElementById('searchBox').value.trim().toLowerCase();
  const difficulty = document.getElementById('difficultyFilter').value;
  const status = document.getElementById('statusFilter').value;
  const missingOnly = document.getElementById('missingOnly').checked;

  const labs = ALL_LABS.filter((l) => {
    if (difficulty && l.difficulty !== difficulty) return false;
    if (status && l.reviewStatus !== status) return false;
    if (missingOnly && l.qualityClassification === 'READY FOR INSTRUCTOR REVIEW') return false;
    if (search) {
      const hay = (l.dir + ' ' + l.id + ' ' + l.title).toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const counts = {};
  for (const l of ALL_LABS) counts[l.reviewStatus] = (counts[l.reviewStatus]||0)+1;
  const decided = (counts['Approved']||0) + (counts['Rejected']||0);
  const pct = ALL_LABS.length ? Math.round((decided / ALL_LABS.length) * 100) : 0;
  document.getElementById('progressFill').style.width = pct + '%';
  document.getElementById('summary').textContent =
    \`Total: \${ALL_LABS.length} — Approved: \${counts['Approved']||0} — Rejected: \${counts['Rejected']||0} — Pending: \${counts['Pending Review']||0} — Progress: \${pct}% — Showing: \${labs.length}\`;

  document.getElementById('labs').innerHTML = labs.map((l) => \`
    <div class="lab" data-dir="\${l.dir}">
      <h2>\${l.id} — \${l.title}</h2>
      <div class="meta">
        <span class="pill \${l.executionResult === 'passed' ? 'pass' : (l.executionResult === 'failed' ? 'fail' : 'pending')}">
          Execution: \${l.executionResult}
        </span>
        <span class="pill \${l.reviewStatus === 'Approved' ? 'approved' : (l.reviewStatus === 'Rejected' ? 'rejected' : 'pending')}">
          Faculty: \${l.reviewStatus}
        </span>
        \${l.instructorReviewRequired ? '<span class="pill pending">Instructor sign-off required</span>' : ''}
        <span class="pill \${l.qualityClassification === 'READY FOR INSTRUCTOR REVIEW' ? 'clean' : 'findings'}">
          Automated check: \${l.qualityClassification}\${l.qualityFindings.length ? ' (' + l.qualityFindings.length + ')' : ''}
        </span>
        · difficulty: \${l.difficulty} · grading: \${l.gradingMode}
      </div>
      \${l.qualityFindings.length ? '<details><summary>Automated findings (read-only, from cyber-faculty-quality-checks.mjs)</summary><ul>' + l.qualityFindings.map(f=>'<li>['+f.severity+'] '+f.message+'</li>').join('') + '</ul></details>' : ''}
      <details><summary>Learning objectives</summary><ul>\${(l.objectives||[]).map(o=>'<li>'+o+'</li>').join('')}</ul></details>
      <details><summary>Story / scenario</summary><pre>\${l.story}</pre></details>
      <details><summary>Student instructions</summary><pre>\${l.instructions}</pre></details>
      <details><summary>Grading criteria (\${l.requirements.length} checks)</summary><ul>\${l.requirements.map(r=>'<li>'+r+'</li>').join('')}</ul></details>
      <details><summary>Expected solution (mechanical, derived from this lab's own public grading spec)</summary>
        <pre>\${l.expectedSolution || l.solverNote || '(none)'}</pre>
      </details>
      <details><summary>Actual execution test result</summary>
        <pre>\${l.executionResult}\${l.executionEvidence ? ' — ' + l.executionEvidence : ''}</pre>
      </details>
      \${l.reviewer ? '<div class="reviewed-by">Last reviewed by ' + l.reviewer + (l.comment ? ': "' + l.comment + '"' : '') + '</div>' : ''}
      <textarea rows="2" placeholder="Instructor comment (optional)" id="comment-\${l.dir}"></textarea>
      <button class="approve" onclick="review('\${l.dir}','Approved')">Approve</button>
      <button class="reject" onclick="review('\${l.dir}','Rejected')">Reject</button>
    </div>
  \`).join('');
}

async function review(dir, status) {
  const reviewer = document.getElementById('reviewerName').value.trim();
  if (!reviewer) { alert('Enter your name before approving or rejecting a lab.'); return; }
  const comment = document.getElementById('comment-' + dir).value;
  const res = await fetch('/api/review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dir, status, reviewer, comment }),
  });
  if (!res.ok) { alert('Failed: ' + (await res.text())); return; }
  load();
}

async function load() {
  ALL_LABS = await (await fetch('/api/labs')).json();
  render();
}

for (const id of ['searchBox', 'difficultyFilter', 'statusFilter', 'missingOnly']) {
  document.getElementById(id).addEventListener('input', render);
}

load();
</script>
</body>
</html>`;

const server = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(PAGE);
    return;
  }
  if (req.method === 'GET' && req.url === '/api/labs') {
    getLabs()
      .then((labs) => sendJson(res, 200, labs))
      .catch((e) => sendJson(res, 500, { error: String(e) }));
    return;
  }
  if (req.method === 'POST' && req.url === '/api/review') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let payload;
      try {
        payload = JSON.parse(body);
      } catch {
        res.writeHead(400);
        res.end('invalid json');
        return;
      }
      const { dir, status, reviewer, comment } = payload;
      if (!dir || !['Approved', 'Rejected', 'Pending Review'].includes(status) || !reviewer) {
        res.writeHead(400);
        res.end('missing dir/status/reviewer');
        return;
      }
      // Delegate the actual write to the CLI — same code path, same file,
      // guaranteed consistency, and the only place that can set "Approved".
      const args = [CLI, 'review', dir, status, reviewer];
      if (comment) args.push(comment);
      const r = spawnSync('node', args, { cwd: __dirname, env: { ...process.env, CYBER_LAB_ACCEPTANCE_DIR: ACCEPTANCE_DIR } });
      if (r.status !== 0) {
        res.writeHead(500);
        res.end(r.stderr?.toString() || 'review failed');
        return;
      }
      sendJson(res, 200, { ok: true });
    });
    return;
  }
  res.writeHead(404);
  res.end('not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Faculty dashboard: http://127.0.0.1:${PORT}`);
});

import { classroomTemplates } from '../lib/classroomTemplates';
import { assignmentMetrics, classroomReport } from '../lib/assignmentMetrics';
import { useState, useEffect, useRef, type FormEvent } from 'react';
import { API_URL, request } from '../lib/api';
import { previewLink } from '../lib/localPreview';
import { downloadRoster } from '../lib/assignmentCsv';
import { date, instant, local, zones } from '../lib/assignmentTime';
import { hrefFor } from '../lib/router';
import './assignments.css';

type Group = { id: string; name: string; members: string[]; archived: boolean };
type Work = {
  student: string;
  batches?: string[];
  started?: number;
  version: number;
  attempts: number;
  submitted?: number;
  lastActivity?: number;
  status: string;
  due: number;
  available: boolean;
  eligible: boolean;
  overdue: boolean;
  complete: boolean;
  pending: boolean;
  score?: number;
  passed: string[];
  links: string[];
  history: {
    kind: string; time: number; text: string; score?: number; reason?: string; passed?: string[];
    technical?: { lab: string; checks: number; citations?: 'match' | 'missing' | 'review' }[];
  }[];
};
type Task = {
  optional?: boolean;
  zone?: string;
  id: string;
  title: string;
  instructions: string;
  labs: string[];
  mode: string;
  pass: number;
  limit: number;
  late: boolean;
  prior: boolean;
  due: number;
  opens: number;
  groups: string[];
  students: string[];
  published: boolean;
  archived: boolean;
  work: Work[];
};
type Data = {
  staff: boolean;
  cyberMaterials?: boolean;
  students: { id: string; name: string; active: boolean }[];
  groups: Group[];
  tasks: Task[];
  revision: number;
  labs: {
    id: string;
    title: string;
    track: string;
    topic?: string;
    grading?: string;
    gradingMode?: 'automatic' | 'hybrid' | 'instructor_review';
    auto: boolean;
  }[];
  now: number;
};
type Command = Record<string, unknown>;
const endpoint = '/api/assignments';
function instructorOnly(lab: Data['labs'][number]) {
  return lab.gradingMode === 'instructor_review' || lab.grading === 'Instructor';
}
const percent = (a: number, b: number) => (b ? Math.floor((a * 100) / b) + '%' : '—');
const statuses = [
  'Assigned',
  'Upcoming',
  'In Progress',
  'Submitted',
  'Completed',
  'Overdue',
  'Needs Revision',
  'Graded',
];
function Picker({
  label,
  items,
  selected = [],
  onSelection,
}: {
  label: string;
  items: { id: string; name: string; track?: string }[];
  selected?: string[];
  onSelection?: (selected: string[]) => void;
}) {
  const [q, set] = useState('');
  const [track, setTrack] = useState('');
  const [picks, choose] = useState(() => new Set(selected));
  const tracks = [...new Set(items.flatMap((x) => (x.track ? [x.track] : [])))].sort();
  const inTrack = items.filter((x) => x.track === track);
  function toggle(ids: string[], on: boolean) {
    const next = new Set(picks);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    choose(next);
    onSelection?.([...next]);
  }
  return (
    <fieldset>
      <legend>
        {label} · {picks.size} selected
      </legend>
      {!!tracks.length && (
        <>
          <label>
            Lab track
            <select value={track} onChange={(e) => setTrack(e.target.value)}>
              <option value="">All tracks</option>
              {tracks.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          {track && (
            <>
              <button
                type="button"
                onClick={() =>
                  toggle(
                    inTrack.map((x) => x.id),
                    true,
                  )
                }
              >
                Select all {inTrack.length} in {track}
              </button>
              <button
                type="button"
                onClick={() =>
                  toggle(
                    inTrack.map((x) => x.id),
                    false,
                  )
                }
              >
                Clear track
              </button>
            </>
          )}
        </>
      )}
      <input
        type="search"
        aria-label={'Search ' + label}
        placeholder={tracks.length ? 'Search by lab name or ID' : 'Search'}
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      <div className="choices">
        {items.map((x) => (
          <label
            key={x.id}
            hidden={(!!track && track !== x.track) || !x.name.toLowerCase().includes(q.trim().toLowerCase())}
          >
            <input
              type="checkbox"
              name={label}
              value={x.id}
              checked={picks.has(x.id)}
              onChange={(e) => toggle([x.id], e.target.checked)}
            />
            {x.name}
          </label>
        ))}
        {!items.length && 'No options available.'}
      </div>
    </fieldset>
  );
}
function Editor({
  data,
  task,
  send,
  cancel,
}: {
  data: Data;
  task: Partial<Task>;
  send: (c: Command) => void;
  cancel: () => void;
}) {
  const [error, set] = useState('');
  const [zone, setZone] = useState(task.zone ?? 'America/Chicago');
  const [selected, setSelected] = useState(task.labs ?? []);
  const [mode, setMode] = useState(task.mode ?? '');
  const labs = data.labs.filter((lab) => selected.includes(lab.id));
  const requiresInstructor = labs.some(instructorOnly);
  const allowsAutomatic = labs.length > 0 && labs.every((lab) => lab.auto);
  const recommended = requiresInstructor ? 'Instructor'
    : allowsAutomatic && labs.some((lab) => lab.track === 'cybersecurity') ? 'Automatic'
    : 'Hybrid';
  const invalidMode = (mode === 'Hybrid' && requiresInstructor) || (mode === 'Automatic' && !allowsAutomatic);
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (invalidMode) {
      set('Choose an available grading mode for the selected labs.');
      return;
    }
    const f = new FormData(e.currentTarget);
    try {
      send({
        action: 'save',
        id: task.id,
        title: f.get('Title'),
        instructions: f.get('Instructions'),
        mode: mode || undefined,
        pass: Number(f.get('Pass')),
        limit: Number(f.get('Limit')),
        late: f.has('late'),
        prior: f.has('prior'),
        zone,
        optional: f.has('optional'),
        opens: instant(String(f.get('Release')), zone),
        due: instant(String(f.get('Deadline')), zone),
        labs: f.getAll('Labs'),
        groups: f.getAll('Batches'),
        students: f.getAll('Students'),
      });
    } catch (err) {
      set(String(err));
    }
  }
  return (
    <form onSubmit={save}>
      <h2>{task.id ? 'Edit draft' : 'New assignment'}</h2>
      <label>
        Assignment title
        <input required maxLength={140} name="Title" defaultValue={task.title} />
      </label>
      <label>
        Instructions
        <textarea maxLength={4000} name="Instructions" defaultValue={task.instructions} />
      </label>
      <div className="ag">
        <label>
          Time zone
          <select value={zone} onChange={(e) => setZone(e.target.value)}>
            {zones.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" name="optional" defaultChecked={task.optional} />
          Optional practice (default is mandatory)
        </label>
        <label>
          Release · {zone} (blank for immediate)
          <input
            type="datetime-local"
            name="Release"
            defaultValue={task.opens ? local(task.opens, zone) : ''}
          />
        </label>
        <label>
          Deadline · {zone}
          <input
            required
            type="datetime-local"
            name="Deadline"
            defaultValue={task.due ? local(task.due, zone) : ''}
          />
        </label>
        <label>
          Grading
          <select name="Mode" value={mode} onChange={(e) => { setMode(e.target.value); set(''); }}>
            <option value="">Recommended ({recommended})</option>
            <option disabled={requiresInstructor}>Hybrid</option>
            <option disabled={!allowsAutomatic}>Automatic</option>
            <option>Instructor</option>
          </select>
          {invalidMode && <span>Choose an available mode for these labs.</span>}
        </label>
        <label>
          Passing score (%)
          <input type="number" required name="Pass" min="1" max="100" defaultValue={task.pass ?? 80} />
        </label>
        <label>
          Submission limit (0 for unlimited)
          <input required type="number" min="0" max="1000" name="Limit" defaultValue={task.limit ?? 0} />
        </label>
      </div>
      <label>
        <input type="checkbox" name="late" defaultChecked={task.late} />
        Allow late submissions
      </label>
      <label>
        <input type="checkbox" name="prior" defaultChecked={task.prior} />
        Count previous passes
      </label>
      <div className="ag">
        <Picker
          label="Labs"
          items={data.labs.map((l) => ({
            id: l.id,
            track: l.track,
            name: [
              l.track,
              l.id,
              l.title,
              l.auto
                ? 'Auto eligible'
                : instructorOnly(l)
                  ? 'Worksheet · instructor review'
                  : 'Partial checks · review required',
            ].join(' · '),
          }))}
          selected={task.labs}
          onSelection={setSelected}
        />
        <Picker label="Batches" items={data.groups.filter((g) => !g.archived)} selected={task.groups} />
        <Picker label="Students" items={data.students} selected={task.students} />
      </div>
      {error && <p role="alert">{error}</p>}
      <button>Save draft</button>{' '}
      <button type="button" onClick={cancel}>
        Cancel
      </button>
    </form>
  );
}
function Groups({ data, send, group }: { data: Data; send: (c: Command) => void; group?: string }) {
  const [active, filter] = useState('All');
  const [q, search] = useState('');
  const [matches, setMatches] = useState<string[]>();
  const [lookup, setLookup] = useState('');
  const searchId = useRef(0);
  async function findEmail(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const id = ++searchId.current;
    const email = new FormData(e.currentTarget).get('email');
    setMatches([]);
    setLookup('Searching…');
    try {
      const result = await request<{ ids: string[] }>(endpoint + '/students/search', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      if (id !== searchId.current) return;
      setMatches(result.ids);
      setLookup(
        result.ids.length
          ? 'Matches: ' +
              data.students
                .filter((s) => result.ids.includes(s.id))
                .map((s) => s.name)
                .join(', ')
          : 'No matching student.',
      );
    } catch {
      if (id === searchId.current) setLookup('Search failed. Check your access and try again.');
    }
  }
  return (
    <>
      <h2>Batches</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send({ action: 'group', name: new FormData(e.currentTarget).get('name'), members: [] });
        }}
      >
        <label>
          Batch name
          <input name="name" required />
        </label>
        <button>Create batch</button>
      </form>
      <label>
        Find students
        <input type="search" value={q} onChange={(e) => search(e.target.value)} />
      </label>
      <form
        onSubmit={findEmail}
        onReset={() => {
          searchId.current++;
          setMatches(undefined);
          setLookup('');
        }}
      >
        <label>
          Registered student email
          <input
            type="email"
            name="email"
            required
            maxLength={254}
            autoComplete="off"
            onChange={() => {
              searchId.current++;
              setMatches(undefined);
              setLookup('');
            }}
          />
        </label>
        <button>Search by email</button>
        <button type="reset">Clear email filter</button>
        <p role="status">{lookup}</p>
      </form>
      <label>
        Activity (account update within 30 days)
        <select value={active} onChange={(e) => filter(e.target.value)}>
          <option>All</option>
          <option>Active</option>
          <option>Inactive</option>
        </select>
      </label>
      {data.groups
        .slice()
        .sort((a, b) => Number(b.id === group) - Number(a.id === group))
        .map((g) => (
          <details key={g.id} open={group === g.id}>
            <summary>
              {g.name} · {g.members.length} students {g.archived && '· Archived'}
            </summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const members = f.getAll('member');
                if (
                  g.members.some((m) => !members.includes(m)) &&
                  !confirm('Remove unchecked students from this batch?')
                )
                  return;
                send({ action: 'group', id: g.id, name: f.get('name'), members });
              }}
            >
              <label>
                Rename batch
                <input name="name" disabled={g.archived} defaultValue={g.name} />
              </label>
              {data.students.map((s) => (
                <label
                  hidden={
                    (matches !== undefined && !matches.includes(s.id)) ||
                    !s.name.toLowerCase().includes(q.toLowerCase()) ||
                    (active !== 'All' && s.active !== (active === 'Active'))
                  }
                  key={s.id}
                >
                  <input
                    type="checkbox"
                    name="member"
                    disabled={g.archived}
                    value={s.id}
                    defaultChecked={g.members.includes(s.id)}
                  />
                  {s.name} · {s.active ? 'Active' : 'Inactive'}
                </label>
              ))}
              {!g.archived && (
                <>
                  <button>Save membership</button>{' '}
                  <button
                    type="button"
                    onClick={() =>
                      confirm('Archive batch? Existing assignments will remain.') &&
                      send({ action: 'archiveGroup', id: g.id })
                    }
                  >
                    Archive batch
                  </button>
                </>
              )}
            </form>
          </details>
        ))}
    </>
  );
}

function History({ w }: { w: Work }) {
  // Open by default, and newest first, when the latest event is a revision
  // request: that is exactly the moment a student needs to see *why* before
  // they retry, not scroll past every earlier attempt to find it.
  const latest = w.history[w.history.length - 1];
  const needsAttention = latest?.kind === 'revision';
  return (
    <details open={needsAttention}>
      <summary>View results & feedback · {w.history.length} events</summary>
      {w.history.length === 0 && 'No submissions yet.'}
      {[...w.history]
        .map((h, i) => ({ h, i }))
        .reverse()
        .map(({ h, i }) => (
          <p key={i}>
            <strong>
              {h.kind} · {date(h.time)}
            </strong>{' '}
            {h.score !== undefined && h.score + '%'} {h.passed?.join(', ')}
            <br />
            {h.text} {h.reason}
          </p>
        ))}
    </details>
  );
}
function Review({ t, w, send }: { t: Task; w: Work; send: (c: Command) => void }) {
  const [error, set] = useState('');
  const cyber = t.labs.some((id) => id.startsWith('CYB-'));
  const submitted = w.history.findLast((e) => e.kind === 'submit');
  const incomplete = cyber && !t.labs.every((id) => submitted?.passed?.includes(id));
  const decision = w.history.findLast((e) => ['submit', 'revision', 'approve'].includes(e.kind));
  const canOverride = !cyber || t.mode === 'Automatic' || decision?.kind === 'approve';
  return (
    <>
      {w.pending && cyber && (
        <p>
          {incomplete
            ? 'Technical evidence is missing from this submission. Request a revision.'
            : 'Technical checks passed. Review the evidence and reasoning before approval.'}
          {t.labs.includes('CYB-005') && ' Independently confirm password lock status L.'}
          {t.labs.some(id => /^CYB-05[6-9]$/.test(id)) && ' Require a live defense and independent transfer.'}
          {t.labs.includes('CYB-060') && ' Review both shift reports and the oral defense.'}
        </p>
      )}
      {submitted?.technical && (
        <details>
          <summary>Verified at submission · {submitted.technical.reduce((sum, item) => sum + item.checks, 0)} checks passed</summary>
          <ul>
            {submitted.technical.map(item => (
              <li key={item.lab}>
                {item.lab} · {item.checks} checks
                {item.citations === 'match' && ' · cited IDs match the verified extract'}
                {item.citations === 'missing' && ' · check citations manually (no ID line)'}
                {item.citations === 'review' && ' · reconcile citations with the extract'}
              </li>
            ))}
          </ul>
          <p>Record IDs do not establish reasoning. Review the analysis and any required live defense.</p>
        </details>
      )}
      <History w={w} />
      {!t.archived && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
            try {
              if (action === 'extend' && !f.get('due')) throw Error('Choose a deadline.');
              if ((action === 'approve' || action === 'override') && !f.get('score'))
                throw Error('Enter a grade.');
              if (
                action === 'override' &&
                !confirm('Replace the recorded grade? This change will be audited.')
              )
                return;
              send({
                action,
                id: t.id,
                student: w.student,
                version: w.version,
                text: f.get('text'),
                score: action === 'approve' || action === 'override' ? Number(f.get('score')) : undefined,
                reason: f.get('reason'),
                due: action === 'extend' ? instant(String(f.get('due')), t.zone) : undefined,
              });
            } catch (err) {
              set(String(err));
            }
          }}
        >
          {w.attempts > 0 && (
            <>
              <label>
                Instructor feedback
                <textarea name="text" />
              </label>
              <label>
                Grade (%)
                <input name="score" type="number" min="0" max="100" defaultValue={w.score} />
              </label>
              {canOverride && <label>Override reason<input name="reason" /></label>}
              <button value="feedback">Send feedback</button>{' '}
              <button value="revision" title="Allow one more submission even at the attempt limit">
                Request revision
              </button>{' '}
              {w.pending && !incomplete && <button value="approve">Approve completion</button>}{' '}
              {canOverride && <button value="override">Override grade</button>}
            </>
          )}
          <label>
            Extended deadline · {t.zone ?? 'America/Chicago'}
            <input type="datetime-local" name="due" />
          </label>
          <button value="extend">Extend deadline</button>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </>
  );
}

function Dashboard({
  data,
  send,
  edit,
}: {
  data: Data;
  send: (c: Command) => void;
  edit: (t: Partial<Task>) => void;
}) {
  const [q, search] = useState(''),
    [filter, set] = useState('All'),
    [sort, order] = useState('Recent');
  const [batchFilter, byBatch] = useState(''),
    [assignment, byAssignment] = useState('');
  const published = data.tasks.filter((t) => t.published && !t.archived);
  const allRows = published.flatMap((t) =>
    t.work.map((w) => ({
      w,
      t,
      name: data.students.find((s) => s.id === w.student)?.name ?? 'Former student',
      batch: w.batches?.join(', ') || 'Individual',
    })),
  );
  const batches = [...new Set(allRows.flatMap((r) => r.w.batches ?? []))].sort();
  const rows = allRows
    .filter(
      (r) => (!batchFilter || r.w.batches?.includes(batchFilter)) && (!assignment || r.t.id === assignment),
    )
    .filter(
      (r) =>
        [r.name, r.batch, r.t.title].join(' ').toLowerCase().includes(q.toLowerCase()) &&
        (filter === 'All' ||
          r.w.status === filter ||
          (filter === 'Overdue' && r.w.overdue) ||
          (filter === 'Missing' && r.w.overdue && !r.w.attempts)),
    );
  const { people, records, done, average, grade, graded } = assignmentMetrics(rows);
  const report = classroomReport(rows, data.labs, data.now);
  const breakdown = new Map<string, { passed: number; total: number }>();
  for (const { w, t } of rows)
    for (const id of t.labs) {
      const counts = breakdown.get(id) ?? { passed: 0, total: 0 };
      counts.total++;
      if (w.passed.includes(id)) counts.passed++;
      breakdown.set(id, counts);
    }
  const misses = new Map<string, number>();
  for (const { w, t } of rows)
    for (const h of w.history)
      if (h.passed)
        for (const id of t.labs) if (!h.passed.includes(id)) misses.set(id, (misses.get(id) ?? 0) + 1);
  const visible = rows.sort((a, b) =>
    sort === 'Last activity'
      ? (b.w.lastActivity ?? 0) - (a.w.lastActivity ?? 0)
      : sort === 'Recent'
        ? (b.w.submitted ?? 0) - (a.w.submitted ?? 0)
        : sort === 'Name'
          ? a.name.localeCompare(b.name)
          : sort === 'Deadline'
            ? a.w.due - b.w.due
            : (a.w.score ?? -1) - (b.w.score ?? -1),
  );
  return (
    <>
      <h2>Student progress</h2>
      <div className="ag">
        <label>
          Group filter
          <select value={batchFilter} onChange={(e) => byBatch(e.target.value)}>
            <option value="">All groups and individuals</option>
            {batches.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </label>
        <label>
          Assignment filter
          <select value={assignment} onChange={(e) => byAssignment(e.target.value)}>
            <option value="">All published assignments</option>
            {published.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Student, batch or assignment
          <input type="search" value={q} onChange={(e) => search(e.target.value)} />
        </label>
        <label>
          Status
          <select value={filter} onChange={(e) => set(e.target.value)}>
            {['All', 'Missing', ...statuses].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Sort by
          <select value={sort} onChange={(e) => order(e.target.value)}>
            {['Recent', 'Last activity', 'Name', 'Deadline', 'Score'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      <button
        aria-pressed={filter === 'Overdue'}
        onClick={() => set(filter === 'Overdue' ? 'All' : 'Overdue')}
      >
        Overdue students
      </button>
      <button
        onClick={() => {
          byBatch('');
          byAssignment('');
          search('');
          set('All');
        }}
      >
        Clear filters
      </button>
      <details>
        <summary>How metrics are calculated</summary>
        <p>
          Filters apply to the entire dashboard and CSV. Each published, unarchived assignment creates one
          record per recipient. A student in several assignments counts once under Unique students.
        </p>
        <p>
          Completion rate counts completed records divided by all matching records, including upcoming and
          optional work. A reviewer can award manual credit. Average lab completion averages each record’s
          fraction of required labs with recorded passes, regardless of manual credit.
        </p>
        <p>
          Average grade includes numeric grades after review or automatic grading. Pending scores are
          provisional. In progress includes started work awaiting student action. Overdue counts mandatory
          work past its deadline, including late work still accepted, excluding submitted and completed work.
          Missing means overdue with no submission. Last activity includes assignment start, recorded lab
          passes after release and submissions.
        </p>
      </details>
      <div className="ag">
        {Object.entries({
          'Unique students': people,
          'Student assignments': records,
          'Completed records': done,
          'In progress': rows.filter(({ w }) => !w.complete && !w.pending && !w.overdue && !!w.started)
            .length,
          'Not started': rows.filter(({ w }) => !w.started && !w.overdue).length,
          'Awaiting review': rows.filter(({ w }) => w.pending).length,
          'Average lab completion': average,
          Incomplete: rows.length - done,
          Missing: rows.filter((r) => r.w.overdue && !r.w.attempts).length,
          Overdue: rows.filter((r) => r.w.overdue).length,
          ['Average grade · ' + graded + ' graded']: grade,
          'Completion rate': percent(done, rows.length),
        }).map(([k, v]) => (
          <section key={k}>
            {k}
            <h2>{v}</h2>
          </section>
        ))}
      </div>
      <p>
        Needs assistance ·{' '}
        {rows
          .filter(({ w }) => w.overdue || !w.eligible || (!w.complete && !w.pending && w.attempts > 0))
          .map((r) => r.name)
          .join(', ') || 'None flagged'}
      </p>
      <p>
        Most frequently unverified labs at submission ·{' '}
        {[...misses]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([id, n]) => id + ' (' + n + ')')
          .join(', ') || 'No data'}
      </p>
      <details>
        <summary>Group progress and weekly activity</summary>
        <h3>Group completion</h3>
        <p>
          Completed records divided by assignments to each batch at publication. A shared assignment counts
          once per batch.
        </p>
        {report.groups.map(([name, g]) => (
          <p key={name}>
            {name} · {g.done}/{g.total} completed · {percent(g.done, g.total)}
          </p>
        ))}
        {!report.groups.length && <p>No matching batch assignments.</p>}
        <h3>Topics needing practice</h3>
        <p>
          Missing passes on the latest submission, ranked by share of required labs. A missing pass may mean
          the lab was never attempted.
        </p>
        {report.gaps.slice(0, 5).map(([topic, g]) => (
          <p key={topic}>
            {topic} · {g.missing}/{g.total} missing · {percent(g.missing, g.total)}
          </p>
        ))}
        {!report.gaps.length && <p>No missing passes recorded on submissions.</p>}
        <h3>Weekly activity</h3>
        <p>
          Weeks start Monday UTC. Counts include repeat submissions and instructor decisions for the current
          filters.
        </p>
        {report.weeks.map((w) => (
          <p key={w.week}>
            {w.week} · Students {w.learners} · Submissions {w.submissions} · Revisions {w.revisions} ·
            Instructor approvals {w.approvals}
          </p>
        ))}
        {!report.weeks.length && <p>No submissions or decisions yet.</p>}
      </details>
      <details>
        <summary>Lab completion breakdown</summary>
        {[...breakdown].map(([id, c]) => (
          <p key={id}>
            {id} · {c.passed}/{c.total} · {percent(c.passed, c.total)} recorded passes
          </p>
        ))}
      </details>
      <button
        disabled={!visible.length}
        onClick={() =>
          downloadRoster([
            [
              'Student',
              'Batch',
              'Assignment',
              'Requirement',
              'Status',
              'Due UTC',
              'Lab completion',
              'Recorded score',
              'Provisional score',
              'Submissions',
              'Last activity (UTC)',
            ],
            ...visible.map(({ name, batch, t, w }) => [
              name,
              batch,
              t.title,
              t.optional ? 'Optional' : 'Mandatory',
              w.overdue ? 'Overdue' : w.status,
              new Date(w.due).toISOString(),
              percent(w.passed.length, t.labs.length),
              w.pending ? '' : (w.score ?? ''),
              w.pending ? (w.score ?? '') : '',
              w.attempts,
              w.lastActivity ? new Date(w.lastActivity).toISOString() : '',
            ]),
          ])
        }
      >
        Export filtered CSV
      </button>
      {!visible.length && <p>No matching assignments.</p>}
      {visible.length > 0 && (
        <div className="scroll" tabIndex={0} aria-label="Student progress">
          <table className="roster">
            <thead>
              <tr>
                {[
                  'Student',
                  'Batch',
                  'Assignment',
                  'Required labs',
                  'Recorded passes',
                  'Score',
                  'Attempts',
                  'Last submitted',
                  'Last activity',
                  'Due',
                  'Status',
                ].map((x) => (
                  <th scope="col" key={x}>
                    {x}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map(({ w, t, name, batch }) => (
                <tr key={t.id + w.student}>
                  <th scope="row">{name}</th>
                  <td>{batch}</td>
                  <td>{t.title}</td>
                  <td>
                    <details>
                      <summary>{t.labs.length} labs</summary>
                      {t.labs.join(', ')}
                    </details>
                  </td>
                  <td>
                    <progress
                      aria-label={'Lab completion for ' + name}
                      value={w.passed.length}
                      max={t.labs.length}
                    />{' '}
                    {w.passed.length}/{t.labs.length} · {percent(w.passed.length, t.labs.length)}
                    {w.passed.length > 0 && <div>{w.passed.join(', ')}</div>}
                  </td>
                  <td>
                    {w.score === undefined ? '—' : w.score + '%'} {w.pending && 'Pending'}
                  </td>
                  <td>{w.attempts}</td>
                  <td>{w.submitted ? date(w.submitted) : '—'}</td>
                  <td>{w.lastActivity ? date(w.lastActivity) : '—'}</td>
                  <td>{date(w.due, t.zone)}</td>
                  <td>
                    <strong className="assignment-status" data-status={w.overdue ? 'Overdue' : w.status}>
                      {w.status}
                    </strong>{' '}
                    {w.overdue && w.status !== 'Overdue' && 'Overdue'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2>Individual review</h2>
      {visible.map(({ w, t, name, batch }) => (
        <details key={t.id + w.student}>
          <summary>
            {name} · {batch} · {t.title} · {w.status}
          </summary>
          <p>
            {t.mode} · Pass at {t.pass}% · Due {date(w.due, t.zone)}
          </p>
          <p>Recorded passes · {w.passed.join(', ') || 'None'}</p>
          {!w.eligible && <p>Lab access required</p>}
          <Review key={w.version} t={t} w={w} send={send} />
          <button onClick={() => edit({ students: [w.student], labs: t.labs })}>
            Assign additional practice
          </button>
        </details>
      ))}
    </>
  );
}

export type AssignmentNotice = { id: string; assignmentId: string; kind: string; text: string; time: number };
export interface NotificationChannel {
  deliver(notice: AssignmentNotice): Promise<void>;
}
export function notifications(data: Data) {
  const items = new Map<string, AssignmentNotice>();
  for (const t of data.tasks) {
    const w = t.work[0];
    if (!w || t.archived) continue;
    const add = (kind: string, text: string, time: number) => {
      const id = t.id + ':' + kind;
      items.set(id, { id, assignmentId: t.id, kind, text: t.title + ' · ' + text, time });
    };
    add('assigned', t.opens > data.now ? 'Scheduled' : 'Assigned', t.opens);
    if (w.overdue) add('overdue', 'Overdue', w.due);
    else if (w.available && w.due - data.now <= 86400000) add('due', 'Due within 24 hours', data.now);
    if (w.complete) add('done', 'Completed', w.history.findLast((e) => e.kind !== 'submit')?.time ?? w.due);
    w.history.forEach((e, i) => {
      if (e.kind !== 'submit')
        add(
          e.kind + ':' + i,
          (e.kind === 'revision' ? 'Revision requested' : 'Instructor feedback') +
            ' · ' +
            date(e.time) +
            ' ' +
            e.text,
          e.time,
        );
    });
  }
  // Newest first — a student should not have to scroll past weeks-old
  // "Assigned" notices to find the revision request that was just posted.
  return [...items.values()].sort((a, b) => b.time - a.time);
}
function Student({ data, send }: { data: Data; send: (c: Command) => void }) {
  const [filter, set] = useState('All');
  const items = notifications(data);
  const remaining = data.tasks.filter(
    (t) => !t.archived && t.work[0] && !t.work[0].complete && !t.work[0].pending,
  );
  const next = remaining
    .filter((t) => t.work[0]!.due >= data.now)
    .sort((a, b) => a.work[0]!.due - b.work[0]!.due);
  const completed = data.tasks.filter((t) => t.work[0]?.complete).length;
  const tasks = data.tasks
    .filter(
      (t) =>
        filter === 'All' ||
        (filter === 'Remaining' && remaining.includes(t)) ||
        t.work[0]?.status === filter ||
        (filter === 'Overdue' && t.work[0]?.overdue),
    )
    // New/open assignments first, completed ones last — otherwise a just-created
    // assignment can land below work that is already done, with nothing telling
    // the student it needs attention.
    .sort((a, b) => {
      const doneA = a.work[0]?.complete ? 1 : 0;
      const doneB = b.work[0]?.complete ? 1 : 0;
      if (doneA !== doneB) return doneA - doneB;
      return (a.work[0]?.due ?? 0) - (b.work[0]?.due ?? 0);
    });
  return (
    <>
      <section>
        <h2>Homework overview</h2>
        <p>
          Remaining · {remaining.length} | Completed · {completed} | Awaiting review ·{' '}
          {data.tasks.filter((t) => !t.archived && t.work[0]?.pending).length}
        </p>
        <h3>Upcoming deadlines</h3>
        {next.slice(0, 3).map((t) => (
          <p key={t.id}>
            {t.title} · {date(t.work[0]!.due, t.zone)} · {t.optional ? 'Optional' : 'Mandatory'}
          </p>
        ))}
        {!next.length && <p>No upcoming deadlines.</p>}
      </section>
      <details>
        <summary>Notifications · {items.length}</summary>
        {items.map(({ id, text }) => (
          <p key={id}>{text}</p>
        ))}
      </details>
      <label>
        Status
        <select value={filter} onChange={(e) => set(e.target.value)}>
          {['All', 'Remaining', ...statuses].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      {!tasks.length && <p>No assignments here yet.</p>}
      {tasks.map((t) => {
        const w = t.work[0]!;
        const cmd = { id: t.id, version: w.version };
        const mins = Math.ceil((w.due - data.now) / 60000);
        return (
          <section key={t.id}>
            <strong className="assignment-status" data-status={w.overdue ? 'Overdue' : w.status}>
              {t.archived ? 'Archived' : w.status} {w.overdue && w.status !== 'Overdue' && '· Overdue'}
            </strong>
            <h2>{t.title}</h2>
            <p>
              {t.optional ? 'Optional' : 'Mandatory'} · {t.zone ?? 'America/Chicago'}
            </p>
            <p>{t.instructions}</p>
            {t.mode !== 'Automatic' && t.labs.some((id) => id.startsWith('CYB-')) && (
              <p>Technical passes require separate instructor approval. Save your evidence before ending each lab.</p>
            )}
            <p>
              Assigned {date(t.opens, t.zone)} · Due {date(w.due, t.zone)}
              {!w.complete && (
                <>
                  {' '}· {mins > 0 ? Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm left' : 'Deadline reached'}
                </>
              )}
            </p>
            {t.optional && w.due < data.now && !t.late && !w.complete && <p>Optional practice closed.</p>}
            {!w.available &&
              !w.complete &&
              !w.pending &&
              !t.archived &&
              t.limit > 0 &&
              w.attempts >= t.limit && <p>Submission limit reached. Ask your instructor for review.</p>}
            <p>
              {t.mode} · Pass at {t.pass}% · {w.attempts} / {t.limit || 'unlimited'} submissions ·{' '}
              {w.pending && t.mode === 'Hybrid' ? 'Provisional score' : 'Score'}{' '}
              {w.pending && t.mode === 'Instructor' ? 'Pending' : w.score === undefined ? '—' : w.score + '%'}{' '}
              {t.late && '· Late submissions accepted'}
            </p>
            <progress aria-label="Recorded passes" max={t.labs.length} value={w.passed.length} />{' '}
            {percent(w.passed.length, t.labs.length)} with recorded passes
            {w.available && t.labs.some(id => id.startsWith('CYB-') && !w.passed.includes(id)) && (
              <p>Only checks verified for this assignment count. If an older lab shows completed in Progress
                but required here, start a new session and verify the current requirements before submitting.</p>
            )}
            {t.labs.map((l) => {
              const lab = data.labs.find((entry) => entry.id === l);
              return <p key={l}>
                {w.passed.includes(l) ? 'Check passed' : 'Required'} · {l}{' '}
                {lab?.title}
                {t.mode !== 'Automatic' && ' · Instructor review required'}{' '}
                {w.eligible && <a href={hrefFor({ name: 'lab', labId: l })}>Lab details</a>}{' '}
                {w.available &&
                  w.started &&
                  (w.links.includes(l) ? (
                    <a href={hrefFor({ name: 'lab', labId: l })}>Open lab</a>
                  ) : (
                    '· Lab runtime unavailable'
                  ))}
              </p>;
            })}
            {!w.eligible ? (
              <p>Contact your instructor about missing lab access.</p>
            ) : (
              w.available &&
              (!w.started ? (
                <button onClick={() => send({ ...cmd, action: 'start' })}>Start assignment</button>
              ) : (
                <details open={!w.attempts || w.history[w.history.length - 1]?.kind === 'revision'}>
                  <summary>{w.attempts ? 'Retry' : 'Continue assignment'}</summary>
                  {w.history[w.history.length - 1]?.kind === 'revision' && (
                    <p>Your instructor asked for a revision — see "View results & feedback" above before you resubmit.</p>
                  )}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (confirm('Submit this attempt with the current lab results?'))
                        send({ ...cmd, action: 'submit', text: new FormData(e.currentTarget).get('text') });
                    }}
                  >
                    <label>
                      Submission notes
                      {t.labs.some(id => /^CYB-0[2-5]\d$/.test(id) && id !== 'CYB-020') && (
                        <span> · For CYB-021 through CYB-059 add one line per lab with the selected record IDs
                          (format CYB-NNN: ID1,ID2). Explain your evidence, alternative and next action separately.</span>
                      )}
                      <textarea name="text" maxLength={4000} />
                    </label>
                    <button>{t.mode === 'Automatic' ? 'Submit for grading' : 'Submit for review'}</button>
                  </form>
                </details>
              ))
            )}
            <History w={w} />
          </section>
        );
      })}
    </>
  );
}
export default function Assignments() {
  const [group, setGroup] = useState<string>();
  const [data, update] = useState<Data>(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [tab, select] = useState('Overview'),
    [task, edit] = useState<Partial<Task>>(),
    [message, notice] = useState('');
  useEffect(() => {
    if (data) document.title = (data.staff ? 'Instructor Dashboard' : 'My Assignments') + ' · JumpToTech';
  }, [data]);
  const seq = useRef(0);
  const loading = useRef(false);
  async function load(c?: Command) {
    // A focus event, timer or repeated mount must not duplicate a pending
    // read or replace the result of an in-flight grade change.
    if (!c && loading.current) return;
    loading.current = true;
    const id = ++seq.current;
    wait(true);
    fail('');
    notice('');
    try {
      const d = await request<Data>(
        endpoint,
        c ? { method: 'POST', body: JSON.stringify({ ...c, revision: data?.revision }) } : {},
      );
      if (id !== seq.current) return;
      update(d);
      if (c) {
        edit(undefined);
        notice('Changes saved.');
      }
    } catch (e) {
      if (seq.current === id) fail(e instanceof Error ? e.message : 'Unable to load assignments.');
    } finally {
      if (seq.current === id) {
        loading.current = false;
        wait(false);
      }
    }
  }
  useEffect(() => {
    const target = previewLink('#/assignments');
    if (target !== '#/assignments') {
      location.replace(target);
      return;
    }
    document.title = 'Assignments · JumpToTech';
    void load();
  }, []);
  useEffect(() => {
    if (!data || data.staff) return;
    const resume = () => {
      if (!document.hidden && !busy) void load();
    };
    window.addEventListener('focus', resume);
    const timer = setInterval(() => {
      if (!document.hidden && !busy) void load();
    }, 15000);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', resume);
    };
  }, [data, busy]);
  const open = (t: Partial<Task>) => {
    select('Assignments');
    edit(t);
    window.scrollTo(0, 0);
  };
  return (
    <div className="page assignments">
      <h1>{data ? (data.staff ? 'Instructor Dashboard' : 'My Assignments') : 'Assignments'}</h1>
      <button disabled={busy} onClick={() => void load()}>
        Refresh
      </button>{' '}
      <span role="status">{busy ? 'Updating…' : message}</span>
      {error && <p role="alert">{error}</p>}
      {data && (
        <fieldset disabled={busy} className="body">
          {data.staff ? (
            <>
              {data.cyberMaterials && (
                <details>
                  <summary>Cybersecurity · instructor materials</summary>
                  <ul>
                    {Object.entries({ first: 'First assignment guide', guide: 'Teaching guide',
                      rubric: 'Shift rubric', debrief: 'Instructor debrief' }).map(([id, title]) => (
                      <li key={id}><a href={API_URL + '/api/admin/cyber-materials/' + id} target="_blank" rel="noreferrer">{title}</a></li>
                    ))}
                  </ul>
                </details>
              )}
              <nav aria-label="Assignment management">
                {['Overview', 'Batches', 'Assignments'].map((x) => (
                  <button
                    key={x}
                    aria-pressed={tab === x}
                    onClick={() => {
                      setGroup(undefined);
                      select(x);
                      edit(undefined);
                    }}
                  >
                    {x}
                  </button>
                ))}
              </nav>
              {tab === 'Overview' ? (
                <>
                  <div className="group-shortcuts">
                    <button className="create-task" onClick={() => open({})}>
                      Create Assignment
                    </button>
                    {data.groups
                      .filter((g) => !g.archived)
                      .map((g) => (
                        <button
                          key={g.id}
                          onClick={() => {
                            setGroup(g.id);
                            select('Batches');
                          }}
                        >
                          {g.name} · {g.members.length} {g.members.length === 1 ? 'student' : 'students'}
                        </button>
                      ))}
                  </div>
                  <Dashboard data={data} send={load} edit={open} />
                </>
              ) : tab === 'Batches' ? (
                <Groups group={group} key={data.revision} data={data} send={load} />
              ) : task ? (
                <Editor data={data} task={task} send={load} cancel={() => edit(undefined)} />
              ) : (
                <>
                  <button onClick={() => open({})}>New assignment</button>
                  <details>
                    <summary>Cybersecurity classroom templates</summary>
                    <p>
                      Choose a plan, then add recipients and a deadline. Draft plans require additional
                      catalog labs.
                    </p>
                    <div className="ag">
                      {classroomTemplates(data.labs).map(({ available, ...plan }) => (
                        <section key={plan.title}>
                          <h3>{plan.title}</h3>
                          <p>{plan.instructions}</p>
                          <p>
                            {plan.mode} · {plan.labs.join(', ') || 'No verified catalog IDs yet'}
                          </p>
                          {available ? (
                            <button onClick={() => open({ ...plan, pass: 100, prior: false, limit: 0 })}>
                              Use plan · {plan.title}
                            </button>
                          ) : (
                            <strong>Draft · unavailable</strong>
                          )}
                        </section>
                      ))}
                    </div>
                  </details>
                  {data.tasks.length > 0 && (
                    <details>
                      <summary>Reusable assignment templates</summary>
                      <p>
                        Use a saved draft or assignment as a template. Only instructions, labs and grading
                        settings carry over. Choose new recipients and dates.
                      </p>
                      {data.tasks.map((t) => (
                        <button
                          key={t.id}
                          onClick={() =>
                            open({
                              title: t.title,
                              instructions: t.instructions,
                              mode: t.mode,
                              labs: t.labs,
                              late: t.late,
                              prior: t.prior,
                              limit: t.limit,
                              pass: t.pass,
                              zone: t.zone,
                              optional: t.optional,
                            })
                          }
                        >
                          Use template · {t.title}
                        </button>
                      ))}
                    </details>
                  )}
                  {!data.tasks.length && <p>No assignments yet. Save a draft to get started.</p>}
                  {data.tasks
                    .slice()
                    .reverse()
                    .map((t) => (
                      <section key={t.id}>
                        <strong>
                          {t.archived
                            ? 'Archived'
                            : !t.published
                              ? 'Draft'
                              : t.opens > data.now
                                ? 'Scheduled'
                                : 'Published'}
                        </strong>
                        <h2>{t.title}</h2>
                        <p>
                          {t.optional ? 'Optional' : 'Mandatory'} · {t.zone ?? 'America/Chicago'}
                        </p>
                        <p>{t.instructions}</p>
                        <p>
                          {t.labs.join(', ')} · {t.mode} · Due {date(t.due, t.zone)}
                        </p>
                        {!t.archived && !t.published && (
                          <>
                            <button onClick={() => open(t)}>Edit draft</button>{' '}
                            <button
                              onClick={() =>
                                confirm('Publish to the selected students and batches?') &&
                                load({ action: 'publish', id: t.id })
                              }
                            >
                              Publish
                            </button>{' '}
                          </>
                        )}
                        <button
                          onClick={() =>
                            open({ ...t, id: undefined, title: t.title + ' copy', opens: 0, due: 0 })
                          }
                        >
                          Duplicate Assignment
                        </button>{' '}
                        {!t.archived && (
                          <button
                            onClick={() =>
                              confirm('Archive and close submissions?') &&
                              load({ action: 'archive', id: t.id })
                            }
                          >
                            Archive
                          </button>
                        )}
                        {t.archived &&
                          t.work.map((w) => (
                            <div key={w.student}>
                              {data.students.find((s) => s.id === w.student)?.name}
                              <History w={w} />
                            </div>
                          ))}
                      </section>
                    ))}
                </>
              )}
            </>
          ) : (
            <Student data={data} send={load} />
          )}
        </fieldset>
      )}
    </div>
  );
}

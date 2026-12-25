import { useEffect, useState } from 'react';
import { Bookmark, Labs, go, url, useCenter, type Model, type Unit } from './shared';

function Code({ text }: { text: string }) {
  return (
    <pre>
      <code>
        {text
          .split(
            /("(?:[^"\\]|\\.)*"|\b(?:variable|locals|output|resource|data|terraform|provider|module|true|false|import|moved|type|backend|cloud|default|for|in|if|validation|lifecycle|depends_on)\b)/g,
          )
          .map((s, i) => (
            <span key={i} className={s.startsWith('"') ? 'cc-string' : i % 2 ? 'cc-token' : ''}>
              {s}
            </span>
          ))}
      </code>
    </pre>
  );
}
export function Study({ id }: { id: string }) {
  const { cat, snap } = useCenter(),
    s = snap.state;
  const [domain, setDomain] = useState(''),
    [search, setSearch] = useState(''),
    [status, setStatus] = useState('');
  const index = cat.units.findIndex((u) => u.id === id);
  if (index >= 0) return <Lesson u={cat.units[index]!} index={index} />;
  const matches = cat.units.filter(
    (u) =>
      (!domain || u.objective[0] === domain) &&
      (!status || s.completed.includes(u.id) === (status === 'done')) &&
      [u.title, u.objective, u.explanation, ...u.concepts]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  );
  return (
    <>
      <div className="cc-line">
        <h2>Study library · {matches.length} lessons</h2>
        {s.last && <a href={url('Study', s.last)}>Resume {s.last.slice(1)} →</a>}
      </div>
      <section className="cc-panel cc-fields">
        <label>
          Search lessons
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Try state locking" />
        </label>
        <label>
          Domain
          <select value={domain} onChange={(e) => setDomain(e.target.value)}>
            <option value="">All domains</option>
            {cat.domains.map((d, i) => (
              <option key={d} value={i + 1}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label>
          Completion
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Any status</option>
            <option value="open">Incomplete</option>
            <option value="done">Completed</option>
          </select>
        </label>
      </section>
      {!matches.length && <p>No matching lessons. Try another term or domain.</p>}
      {cat.domains.map((d, i) => {
        const units = matches.filter((u) => u.objective[0] === String(i + 1));
        return units.length ? (
          <section className="cc-panel" key={d}>
            <h2>
              {i + 1}. {d}
            </h2>
            {units.map((u) => (
              <a key={u.id} className="cc-lesson" href={url('Study', u.id)}>
                <span className="cc-chip">{u.objective}</span>
                <b>{u.title}</b>
                <span>
                  {s.completed.includes(u.id) ? '✓ Completed · ' : ''}
                  {u.minutes} min →
                </span>
              </a>
            ))}
          </section>
        ) : null;
      })}
    </>
  );
}

function Check({ check }: { check: Unit['checks'][number] }) {
  const { snap, send, busy } = useCenter();
  const prior = snap.state.checks.filter((x) => x.key === check.id).at(-1);
  const [text, setText] = useState(prior?.text ?? ''),
    [reply, setReply] = useState<typeof snap.check>();
  return (
    <form
      className="cc-check"
      onSubmit={async (e) => {
        e.preventDefault();
        const result = await send('check', check.id, { text });
        if (result) setReply(result.check);
      }}
    >
      <label>
        {check.question}
        <textarea
          rows={2}
          required
          maxLength={2400}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setReply(undefined);
          }}
        />
      </label>
      <button className="btn btn--secondary" disabled={busy || !text.trim()}>
        Submit answer
      </button>{' '}
      {prior && <small>Response saved</small>}
      {reply && (
        <div role="status" className="cc-feedback">
          <b>Compare your answer · {reply.answer}</b>
          <p>{reply.explanation}</p>
        </div>
      )}
    </form>
  );
}
function Lesson({ u, index }: { u: Unit; index: number }) {
  const { cat, snap, send, busy } = useCenter();
  const done = snap.state.completed.includes(u.id);
  useEffect(() => {
    if (snap.state.last === u.id) return;
    const timer = setTimeout(() => void send('open', u.id), 0);
    return () => clearTimeout(timer);
  }, [u.id]);
  return (
    <>
      <div className="cc-line">
        <a href={url('Study')}>← All lessons</a>
        <span>
          Lesson {index + 1} of {cat.units.length} · {u.minutes} min
        </span>
      </div>
      <div className="cc-grid">
        <article className="cc-panel">
          <div className="cc-eyebrow">
            Objective {u.objective} · {cat.domains[Number(u.objective[0]) - 1]}
          </div>
          <h2>{u.title}</h2>
          {u.explanation.split('\n\n').map((p) => (
            <p key={p}>{p}</p>
          ))}
          <h3>In production</h3>
          <p>{u.production}</p>
          <p>{u.example}</p>
          {u.configuration && (
            <>
              <h3>Configuration example</h3>
              <Code text={u.configuration} />
            </>
          )}
          <h3>Command reference</h3>
          <Code text={u.command} />
          <small>
            Read examples in context. Commands may change infrastructure and require an authorized
            environment.
          </small>
          <h3>Common mistake</h3>
          <p>{u.mistake}</p>
          <h3>Troubleshooting</h3>
          <p>{u.troubleshooting}</p>
          <h3>Interview focus</h3>
          <p>{u.interview}</p>
        </article>
        <aside className="cc-list">
          <div className="cc-panel">
            <h2>Key concepts</h2>
            <div className="cc-row">
              {u.concepts.map((c) => (
                <span className="cc-chip" key={c}>
                  {c}
                </span>
              ))}
            </div>
            <h3>Related labs</h3>
            <Labs ids={u.labs} />
            <h3>HashiCorp references</h3>
            {u.references.map((ref) => (
              <p key={ref}>
                <a target="_blank" rel="noreferrer" href={ref}>
                  {ref.split('/terraform/')[1] ?? ref} ↗
                </a>
              </p>
            ))}
          </div>
          <a className="btn btn--secondary" href={url('Practice', u.objective)}>
            Practice this objective →
          </a>
        </aside>
      </div>
      <section className="cc-panel">
        <h2>Knowledge checks</h2>
        <p>Write a response, then compare it with the reference answer. These checks are ungraded.</p>
        {u.checks.map((c) => (
          <Check check={c} key={c.id} />
        ))}
        <button className="btn btn--primary" disabled={busy || done} onClick={() => send('complete', u.id)}>
          {done ? '✓ Lesson completed' : 'Mark as completed'}
        </button>
      </section>
      <div className="cc-line">
        {index > 0 && <a href={url('Study', cat.units[index - 1]!.id)}>← Previous lesson</a>}
        {cat.units[index + 1] ? (
          <a href={url('Study', cat.units[index + 1]!.id)}>Next lesson →</a>
        ) : (
          <a href={url('Mock exams')}>See mock exams →</a>
        )}
      </div>
    </>
  );
}

export function Interviews({ code }: { code: string }) {
  const { cat, snap } = useCenter(),
    s = snap.state;
  const [level, setLevel] = useState(''),
    [topic, setTopic] = useState(code),
    [kind, setKind] = useState(''),
    [id, setId] = useState('');
  const list = cat.prompts.filter(
    (p) =>
      (!level || level === p.difficulty) &&
      (!topic || p.objective === topic) &&
      (kind === 'again'
        ? s.interviews[p.id]?.again
        : kind === 'saved'
          ? s.bookmarks.includes(p.id)
          : kind === 'prod'
            ? p.production
            : kind === 'fix'
              ? p.troubleshooting
              : true),
  );
  const p = list.find((x) => x.id === id) ?? list[0];
  const index = p ? list.indexOf(p) : -1;
  return (
    <>
      <div className="cc-line">
        <h2>Interview practice</h2>
        <span>{list.length} questions · Self-assessment</span>
      </div>
      <div className="cc-fields cc-panel">
        <label>
          Experience
          <select value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="">All levels</option>
            <option value="Beginner">Junior</option>
            <option value="Intermediate">Mid-level</option>
            <option value="Advanced">Senior</option>
          </select>
        </label>
        <label>
          Topic
          <select value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">All topics</option>
            {cat.units.map((u) => (
              <option key={u.id} value={u.objective}>
                {u.objective} · {u.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Focus
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All questions</option>
            <option value="prod">Production scenarios</option>
            <option value="fix">Troubleshooting</option>
            <option value="saved">Bookmarks</option>
            <option value="again">Practice again</option>
          </select>
        </label>
      </div>
      {p ? (
        <div className="cc-grid">
          <Interview key={p.id} id={p.id} />
          <aside className="cc-panel">
            <h2>Questions</h2>
            <div className="cc-picker">
              {list.map((q, i) => (
                <button key={q.id} aria-current={p === q} onClick={() => setId(q.id)}>
                  {i + 1}. {q.question} {s.interviews[q.id]?.score !== undefined ? '✓' : ''}
                </button>
              ))}
            </div>
            <button
              className="btn btn--secondary"
              onClick={() => setId(list[(index + 1) % list.length]!.id)}
              disabled={list.length < 2}
            >
              Next question →
            </button>
          </aside>
        </div>
      ) : (
        <p>No matching prompts. Change your filters to continue.</p>
      )}
    </>
  );
}
function Interview({ id }: { id: string }) {
  const { cat, snap, send, busy } = useCenter(),
    p = cat.prompts.find((x) => x.id === id)!;
  const record = snap.state.interviews[id];
  const [text, setText] = useState(record?.text ?? ''),
    [model, setModel] = useState<Model>();
  const save = async (action: string, again = record?.again ?? false, score?: number) => {
    const r = await send(action, id, { text, again, score });
    if (r?.model) setModel(r.model);
  };
  return (
    <section className="cc-panel">
      <div className="cc-line">
        <span className="cc-eyebrow">
          {p.id} · {p.difficulty}
        </span>
        <Bookmark id={id} />
      </div>
      <h2>{p.question}</h2>
      <label>
        Your answer
        <textarea
          rows={6}
          maxLength={2400}
          value={text}
          placeholder="Explain your approach and how you would verify it…"
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div className="cc-row">
        <button className="btn btn--secondary" disabled={busy} onClick={() => save('interview')}>
          Save answer
        </button>
        {!model && (
          <button className="btn btn--primary" disabled={busy} onClick={() => save('reveal')}>
            Reveal answer
          </button>
        )}
        {record?.text === text && <small role="status">Saved</small>}
      </div>
      <label className="cc-choice">
        <input
          type="checkbox"
          checked={!!record?.again}
          disabled={busy}
          onChange={(e) => save('interview', e.target.checked)}
        />{' '}
        Practice again
      </label>
      {model && (
        <>
          <h3>Professional answer</h3>
          <p>{model.answer}</p>
          <h3>In simple terms</h3>
          <p>{model.simple}</p>
          <h3>Technical reasoning</h3>
          <p>{model.technical}</p>
          <h3>Production example</h3>
          <p>{model.example}</p>
          <h3>Follow-up</h3>
          <p>{model.followUp}</p>
          <h3>Common mistake</h3>
          <p>{model.misconception}</p>
          <h3>Self-assessment</h3>
          <p>This is your own rating. No independent evaluation is performed.</p>
          {model.rubric.map((r, i) => (
            <label className="cc-choice" key={i}>
              <input
                type="radio"
                name="score"
                checked={record?.score === i}
                disabled={busy}
                onChange={() => save('interview', record?.again, i)}
              />
              {i} · {r}
            </label>
          ))}
          <h3>Related labs</h3>
          <Labs ids={p.labs} />
        </>
      )}
      {record?.score !== undefined && <p role="status">Self-rating saved · {record.score}/5</p>}
    </section>
  );
}

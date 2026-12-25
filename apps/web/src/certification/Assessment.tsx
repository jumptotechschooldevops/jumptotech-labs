import { useEffect, useState } from 'react';
import {
  AttemptHistory,
  Bars,
  Bookmark,
  Labs,
  Suggestions,
  go,
  time,
  url,
  useCenter,
  weak,
  type Attempt,
  type Filter,
  type Review,
  type Question,
} from './shared';

export function Assessments({ exam, id }: { exam: boolean; id: string }) {
  const { cat, snap, busy, send } = useCenter();
  const all = snap.state.attempts,
    selected = all.find((a) => a.id === id);
  const active = all.find((x) => !x.ended);
  const tab = exam ? 'Mock exams' : 'Practice';
  async function start(key: string, filters?: Filter) {
    const r = await send('start', key, filters);
    if (r) go(tab, r.state.attempts[0]!.id);
  }
  if (selected?.ended) return <Results a={selected} />;
  if (active && !exam) return <Runner a={active} key={active.id} />;
  const attempts = all.filter((a) => !!a.deadline === exam);
  return (
    <>
      {active && (
        <div className="cc-panel">
          Finish the current session first. <a href={url('Practice', active.id)}>Resume practice →</a>
        </div>
      )}
      {exam ? (
        <>
          <section className="cc-panel">
            <div className="cc-eyebrow">Terraform Associate · 004</div>
            <h2>JumpToTech practice exams</h2>
            <p>{cat.forms[0]!.instructions}</p>
            <p>
              Your timer continues after leaving this page. Answers save as you select them. Study, practice
              and solution reviews pause during an active exam.
            </p>
          </section>
          <div className="cc-forms">
            {cat.forms.map((f, i) => {
              const list = attempts.filter((a) => a.form === f.id);
              return (
                <section key={f.id} className="cc-panel">
                  <div className="cc-eyebrow">Form 0{i + 1}</div>
                  <h2>Mock exam {i + 1}</h2>
                  <p>60 questions · {f.minutes} minutes</p>
                  <p>{list.length ? 'Last score · ' + list[0]!.result!.points + '/60' : 'Not attempted'}</p>
                  <button
                    className="btn btn--primary"
                    disabled={!!active || busy}
                    onClick={() => start(f.id)}
                  >
                    {list.length ? 'Retake' : 'Start exam'} →
                  </button>
                </section>
              );
            })}
          </div>
        </>
      ) : (
        <Practice code={id} start={start} />
      )}
      <section className="cc-panel">
        <h2>{exam ? 'Exam' : 'Practice'} history</h2>
        <AttemptHistory attempts={attempts} />
      </section>
    </>
  );
}

function Practice({ code, start }: { code: string; start: (id: string, f: Filter) => void }) {
  const { cat, snap, busy } = useCenter(),
    s = snap.state;
  const u = cat.units.find((x) => x.objective === code);
  const [f, set] = useState<Filter>({
    domain: u?.objective[0] ?? '',
    objective: u?.objective ?? '',
    mode: 'random',
    difficulty: '',
    size: 10,
  });
  const count = cat.pool.filter(
    (q) =>
      (!f.domain || q.objective[0] === f.domain) &&
      (!f.objective || q.objective === f.objective) &&
      (!f.difficulty || q.difficulty === f.difficulty) &&
      (f.mode !== 'wrong' || s.wrong.includes(q.id)) &&
      (f.mode !== 'bookmarks' || s.bookmarks.includes(q.id)),
  ).length;
  return (
    <div className="cc-grid">
      <section className="cc-panel">
        <div className="cc-eyebrow">{cat.pool.length} questions · 8 domains</div>
        <h2>Build a practice session</h2>
        <p>
          Submit one answer at a time for immediate feedback. Sessions shorter than your selection include
          every available match.
        </p>
        <div className="cc-list">
          <label>
            Pool
            <select value={f.mode} onChange={(e) => set({ ...f, mode: e.target.value })}>
              <option value="random">Random practice</option>
              <option value="all">All questions in order</option>
              <option value="wrong">Previously incorrect</option>
              <option value="bookmarks">Bookmarked</option>
            </select>
          </label>
          <label>
            Domain
            <select value={f.domain} onChange={(e) => set({ ...f, domain: e.target.value, objective: '' })}>
              <option value="">All domains</option>
              {cat.domains.map((d, i) => (
                <option key={d} value={i + 1}>
                  {i + 1} · {d}
                </option>
              ))}
            </select>
          </label>
          <label>
            Objective
            <select value={f.objective} onChange={(e) => set({ ...f, objective: e.target.value })}>
              <option value="">All objectives</option>
              {cat.units
                .filter((u) => !f.domain || u.objective[0] === f.domain)
                .map((u) => (
                  <option value={u.objective} key={u.id}>
                    {u.objective} · {u.title}
                  </option>
                ))}
            </select>
          </label>
          <div className="cc-fields">
            <label>
              Difficulty
              <select value={f.difficulty} onChange={(e) => set({ ...f, difficulty: e.target.value })}>
                <option value="">All levels</option>
                {['Beginner', 'Intermediate', 'Advanced'].map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <label>
              Session size
              <select value={f.size} onChange={(e) => set({ ...f, size: Number(e.target.value) })}>
                {[5, 10, 20, 30, 50].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>
          <p aria-live="polite">
            {count ? count + ' matching questions' : 'No matches. Try another pool or filter.'}
          </p>
          <button className="btn btn--primary" disabled={!count || busy} onClick={() => start('practice', f)}>
            Start practice · {Math.min(count, f.size)} questions →
          </button>
        </div>
      </section>
      <aside className="cc-panel">
        <h2>Practice accuracy</h2>
        <Bars
          scores={Object.entries(s.practice).reduce<Record<string, { total: number; right: number }>>(
            (m, [k, c]) => {
              const d = (m[k[0]!] ??= { total: 0, right: 0 });
              d.right += c.right;
              d.total += c.total;
              return m;
            },
            {},
          )}
        />
      </aside>
    </div>
  );
}

function Feedback({ item, selected, feedback }: { item: Question; selected: number[]; feedback: Review }) {
  const { cat } = useCenter();
  const code = cat.pool.find((x) => x.id === item.id)!.objective;
  const u = cat.units.find((x) => x.objective === code)!;
  const correct =
    selected.length === feedback.correct.length && selected.every((i) => feedback.correct.includes(i));
  return (
    <div className="cc-feedback" role="status">
      <h3>{correct ? '✓ Correct' : selected.length ? 'Incorrect' : 'Unanswered'}</h3>
      <b>Correct answer</b>
      {feedback.correct.map((i) => (
        <p key={i}>{item.options[i]}</p>
      ))}
      <p>{feedback.explanation}</p>
      <h3>Why the alternatives fall short</h3>
      {Object.entries(feedback.incorrect).map(([i, why]) => (
        <p key={i}>
          <b>{item.options[Number(i)]}</b> — {why}
        </p>
      ))}
      <div className="cc-row">
        <a href={url('Study', u.id)}>Study {code} →</a>
        <a href={feedback.reference} target="_blank" rel="noreferrer">
          Official reference ↗
        </a>
      </div>
      <Labs ids={u.labs} />
    </div>
  );
}
function Choices({
  item,
  selected,
  disabled,
  onChange,
}: {
  item: Question;
  selected: number[];
  disabled: boolean;
  onChange: (v: number[]) => void;
}) {
  const multi = item.type === 'multiple';
  return (
    <fieldset disabled={disabled}>
      <legend>{multi ? 'Select all that apply' : 'Choose one answer'}</legend>
      {item.options.map((opt, i) => (
        <label className="cc-choice" key={i}>
          <input
            name={item.id}
            type={multi ? 'checkbox' : 'radio'}
            checked={selected.includes(i)}
            onChange={(e) =>
              onChange(multi ? (e.target.checked ? [...selected, i] : selected.filter((v) => v !== i)) : [i])
            }
          />
          <span>{opt}</span>
        </label>
      ))}
    </fieldset>
  );
}
function Navigator({
  a,
  select,
  disabled,
}: {
  a: Attempt;
  select: (index: number) => void;
  disabled: boolean;
}) {
  return (
    <div className="cc-numbers">
      {a.ids.map((id, i) => {
        const flagged = a.flags.includes(id),
          answered = !!a.answers[id]?.length;
        return (
          <button
            key={id}
            aria-label={
              'Question ' +
              (i + 1) +
              (answered ? ', answered' : ', unanswered') +
              (flagged ? ', flagged' : '')
            }
            className={(answered ? 'answered ' : '') + (flagged ? 'flagged' : '')}
            disabled={disabled}
            aria-current={a.index === i}
            onClick={() => select(i)}
          >
            {i + 1}
          </button>
        );
      })}
    </div>
  );
}

export function Runner({ a }: { a: Attempt }) {
  const { snap, send, busy } = useCenter(),
    exam = !!a.deadline;
  const [pending, setPending] = useState<number[]>([]),
    [feedback, setFeedback] = useState<Review>(),
    [confirm, setConfirm] = useState(false);
  const [now, setNow] = useState(snap.now);
  const item = snap.items[a.index];
  const saved = item ? a.answers[item.id] : undefined;
  const blank = a.ids.filter((k) => !a.answers[k]?.length).length;
  const left = a.deadline ? a.deadline - now : Infinity;
  const disabled = busy || left <= 0;
  useEffect(() => {
    const start = performance.now();
    setNow(snap.now);
    const timer = setInterval(() => setNow(snap.now + performance.now() - start), 500);
    return () => clearInterval(timer);
  }, [snap.now]);
  async function act(action: string, payload?: object) {
    const result = await send(action, a.id, payload);
    if (result?.state.attempts[0]?.ended) go(exam ? 'Mock exams' : 'Practice', a.id);
    return result;
  }
  useEffect(() => {
    if (left <= 0 && !busy) {
      const handle = setTimeout(() => {
        history.replaceState(null, '', url('Mock exams', a.id));
        location.reload();
      }, 350);
      return () => clearTimeout(handle);
    }
  }, [left <= 0, busy]);
  if (!item) return <p>Loading session…</p>;
  async function select(index: number) {
    if (await act('save', { index })) {
      setPending([]);
      setFeedback(undefined);
    }
  }
  return (
    <>
      <div className="cc-line">
        <h2>{exam ? 'JumpToTech exam ' + a.form : 'Practice session'}</h2>
        <strong className="cc-clock" role="timer">
          {exam ? time(left) + ' remaining' : time(now - a.started) + ' elapsed'}
        </strong>
      </div>
      <div className="cc-grid">
        <section className="cc-panel">
          <div className="cc-line">
            <span className="cc-eyebrow">
              Question {a.index + 1} of {a.ids.length}
            </span>
            {exam ? (
              <button
                className="cc-link"
                disabled={disabled}
                aria-pressed={a.flags.includes(item.id)}
                onClick={() => act('save', { index: a.index, flag: !a.flags.includes(item.id) })}
              >
                {a.flags.includes(item.id) ? '⚑ Flagged' : '⚐ Flag for review'}
              </button>
            ) : (
              <Bookmark id={item.id} />
            )}
          </div>
          <progress aria-label="Answered" value={a.ids.length - blank} max={a.ids.length} />
          <h2>{item.question}</h2>
          <Choices
            item={item}
            disabled={disabled || (!exam && !!saved)}
            selected={saved ?? pending}
            onChange={(v) => (exam ? act('save', { index: a.index, values: v }) : setPending(v))}
          />
          <div className="cc-row">
            {!exam && !saved && (
              <button
                className="btn btn--primary"
                disabled={disabled || !pending.length}
                onClick={async () =>
                  setFeedback((await act('save', { index: a.index, values: pending }))?.feedback)
                }
              >
                Submit answer
              </button>
            )}
            {!exam && saved && !feedback && (
              <button
                className="btn btn--secondary"
                disabled={disabled}
                onClick={async () => setFeedback((await act('review', { index: a.index }))?.feedback)}
              >
                Show feedback
              </button>
            )}
            {exam && !!saved?.length && (
              <button
                className="cc-link"
                disabled={disabled}
                onClick={() => act('save', { index: a.index, values: [] })}
              >
                Clear answer
              </button>
            )}
            <small role="status">{busy ? 'Saving…' : saved?.length ? 'Answer saved' : ''}</small>
          </div>
          {feedback && <Feedback item={item} selected={saved ?? []} feedback={feedback} />}
          <div className="cc-line cc-foot">
            <button
              className="btn btn--secondary"
              disabled={disabled || !a.index}
              onClick={() => select(a.index - 1)}
            >
              ← Previous
            </button>
            {a.index + 1 < a.ids.length && (
              <button className="btn btn--secondary" disabled={disabled} onClick={() => select(a.index + 1)}>
                Next →
              </button>
            )}
          </div>
        </section>
        <aside className="cc-panel">
          <h2>{blank} unanswered</h2>
          <p>
            {exam
              ? a.flags.length + ' flagged · Green means answered'
              : 'Submit each answer before moving on.'}
          </p>
          <Navigator a={a} select={select} disabled={disabled} />
          {confirm ? (
            <div role="group" aria-label="Confirm submission">
              <p>Submit now? {blank} unanswered will earn zero. Your answers will be locked.</p>
              <div className="cc-row">
                <button className="btn btn--primary" disabled={disabled} onClick={() => act('finish')}>
                  Confirm submission
                </button>
                <button className="cc-link" onClick={() => setConfirm(false)}>
                  Keep working
                </button>
              </div>
            </div>
          ) : (
            <button
              className="btn btn--primary"
              disabled={disabled || (!exam && blank > 0)}
              onClick={() => (exam ? setConfirm(true) : act('finish'))}
            >
              {exam ? 'Submit exam' : 'Finish practice'}
            </button>
          )}
        </aside>
      </div>
    </>
  );
}

function Results({ a }: { a: Attempt }) {
  const { cat, send, busy } = useCenter();
  const [focus, setFocus] = useState<{ item: Question; feedback: Review; index: number }>();
  const r = a.result!,
    exam = !!a.deadline;
  const gaps = weak(r.objectives, cat.threshold);
  return (
    <>
      <a href={url(exam ? 'Mock exams' : 'Practice')}>
        ← {exam ? 'Exam history and retakes' : 'Practice history'}
      </a>
      <section className="cc-panel">
        <div className="cc-eyebrow">
          {exam ? 'JumpToTech exam ' + a.form : 'Practice results'}
          {a.ended === a.deadline ? ' · Time expired' : ''}
        </div>
        <h2>
          {((100 * r.points) / a.ids.length).toFixed(1)}% {exam ? (r.passed ? '· Passed' : '· Failed') : ''}
        </h2>
        <p>
          {r.points} correct · {a.ids.length - r.points} incorrect including blanks ·{' '}
          {time(a.ended! - a.started)} elapsed
        </p>
        {exam && (
          <small>JumpToTech practice threshold · 80%. This is not an official certification result.</small>
        )}
      </section>
      <div className="cc-grid">
        <section className="cc-panel">
          <h2>Domain results</h2>
          <Bars scores={r.domains} />
        </section>
        <aside className="cc-panel">
          <h2>Weakest objectives</h2>
          {gaps.length ? (
            gaps.map((code) => (
              <details key={code} open={code === gaps[0]}>
                <summary>
                  {code} · {r.objectives[code]!.right}/{r.objectives[code]!.total} correct
                </summary>
                <Suggestions code={code} />
              </details>
            ))
          ) : (
            <p>Every attempted objective reached the practice threshold.</p>
          )}
        </aside>
      </div>
      <section className="cc-panel">
        <h2>Review answers</h2>
        <p>Select a question to compare your response with the explanation.</p>
        <Navigator
          a={{ ...a, index: focus?.index ?? -1 }}
          disabled={busy}
          select={async (index) => {
            const res = await send('review', a.id, { index });
            if (res?.feedback) setFocus({ item: res.items[index]!, feedback: res.feedback, index });
          }}
        />
        {focus && (
          <>
            <h3>{focus.item.question}</h3>
            <Choices
              item={focus.item}
              selected={a.answers[focus.item.id] ?? []}
              disabled
              onChange={() => {}}
            />
            <Feedback item={focus.item} selected={a.answers[focus.item.id] ?? []} feedback={focus.feedback} />
          </>
        )}
      </section>
    </>
  );
}

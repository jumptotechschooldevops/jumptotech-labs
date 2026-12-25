import { previewLink } from '../lib/localPreview';
import { useEffect, useRef, useState } from 'react';
import { request, ApiRequestError } from '../lib/api';
import { usePageTitle } from '../lib/router';
import { useCatalog } from '../lib/CatalogContext';
import { LoadingState } from '../components/ui';
import {
  AttemptHistory,
  Bars,
  Session,
  Suggestions,
  endpoint,
  go,
  summary,
  tabs,
  url,
  useCenter,
  weak,
  type Catalog,
  type Snapshot,
} from './shared';
import { Study, Interviews } from './Learning';
import { Assessments, Runner } from './Assessment';
import './center.css';

export default function Center() {
  usePageTitle('Terraform Certification Center');
  const [cat, setCat] = useState<Catalog>(),
    [snap, setSnap] = useState<Snapshot>();
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const hash = '#/tracks/terraform/certification';
  const destination = previewLink(hash);
  const { reloadProgress } = useCatalog();
  useEffect(() => {
    if (destination !== hash) {
      location.replace(destination);
      return;
    }
    let live = true;
    reloadProgress();
    Promise.all([request<Catalog>(endpoint + '/catalog'), request<Snapshot>(endpoint + '/state')])
      .then(([c, s]) => {
        if (live) {
          setCat(c);
          setSnap(s);
        }
      })
      .catch((e: unknown) => {
        if (!live) return;
        if (e instanceof ApiRequestError && e.status === 403) {
          setError(import.meta.env.DEV && location.origin === 'http://127.0.0.1:45871'
            ? 'This account cannot access the local Certification Center. Sign out and sign in with the authorized student-one or student-two test account.'
            : 'This account does not have Certification Center access.');
        } else if (e instanceof ApiRequestError && e.status === 404) {
          setError('The Certification Center is not enabled on this server.');
        } else {
          setError('Unable to load your learning record. Check the server connection and retry.');
        }
      });
    return () => {
      live = false;
    };
  }, [reloadProgress]);
  async function send(action: string, key: string, data: object = {}) {
    if (!snap || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const next = await request<Snapshot>(endpoint + '/action', {
        method: 'POST',
        body: JSON.stringify({ action, key, ...data, revision: snap.state.revision }),
      });
      // A historical review should not replace the running session's item list.
      setSnap(
        action === 'review' && snap.state.attempts[0]?.id !== key ? { ...next, items: snap.items } : next,
      );
      return next;
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.error.message : 'Save failed. Check your connection.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const alert = error && (
    <div role="alert" className="callout callout--warning">
      {error}{' '}
      {previewLink('#/assignments') !== '#/assignments' &&
        <a className="btn btn--secondary" href={previewLink('#/assignments')}>Open Assignments</a>}
      <button className="btn btn--secondary" onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  );
  if (!cat || !snap)
    return <div className="page">{alert || <LoadingState label="Loading your learning record…" />}</div>;
  const params = new URLSearchParams(location.hash.split('?')[1]);
  const tab = tabs[Number(params.get('view'))] ?? 'Overview',
    id = params.get('id') ?? '';
  const active = snap.state.attempts.find((x) => !x.ended);
  const locked = active?.deadline;
  return (
    <Session.Provider value={{ cat, snap, busy, send }}>
      <div className="page cc">
        <div className="cc-line">
          <a href="#/tracks/terraform">← Terraform track</a>
          <span className="cc-chip">Local preview · Draft</span>
        </div>
        <div className="cc-line">
          <h1>Certification Center</h1>
          <span className="cc-eyebrow">Terraform Associate · 004</span>
        </div>
        {!locked && (
          <nav aria-label="Certification" className="cc-tabs">
            {tabs.map((t) => (
              <a key={t} href={url(t)} aria-current={tab === t ? 'page' : undefined}>
                {t}
              </a>
            ))}
          </nav>
        )}
        {alert}
        {locked ? (
          <Runner key={active.id} a={active} />
        ) : tab === 'Study' ? (
          <Study key={id} id={id} />
        ) : tab === 'Interviews' ? (
          <Interviews key={id} code={id} />
        ) : tab === 'Overview' ? (
          <Overview />
        ) : (
          <Assessments key={tab + id} exam={tab === 'Mock exams'} id={id} />
        )}
      </div>
    </Session.Provider>
  );
}

function Overview() {
  const { cat, snap } = useCenter(),
    s = snap.state;
  const progress = useCatalog().progress?.tracks.find((t) => t.track === 'terraform');
  const active = s.attempts.find((a) => !a.ended);
  const exams = s.attempts.filter((a) => a.deadline);
  const { objectives, domains } = summary(s);
  const deficits = weak(objectives, cat.threshold);
  const first = cat.units.find((u) => u.objective === cat.beginner[0])!;
  const next =
    cat.units.find((u) => u.id === s.last && !s.completed.includes(u.id)) ??
    cat.units.find((u) => u.objective === deficits[0]) ??
    cat.units.find((u) => !s.completed.includes(u.id)) ??
    first;
  const practice = Object.values(s.practice);
  const total = practice.reduce((n, x) => n + x.total, 0),
    correct = practice.reduce((n, x) => n + x.right, 0);
  const reviewed = Object.values(s.interviews).filter((i) => i.score !== undefined).length;
  const cards = [
    ['Study units', s.completed.length, cat.units.length, url('Study')],
    ['Terraform labs', progress?.completed, progress?.total, '#/tracks/terraform'],
    ['Practice accuracy', correct, total, url('Practice')],
    ['Self-assessed', reviewed, cat.prompts.length, url('Interviews')],
  ] as const;
  const focus = weak(domains, cat.threshold)[0];
  const allDone = s.completed.length === cat.units.length && !deficits.length;
  return (
    <>
      <section className="cc-hero">
        <div>
          <div className="cc-eyebrow">
            {active
              ? 'Session in progress'
              : allDone
                ? 'Next challenge'
                : 'Recommended lesson · ' + next.objective}
          </div>
          <h2>{active ? 'Finish your practice session' : allDone ? 'Take a timed mock exam' : next.title}</h2>
          <p>
            {active
              ? Object.keys(active.answers).length + ' of ' + active.ids.length + ' answered'
              : allDone
                ? '60 questions · 60 minutes'
                : next.minutes + ' min · 5 knowledge checks'}
          </p>
          <button
            className="btn btn--primary"
            onClick={() =>
              active ? go('Practice', active.id) : allDone ? go('Mock exams') : go('Study', next.id)
            }
          >
            Continue learning →
          </button>
        </div>
        <svg viewBox="0 0 230 166" aria-hidden="true">
          {[64, 32, 0].map((dy, i) => (
            <g
              key={dy}
              transform={'translate(0 ' + dy + ')'}
              stroke={['#5177be', '#729afb', '#60e5b4'][i]}
              strokeWidth="1.6"
            >
              <path d="M22 44 114 4 206 44 206 57 114 98 22 57Z" fill="#102748" />
              <path d="M22 44 114 4 206 44 114 85Z" fill={['#19335e', '#284a77', '#174c4c'][i]} />
              <path d="M114 85V98M68 24 160 65M68 65 160 24" opacity=".55" />
            </g>
          ))}
          <path fill="#7ff7cb" d="M114 24 160 44 114 65 68 44Z" />
        </svg>
      </section>
      <div className="cc-stats">
        {cards.map(([title, value, max, link]) => (
          <a key={title} className="cc-panel" href={link}>
            <span>{title} ↗</span>
            <strong>
              {value === undefined
                ? 'Unavailable'
                : !max
                  ? 'No attempts'
                  : title === 'Practice accuracy'
                    ? Math.round((value / max) * 100) + '%'
                    : value + ' / ' + max}
            </strong>
            {!!max && <progress aria-label={title} value={value} max={max} />}
          </a>
        ))}
      </div>
      <div className="cc-grid">
        <section className="cc-panel">
          <h2>Domain performance</h2>
          <p>
            {focus
              ? 'Weakest domain · ' + cat.domains[Number(focus) - 1]
              : Object.keys(domains).length
                ? 'All attempted domains are at or above 80%.'
                : 'Complete practice questions or a mock exam to see your strengths and gaps.'}
          </p>
          <Bars scores={domains} />
        </section>
        <div className="cc-list">
          <section className="cc-panel">
            <h2>Recommended next steps</h2>
            <Suggestions code={deficits[0] ?? next.objective} />
          </section>
          <section className="cc-panel">
            <div className="cc-line">
              <h2>Mock exams</h2>
              <a href={url('Mock exams')}>All exams →</a>
            </div>
            <AttemptHistory attempts={exams.slice(0, 3)} />
          </section>
          <section className="cc-panel">
            <h2>Recent activity</h2>
            {s.activity.length ? (
              s.activity.slice(0, 5).map((x, i) => (
                <div className="cc-event" key={i}>
                  {x.label}
                  <small>{new Date(x.at).toLocaleString()}</small>
                </div>
              ))
            ) : (
              <p>Your first learning activity will appear here.</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

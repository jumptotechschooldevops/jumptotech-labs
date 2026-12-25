import { createContext, useContext } from 'react';
import type { Catalog, Snapshot, Count, Attempt } from '../../../api/src/certification/types';
import { useCatalog } from '../lib/CatalogContext';
import { hrefFor } from '../lib/router';
export type {
  Catalog,
  Snapshot,
  Count,
  Attempt,
  Filter,
  Unit,
  Model,
  Question,
  Review,
} from '../../../api/src/certification/types';
export const tabs = ['Overview', 'Study', 'Practice', 'Mock exams', 'Interviews'] as const;
export type Tab = (typeof tabs)[number];
export const url = (tab: Tab, id = '') =>
  hrefFor({ name: 'certification' }) +
  '?view=' +
  tabs.indexOf(tab) +
  (id ? '&id=' + encodeURIComponent(id) : '');
export function go(tab: Tab, id = '') {
  location.hash = url(tab, id);
  window.scrollTo(0, 0);
}
export const endpoint = '/api/me/certification';
type Context = {
  cat: Catalog;
  snap: Snapshot;
  busy: boolean;
  send: (action: string, key: string, data?: object) => Promise<Snapshot | undefined>;
};
export const Session = createContext<Context | null>(null);
export function useCenter() {
  return useContext(Session)!;
}
export function percent(c: Count) {
  return Math.round((c.right * 100) / c.total);
}
export function summary(s: Snapshot['state']) {
  const objectives: Record<string, Count> = {},
    domains: Record<string, Count> = {};
  for (const map of [
    s.practice,
    ...s.attempts.filter((a) => a.deadline && a.result).map((a) => a.result!.objectives),
  ]) {
    for (const [code, x] of Object.entries(map)) {
      for (const [dest, k] of [
        [objectives, code],
        [domains, code[0]!],
      ] as const) {
        const c = (dest[k] ??= { right: 0, total: 0 });
        c.right += x.right;
        c.total += x.total;
      }
    }
  }
  return { domains, objectives };
}
export const weak = (map: Record<string, Count>, threshold: number) =>
  Object.keys(map)
    .filter((k) => map[k]!.right * 100 < map[k]!.total * threshold)
    .sort((a, b) => percent(map[a]!) - percent(map[b]!));
export function time(ms: number) {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}
export function Labs({ ids }: { ids: string[] }) {
  const { cat } = useCenter();
  const labs = useCatalog()
    .labsInTrack('terraform')
    .filter((x) => ids.includes(x.id) && cat.available.includes(x.id) && x.availability?.available);
  return labs.length ? (
    <div className="cc-list">
      {labs.map((l) => (
        <div key={l.id}>
          <a href={hrefFor({ name: 'lab', labId: l.id })}>
            {l.id} · {l.title} →
          </a>
          {cat.labNotes[l.id] && <p>{cat.labNotes[l.id]}</p>}
        </div>
      ))}
    </div>
  ) : (
    <p>No matching labs are available in this environment.</p>
  );
}
export function Bookmark({ id }: { id: string }) {
  const { snap, send, busy } = useCenter(),
    on = snap.state.bookmarks.includes(id);
  return (
    <button
      className="cc-link"
      disabled={busy}
      aria-pressed={on}
      onClick={() => send('bookmark', id, { on: !on })}
    >
      {on ? '★ Bookmarked' : '☆ Bookmark'}
    </button>
  );
}
export function Bars({ scores }: { scores: Record<string, Count> }) {
  const { cat } = useCenter();
  return (
    <div className="cc-bars">
      {cat.domains.map((name, i) => {
        const c = scores[i + 1];
        return (
          <div key={name}>
            <span>
              {i + 1}. {name}
            </span>
            <strong>{c ? percent(c) + '% · ' + c.right + '/' + c.total : 'No attempts'}</strong>
            <progress aria-label={name} max={c?.total ?? 1} value={c?.right ?? 0} />
          </div>
        );
      })}
    </div>
  );
}
export function Suggestions({ code }: { code: string }) {
  const { cat } = useCenter();
  const u = cat.units.find((x) => x.objective === code)!;
  return (
    <div className="cc-list">
      <div>
        <b>
          {code} · {u.title}
        </b>
      </div>
      <div className="cc-row">
        <a href={url('Study', u.id)}>Study lesson →</a>
        <a href={url('Practice', code)}>Practice questions →</a>
        <a href={url('Interviews', code)}>Interview drills →</a>
      </div>
      <Labs ids={u.labs} />
    </div>
  );
}
export function AttemptHistory({ attempts }: { attempts: Attempt[] }) {
  return attempts.length ? (
    <div className="cc-list">
      {attempts.map((a) => (
        <a key={a.id} className="cc-line" href={url(a.deadline ? 'Mock exams' : 'Practice', a.id)}>
          <span>
            {a.deadline ? 'Exam ' + a.form : 'Practice'} · {new Date(a.started).toLocaleString()}
          </span>
          <b>
            {a.result
              ? a.result.points +
                '/' +
                a.ids.length +
                (a.deadline ? (a.result.passed ? ' · Passed' : ' · Failed') : '')
              : 'Resume'}{' '}
            →
          </b>
        </a>
      ))}
    </div>
  ) : (
    <p>No attempts yet.</p>
  );
}

type Entry = {
  w: { student: string; passed: string[]; complete: boolean; score?: number; pending: boolean };
  t: { labs: string[] };
};
export function assignmentMetrics(rows: Entry[]) {
  const grades = rows.flatMap(({ w }) => (!w.pending && w.score !== undefined ? [w.score] : []));
  const done = rows.filter(({ w }) => w.complete).length;
  const mean = (n: number[]) => (n.length ? Math.round(n.reduce((a, b) => a + b, 0) / n.length) + '%' : '—');
  return {
    people: new Set(rows.map(({ w }) => w.student)).size,
    records: rows.length,
    done,
    average: mean(rows.map(({ w, t }) => (100 * w.passed.length) / t.labs.length)),
    grade: mean(grades),
    graded: grades.length,
  };
}

type ReportRow = Entry & {
  w: { batches?: string[]; history: { kind: string; time: number; passed?: string[] }[] };
};
export function classroomReport(rows: ReportRow[], labs: { id: string; topic?: string }[], now: number) {
  const topics = new Map(labs.map((l) => [l.id, l.topic || l.id]));
  const gaps = new Map<string, { missing: number; total: number }>();
  const groups = new Map<string, { done: number; total: number }>();
  const weeks = new Map<
    string,
    { submissions: number; learners: Set<string>; revisions: number; approvals: number }
  >();
  for (const { t, w } of rows) {
    for (const batch of new Set(w.batches)) {
      const entry = groups.get(batch) ?? { done: 0, total: 0 };
      entry.total++;
      entry.done += Number(w.complete);
      groups.set(batch, entry);
    }
    const submitted = w.history.filter((h) => h.kind === 'submit' && h.passed).at(-1);
    if (submitted)
      for (const id of t.labs) {
        const topic = topics.get(id) ?? id;
        const gap = gaps.get(topic) ?? { missing: 0, total: 0 };
        gap.total++;
        gap.missing += Number(!submitted.passed!.includes(id));
        gaps.set(topic, gap);
      }
    for (const h of w.history) {
      if (h.time > now || !['submit', 'revision', 'approve'].includes(h.kind)) continue;
      const date = new Date(h.time);
      date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
      const monday = date.toISOString().slice(0, 10);
      const week = weeks.get(monday) ?? {
        submissions: 0,
        learners: new Set<string>(),
        revisions: 0,
        approvals: 0,
      };
      if (h.kind === 'submit') {
        week.submissions++;
        week.learners.add(w.student);
      }
      if (h.kind === 'revision') week.revisions++;
      if (h.kind === 'approve') week.approvals++;
      weeks.set(monday, week);
    }
  }
  return {
    groups: [...groups],
    gaps: [...gaps]
      .filter(([, g]) => g.missing)
      .sort((a, b) => b[1].missing / b[1].total - a[1].missing / a[1].total),
    weeks: [...weeks]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([week, v]) => ({ week, ...v, learners: v.learners.size })),
  };
}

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

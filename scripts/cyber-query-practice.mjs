// Offline classroom subset, not a Kusto client. Only literal predicates,
// projection, count-by and an inner equality join over supplied rows.
import { pathToFileURL } from 'node:url';

export const tables = {
  Signins: [
    { Time: 544, User: 'pax', Result: 'failure' },
    { Time: 545, User: 'mia', Result: 'failure' },
    { Time: 540, User: 'tim', Result: 'failure' },
    { Time: 541, User: 'deb', Result: 'success' },
  ],
  Access: ['d deny', 'e deny', 'd allow', 'e deny', 'd deny', 'e deny'].map(row => {
    const [User, Decision] = row.split(' ');
    return { User, Decision };
  }),
  Login: ['h5 ann', 'h5 ann', 'h5 bob', 'h6 eli'].map(row => {
    const [Host, User] = row.split(' ');
    return { Host, User };
  }),
  Asset: [{ Host: 'h5', Risk: 'high' }, { Host: 'h6', Risk: 'low' }],
};

export function run(query) {
  if (!query || query.length > 500) throw Error('Supply a short query');
  const [name, ...steps] = query.split('|').map(s => s.trim());
  if (!Object.hasOwn(tables, name)) throw Error('Unknown table');
  let rows = tables[name];
  for (const step of steps) {
    const where = /^where (\w+) (==|>=|<) ("\w+"|\d+)$/.exec(step);
    const project = /^project (\w+)$/.exec(step);
    const count = /^summarize Hits=count\(\) by (\w+)$/.exec(step);
    const join = /^join kind=inner (Asset) on (Host)$/.exec(step);
    const field = where?.[1] ?? project?.[1] ?? count?.[1] ?? join?.[2];
    if (!field || rows.some(row => !Object.hasOwn(row, field))) throw Error('Unsupported step or field');
    if (where) {
      const value = JSON.parse(where[3]);
      if (rows.some(row => typeof row[field] !== typeof value)) throw Error('Wrong literal type');
      rows = rows.filter(row => where[2] === '==' ? row[field] === value :
        where[2] === '>=' ? row[field] >= value : row[field] < value);
    } else if (project) {
      rows = rows.map(row => ({ [field]: row[field] }));
    } else if (count) {
      const groups = new Map();
      for (const row of rows) groups.set(row[field], (groups.get(row[field]) ?? 0) + 1);
      rows = Array.from(groups, ([key, Hits]) => ({ [field]: key, Hits }));
    } else {
      rows = rows.flatMap(row => tables.Asset.filter(a => a.Host === row.Host).map(a => ({ ...row, ...a })));
    }
  }
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.table(process.argv[2] ? run(process.argv[2]) : Object.keys(tables));
}

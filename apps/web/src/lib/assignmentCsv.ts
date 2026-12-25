// Quote every cell, keep a single physical line and neutralize spreadsheet formulas.
export function rosterCsv(rows: (string | number)[][]) {
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((value) => {
            const text = String(value)
              .replace(/[\x00-\x1f\x7f]/g, ' ')
              .trim();
            return '"' + (/^[=+@\-＝＋＠－]/u.test(text) ? "'" : '') + text.replace(/"/g, '""') + '"';
          })
          .join(','),
      )
      .join('\r\n')
  );
}
export function downloadRoster(rows: (string | number)[][]) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([rosterCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  link.download = 'assignment-progress.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function downloadCsv<T>(
  name: string,
  cols: { header: string; csv?: (row: T) => string | number }[],
  rows: T[],
) {
  const quote = (v: unknown) =>
    `"${String(v ?? '')
      .replace(/^(?=\s*[=+@-])/, "'")
      .replace(/"/g, '""')}"`;
  const head = cols.map((c) => quote(c.header)).join(',');
  const body = rows.map((r) => cols.map((c) => quote(c.csv ? c.csv(r) : '')).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${head}\r\n${body}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

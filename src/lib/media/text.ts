// Utilitários puros da prévia de texto/CSV.

/** Linhas para a lista virtualizada; linhas gigantes (JSON minificado) são fatiadas. */
export function textLines(text: string, chunk = 1500): string[] {
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.length <= chunk) out.push(line);
    else for (let i = 0; i < line.length; i += chunk) out.push(line.slice(i, i + chunk));
  }
  return out;
}

/** CSV com aspas; o separador é o mais frequente na primeira linha. */
export function csvRows(text: string, delimiter?: string, maxRows = 500, maxCols = 30) {
  const src = text.replace(/^\uFEFF/, '');
  const head = src.slice(0, src.indexOf('\n') + 1 || src.length);
  const sep = delimiter || [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let i = 0;
  const endRow = () => {
    row.push(cell);
    if (row.length > 1 || row[0]) rows.push(row.slice(0, maxCols));
    row = [];
    cell = '';
  };
  for (; i < src.length && rows.length < maxRows; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (ch === '"' && !cell) quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; } else if (ch === '\n') endRow();
    else if (ch !== '\r') cell += ch;
  }
  const truncated = i < src.length;
  if (!truncated && (cell || row.length)) endRow();
  return { rows, truncated };
}

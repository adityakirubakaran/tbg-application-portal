/**
 * Small RFC 4180 CSV parser (quoted fields, escaped quotes, embedded newlines, CRLF/LF/CR, BOM).
 * Shared by the browser (preview) and the server (authoritative re-parse on import).
 */
export class CsvError extends Error {}

export function parseCsv(text: string, limits = { maxRows: 5000, maxCols: 200, maxCell: 20000 }): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const pushField = () => {
    if (field.length > limits.maxCell) field = field.slice(0, limits.maxCell);
    row.push(field);
    field = "";
    if (row.length > limits.maxCols) throw new CsvError(`Too many columns (max ${limits.maxCols})`);
  };
  const pushRow = () => {
    pushField();
    if (row.some((c) => c.trim() !== "")) rows.push(row);
    row = [];
    if (rows.length > limits.maxRows + 1) throw new CsvError(`Too many rows (max ${limits.maxRows})`);
  };
  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"' && field === "") {
      inQuotes = true;
      i++;
    } else if (ch === ",") {
      pushField();
      i++;
    } else if (ch === "\r" || ch === "\n") {
      pushRow();
      i += ch === "\r" && text[i + 1] === "\n" ? 2 : 1;
    } else {
      field += ch;
      i++;
    }
  }
  if (inQuotes) throw new CsvError("A quoted field is never closed — is this a valid CSV?");
  if (field !== "" || row.length) pushRow();
  if (rows.length === 0) throw new CsvError("The file is empty");
  const width = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => (r.length < width ? [...r, ...Array(width - r.length).fill("")] : r));
}

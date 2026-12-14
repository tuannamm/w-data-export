import { stream } from 'exceljs';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
const local = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
export function cell(v: unknown, locale: string): string | number {
  if (typeof v === 'number') return v;
  if (v instanceof Date) return local.format(v);
  if (typeof v === 'boolean')
    return locale === 'vi' ? (v ? 'Có' : 'Không') : v ? 'Yes' : 'No';
  // oxlint-disable-next-line no-control-regex -- Match ExcelJS XML normalization before checking the first character.
  const s = String(v ?? '').replace(/[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F]/g, '');
  return /^[=+@\t\r-]/.test(s) ? "'" + s : s;
}
export async function write(
  path: string,
  format: string,
  type: string,
  rows: AsyncIterable<unknown[]>,
  locale = 'en',
) {
  if (format === 'csv') {
    async function* records() {
      yield '\uFEFF';
      for await (const row of rows)
        yield row
          .map((v) => String(cell(v, locale)))
          .map((s) =>
            /[,"\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s,
          )
          .join(',') + '\r\n';
    }
    return pipeline(records(), createWriteStream(path));
  }
  const output = createWriteStream(path);
  const book = new stream.xlsx.WorkbookWriter({
    stream: output,
    useStyles: true,
  });
  const sheet = book.addWorksheet(type, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  try {
    for await (const values of rows) {
      // Excel stores wall time without a time zone.
      const row = sheet.addRow(
        values.map((v) =>
          v instanceof Date
            ? new Date(local.format(v).replace(' ', 'T') + ':00Z')
            : cell(v, locale),
        ),
      );
      values.forEach((v, i) => {
        if (v instanceof Date) row.getCell(i + 1).numFmt = 'yyyy-mm-dd hh:mm';
      });
      if (row.number === 1) row.font = { bold: true };
      row.commit();
    }
    await book.commit();
  } catch (error) {
    output.destroy();
    throw error;
  }
}

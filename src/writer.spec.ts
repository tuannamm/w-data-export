import { Workbook, ValueType, type Worksheet } from 'exceljs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { write, cell } from './writer';
const instant = new Date('2026-01-01T23:55:00Z');
const unsafe = ['=1+1', '+1', '-42', '@a', '\ttext', '\rtext'];
let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(tmpdir() + '/dx-');
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});
async function* rows(...values: unknown[][]) {
  yield* values;
}
async function csv(...values: unknown[][]) {
  await write(dir + '/file.csv', 'csv', 'dx-test', rows(...values));
  return readFile(dir + '/file.csv');
}
test('CSV starts with a UTF-8 BOM', async () =>
  expect((await csv(['dx'])).subarray(0, 3)).toEqual(
    Buffer.from([239, 187, 191]),
  ));
test('CSV terminates each record with CRLF', async () =>
  expect(String(await csv(['a'], ['b']))).toBe('\uFEFFa\r\nb\r\n'));
test.each([
  ['a,b', '"a,b"'],
  ['a"b', '"a""b"'],
  ['a\nb', '"a\nb"'],
  ['Tiếng Việt', 'Tiếng Việt'],
  ['Tên, dự án', '"Tên, dự án"'],
  [-42, '-42'],
  ['\u0001=1+1', "'=1+1"],
])('CSV encodes %j', async (v, expected) =>
  expect(String(await csv([v]))).toBe('\uFEFF' + expected + '\r\n'),
);
test.each(unsafe)('CSV prefixes %j', async (v) => {
  const expected = v.startsWith('\r') ? '"\'' + v + '"' : "'" + v;
  expect(String(await csv([v]))).toBe('\uFEFF' + expected + '\r\n');
});
describe('XLSX round trip', () => {
  let sheet: Worksheet;
  beforeAll(async () => {
    const values = [...unsafe, instant, -42, '\u0001=1+1'];
    await write(
      dir + '/file.xlsx',
      'xlsx',
      'dx-test',
      rows(
        values.map((_, i) => 'dx-' + i),
        values,
      ),
    );
    sheet = (await new Workbook().xlsx.readFile(dir + '/file.xlsx'))
      .worksheets[0];
  });
  test('sheet name matches the type', () => expect(sheet.name).toBe('dx-test'));
  test('header is bold', () =>
    sheet.getRow(1).eachCell((c) => expect(c.font.bold).toBe(true)));
  test('first row is frozen', () =>
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 }));
  test('no cell contains a formula', () =>
    sheet.eachRow((row) =>
      row.eachCell((c) => expect(c.type).not.toBe(ValueType.Formula)),
    ));
  // XML readers normalize bare carriage returns to line feeds.
  test.each(unsafe)('prefixes %j', (v) =>
    expect(sheet.getCell(2, unsafe.indexOf(v) + 1).value).toBe(
      "'" + v.replace('\r', '\n'),
    ),
  );
  test('removes invalid XML controls before prefixing', () =>
    expect(sheet.getCell('I2').value).toBe("'=1+1"));
  test('negative numbers stay numeric', () =>
    expect(sheet.getCell('H2').value).toBe(-42));
  test('dates remain date cells with local wall time', () => {
    const date = sheet.getCell('G2');
    expect(date.type).toBe(ValueType.Date);
    expect(date.value).toEqual(new Date('2026-01-02T06:55:00Z'));
    expect(date.numFmt).toBe('yyyy-mm-dd hh:mm');
  });
});
test('a late UTC instant crosses midnight in Ho Chi Minh City', () =>
  expect(cell(instant, 'vi')).toBe('2026-01-02 06:55'));
test('calendar dates remain unchanged', () =>
  expect(cell('2026-01-01', 'en')).toBe('2026-01-01'));
test.each([
  ['vi', true, 'Có'],
  ['vi', false, 'Không'],
  ['en', true, 'Yes'],
  ['en', false, 'No'],
] as const)('%s boolean %s', (locale, value, label) =>
  expect(cell(value, locale)).toBe(label),
);
test('null becomes an empty cell', () => expect(cell(null, 'en')).toBe(''));

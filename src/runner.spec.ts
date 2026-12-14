import { uploadUrlRewrite, mergeCustomFields } from './runner';
import { EXPORT_DEFINITIONS } from './exports';

test.each(['project-tasks', 'my-tasks'])(
  '%s derives sorted columns after merging by task id',
  async (type) => {
    const definition = EXPORT_DEFINITIONS.get(type)!;
    expect(definition.customFields).toBe(true);
    const rows = mergeCustomFields(
      [
        { id: 'dx-a' },
        { id: 'dx-b', customFields: { stale: true } },
        { id: 'dx-c' },
      ],
      [
        { taskId: 'dx-c', customFields: { severity: 'high' } },
        { taskId: 'dx-a', customFields: { effort: 0 } },
      ],
    );
    async function* source() {
      yield* rows;
    }
    const columns = await definition.dynamicColumns!(source());
    expect(columns.map((c) => c.header.en)).toEqual(['effort', 'severity']);
    const ctx = {
      locale: 'en' as const,
      userName: () => '',
      projectName: () => '',
    };
    expect(rows.map((row) => columns.map((c) => c.value(row, ctx)))).toEqual([
      [0, null],
      [null, null],
      [null, 'high'],
    ]);
  },
);
const from = 'http://localhost:9000',
  to = 'http://minio:9000';
const env = {
  FILE_UPLOAD_URL_REWRITE_FROM: from,
  FILE_UPLOAD_URL_REWRITE_TO: to,
};
test('only the leading public URL changes', () =>
  expect(uploadUrlRewrite(env)(from + '/dx-bucket?url=' + from)).toBe(
    to + '/dx-bucket?url=' + from,
  ));
test('the internal endpoint stays unchanged', () =>
  expect(uploadUrlRewrite(env)(to + '/bucket')).toBe(to + '/bucket'));
test('without configuration the file service URL stays unchanged', () =>
  expect(uploadUrlRewrite({})('https://dx.test/bucket')).toBe(
    'https://dx.test/bucket',
  ));
test.each([
  [{ FILE_UPLOAD_URL_REWRITE_FROM: from }, from],
  [{ FILE_UPLOAD_URL_REWRITE_TO: to }, to],
] as const)(
  'a single configured origin only permits itself %j',
  (config, url) => {
    expect(uploadUrlRewrite(config)(url)).toBe(url);
    expect(() => uploadUrlRewrite(config)('https://dx.test/bucket')).toThrow(
      'EXPORT_FAILED',
    );
  },
);
test.each(Object.keys(env))('rejects malformed %s at startup', (key) =>
  expect(() => uploadUrlRewrite({ ...env, [key]: 'bad' })).toThrow(
    'Invalid upload rewrite URL',
  ),
);
test.each([
  'http://localhost:9000.attacker.example/path',
  'http://localhost:90001/path',
  'https://localhost:9000/path',
  'http://localhost:9000@attacker.example/path',
])('rejects unexpected or invalid upload URL %s', (url) =>
  expect(() => uploadUrlRewrite(env)(url)).toThrow('EXPORT_FAILED'),
);
test('matches normalized origins and preserves path and query', () =>
  expect(uploadUrlRewrite(env)('http://LOCALHOST:9000/dx%20file?x=a%2Fb')).toBe(
    to + '/dx%20file?x=a%2Fb',
  ));

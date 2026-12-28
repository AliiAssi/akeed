import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { copyPhotos, r2Bucket } from '../evaluation/photos.ts';

const ENV = { R2_ACCOUNT_ID: 'account', R2_BUCKET: 'bucket', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'secret' };
const A = 'akeed_practice/images/a.png';
const B = 'akeed_testset/images/b.png';
let folder: string;
let files: Map<string, Buffer>;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'akeed-'));
  files = new Map();
  return () => rmSync(folder, { recursive: true });
});

/** R2, played by the test. It gives one file per page, so that the pages are tested too. */
const r2 = async (input: RequestInfo | URL): Promise<Response> => {
  const request = input as Request;
  const { origin, pathname, searchParams } = new URL(request.url);
  expect(origin).toBe('https://account.r2.cloudflarestorage.com');
  expect(request.headers.get('Authorization')).toContain('Credential=id/');
  const key = pathname.replace(/^\/bucket\/?/, '');
  if (request.method === 'PUT') files.set(key, Buffer.from(await request.arrayBuffer()));
  if (key) return new Response(files.get(key) ?? null, { status: files.has(key) ? 200 : 404 });
  const [next, ...rest] = [...files.keys()].sort().filter((name) => name > (searchParams.get('start-after') ?? ''));
  const etag = next && createHash('md5').update(files.get(next) as Buffer).digest('hex');
  const found = next ? `<Contents><Key>${next}</Key><ETag>&quot;${etag}&quot;</ETag></Contents>` : '';
  return new Response(`<ListBucketResult>${found}<IsTruncated>${rest.length > 0}</IsTruncated></ListBucketResult>`);
};
const bucket = () => r2Bucket(ENV, r2 as typeof fetch);

function photo(here: string, name: string, content = name): void {
  mkdirSync(dirname(join(here, name)), { recursive: true });
  writeFileSync(join(here, name), content);
}

test('the photos go up and come back', async () => {
  const [here, there] = [join(folder, 'old'), join(folder, 'new')];
  for (const name of [A, B]) photo(here, name);
  photo(here, 'akeed_testset/answers.jsonl', 'stays here');
  expect(await copyPhotos('upload', bucket(), here)).toContain('2 photos copied, 0');
  expect(await copyPhotos('upload', bucket(), here)).toContain('0 photos copied, 2');
  expect([...files.keys()]).toEqual([`evaluation/${A}`, `evaluation/${B}`]);

  expect(await copyPhotos('download', bucket(), there)).toContain('2 photos copied, 0');
  for (const name of [A, B]) expect(readFileSync(join(there, name), 'utf8')).toBe(name);
  expect(existsSync(join(there, 'akeed_testset/answers.jsonl'))).toBe(false);
});

test.each(['upload', 'download'] as const)('%s never replaces a different photo', async (action) => {
  photo(folder, B, 'mine');
  files.set(`evaluation/${B}`, Buffer.from('another'));
  await expect(copyPhotos(action, bucket(), folder)).rejects.toThrow('images/b.png');
  expect(readFileSync(join(folder, B), 'utf8')).toBe('mine');
  expect([...files.values()].map(String)).toEqual(['another']);
});

test('it says which line of .env is missing', () => {
  expect(() => r2Bucket({ ...ENV, R2_BUCKET: '' })).toThrow('R2_BUCKET');
});

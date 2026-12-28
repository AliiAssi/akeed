/**
 * The photos of the evaluation are not in git. This keeps a copy of them in a private R2 bucket.
 *
 *   npm run evaluation-photos -w ai upload
 *   npm run evaluation-photos -w ai download   # on a new computer
 *
 * It never changes a photo that is already there, on either side: it stops and names it.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AwsClient } from 'aws4fetch';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FOLDERS = ['akeed_practice/images', 'akeed_testset/images'];
const PREFIX = 'evaluation/';

export interface Bucket {
  /** Key -> MD5 of every file under this prefix. */
  list(prefix: string): Promise<Map<string, string>>;
  get(key: string): Promise<Uint8Array>;
  put(key: string, data: Uint8Array): Promise<void>;
}

/** R2 speaks the language of Amazon S3. */
export function r2Bucket(env: Record<string, string | undefined>, fetchImpl = fetch): Bucket {
  const need = (name: string) => {
    if (!env[name]) throw new Error(`The line ${name} is missing in .env`);
    return env[name];
  };
  const signer = new AwsClient({ accessKeyId: need('R2_ACCESS_KEY_ID'), secretAccessKey: need('R2_SECRET_ACCESS_KEY') });
  const url = `https://${need('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com/${need('R2_BUCKET')}`;
  const send = async (path: string, init: RequestInit = {}) => {
    const response = await fetchImpl(await signer.sign(`${url}${path}`, init));
    if (!response.ok) throw new Error(`R2 answered ${response.status} for ${init.method ?? 'GET'} ${path}`);
    return response;
  };
  return {
    async list(prefix) {
      const files = new Map<string, string>();
      for (let last = '', isMore = true; isMore; ) {
        const query = new URLSearchParams({ 'list-type': '2', prefix, ...(last && { 'start-after': last }) });
        const xml = await (await send(`?${query}`)).text();
        for (const [, file = ''] of xml.matchAll(/<Contents>(.*?)<\/Contents>/gs)) {
          last = /<Key>(.*?)<\/Key>/.exec(file)?.[1] ?? '';
          // For a file sent in one piece, the ETag is its MD5
          files.set(last, /<ETag>.*?([0-9a-f]{32}).*?<\/ETag>/.exec(file)?.[1] ?? '');
        }
        isMore = xml.includes('<IsTruncated>true</IsTruncated>');
      }
      return files;
    },
    async get(key) {
      return new Uint8Array(await (await send(`/${key}`)).arrayBuffer());
    },
    async put(key, data) {
      await send(`/${key}`, { method: 'PUT', body: data as BodyInit, headers: { 'Content-Type': 'image/png' } });
    },
  };
}

const md5 = (data: Uint8Array) => createHash('md5').update(data).digest('hex');

export async function copyPhotos(action: 'upload' | 'download', bucket: Bucket, here = HERE): Promise<string> {
  const mine = new Map<string, Uint8Array>();
  for (const folder of FOLDERS.filter((name) => existsSync(join(here, name)))) {
    for (const file of readdirSync(join(here, folder)).filter((name) => name.endsWith('.png'))) {
      mine.set(`${PREFIX}${folder}/${file}`, readFileSync(join(here, folder, file)));
    }
  }
  const stored = await bucket.list(PREFIX);
  const both = [...mine.keys()].filter((key) => stored.has(key));
  const different = both.filter((key) => md5(mine.get(key) as Uint8Array) !== stored.get(key));
  if (different.length > 0) throw new Error(`Not the same here and in R2, so nothing was copied: ${different.sort()}`);

  const todo = [...(action === 'upload' ? mine : stored).keys()].filter((key) => !both.includes(key)).sort();
  for (const key of todo) {
    if (action === 'upload') {
      await bucket.put(key, mine.get(key) as Uint8Array);
      continue;
    }
    const data = await bucket.get(key);
    if (md5(data) !== stored.get(key)) throw new Error(`${key} arrived damaged. Run the same command again.`);
    const path = join(here, key.slice(PREFIX.length));
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, data);
  }
  return `${action}: ${todo.length} photos copied, ${both.length} were already there`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const action = process.argv[2];
  if (action !== 'upload' && action !== 'download') throw new Error('Say what to do: upload or download');
  console.log(await copyPhotos(action, r2Bucket(process.env)));
}

import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { BadFileError } from '../core/exceptions.ts';
import type { AppEnv } from './app-env.ts';

/** Room for the name of the file and what else the browser sends around it. */
const AROUND = 10_000;

/** Stops a big upload before we read all of it. */
export const uploadLimit = (maxKb: number) =>
  bodyLimit({ maxSize: maxKb * 1024 + AROUND, onError: () => { throw tooBig(maxKb); } });

export async function readUpload(c: Context<AppEnv>): Promise<Uint8Array> {
  const maxKb = c.var.container.resolve('config').MAX_UPLOAD_KB;
  const file = await c.req.parseBody().then((body) => body.file, () => undefined);
  if (!(file instanceof File)) throw new BadFileError('Send the photo as a form with the field "file"');
  if (file.size > maxKb * 1024) throw tooBig(maxKb);
  return new Uint8Array(await file.arrayBuffer());
}

const tooBig = (maxKb: number) => new BadFileError(`The file is larger than ${maxKb} KB`);

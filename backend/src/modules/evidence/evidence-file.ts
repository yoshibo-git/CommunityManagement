import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';

export const evidenceLimit = 10 * 1024 * 1024;
export type EvidenceFile = { originalname: string; mimetype: string; buffer: Buffer };
const types = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' } as const;
const directory = () => resolve(process.env.ACTIVITY_IMAGE_DIR || 'storage/private/activities', 'external-evidence');

function validContent(data: Buffer, extension: string) {
  if (extension === 'png') {
    return data.length >= 57 && data.subarray(0, 16).equals(Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')) &&
      data.subarray(-12).equals(Buffer.from('0000000049454e44ae426082', 'hex')) && data.includes('IDAT');
  }
  if (extension === 'jpg') return data.length > 10 && data.readUIntBE(0, 3) === 0xffd8ff &&
    data.includes(Buffer.from([0xff, 0xda])) && data.readUInt16BE(data.length - 2) === 0xffd9;
  return extension === 'pdf' && /^%PDF-\d\.\d/.test(data.toString('latin1', 0, 8)) &&
    /%%EOF\s*$/.test(data.subarray(-1024).toString('latin1')) && data.includes('startxref');
}

export async function storeEvidence(file: EvidenceFile) {
  const extension = extname(file.originalname).toLowerCase().slice(1).replace(/^jpeg$/, 'jpg');
  if (file.buffer.length > evidenceLimit || !Object.hasOwn(types, extension) ||
      types[extension as keyof typeof types] !== file.mimetype || !validContent(file.buffer, extension)) {
    throw new BadRequestException({ code: 'INVALID_EVIDENCE_FILE', message: 'Chọn tệp JPG, JPEG, PNG hoặc PDF hợp lệ, tối đa 10 MB.' });
  }
  const key = randomUUID() + '.' + extension;
  try {
    await mkdir(directory(), { recursive: true, mode: 0o700 });
    await writeFile(join(directory(), key), file.buffer, { mode: 0o600, flag: 'wx' });
    return key;
  } catch {
    throw new ServiceUnavailableException('Không thể lưu tệp minh chứng.');
  }
}

export async function readEvidence(key: string) {
  const extension = /^[a-f0-9-]{36}\.(pdf|jpg|png)$/.exec(key)?.[1] as keyof typeof types | undefined;
  if (!extension) throw new NotFoundException();
  const data = await readFile(join(directory(), key)).catch(() => { throw new NotFoundException(); });
  if (!validContent(data, extension)) throw new NotFoundException();
  return { data, extension, type: types[extension] };
}

export async function discardEvidence(key: string) {
  if (/^[a-f0-9-]{36}\.(pdf|jpg|png)$/.test(key)) await unlink(join(directory(), key));
}

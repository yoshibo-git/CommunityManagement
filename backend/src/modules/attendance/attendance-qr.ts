import { createHmac, timingSafeEqual } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';

export const qrSlotMs = 30000;
const kid = 'v1';
const purpose = 'attendance';

function sign(value: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 64) throw new ServiceUnavailableException();
  return createHmac('sha256', secret).update('community:attendance-qr:v1\0').update(value).digest();
}

export function issueAttendanceQr(sessionId: number, now: number, end: number) {
  const slot = Math.floor(now / qrSlotMs);
  const exp = Math.min((slot + 1) * qrSlotMs, end);
  const nonce = sign(`nonce:${sessionId}:${slot}`).subarray(0, 12).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ version: 1, kid, attendanceSessionId: sessionId, slot, nonce, exp, purpose })).toString('base64url');
  return { token: `${payload}.${sign(payload).toString('base64url')}`, expiresAt: exp, serverTime: now };
}

export function readAttendanceQr(token: string, now: number) {
  if (!/^[A-Za-z0-9_-]{1,480}\.[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [encoded, signature] = token.split('.');
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== 32 || !timingSafeEqual(actual, sign(encoded))) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString()) as {
      version: number; kid: string; attendanceSessionId: number; slot: number; exp: number; purpose: string;
    };
    return payload.version === 1 && payload.kid === kid && payload.purpose === purpose &&
      payload.slot === Math.floor(now / qrSlotMs) && Number.isSafeInteger(payload.exp) &&
      now < payload.exp && payload.exp <= (payload.slot + 1) * qrSlotMs &&
      Number.isSafeInteger(payload.attendanceSessionId) && payload.attendanceSessionId > 0
      ? payload.attendanceSessionId : null;
  } catch { return null; }
}

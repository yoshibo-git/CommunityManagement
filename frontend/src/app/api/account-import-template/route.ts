import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { backendUrl, sessionHeaders } from '@/lib/backend';

export async function GET() {
  const headers = await sessionHeaders();
  if (!headers.Cookie) return new Response(null, { status: 401 });
  try {
    const session = await fetch(backendUrl('auth/session'), { headers, cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!session.ok) return new Response(null, { status: session.status });
    const { role } = await session.json() as { role?: string };
    if (role !== 'admin') return new Response(null, { status: 403 });
    const file = await readFile(join(process.cwd(), 'templates', 'mau_du_lieu_tai_khoan.xlsx'));
    return new Response(new Uint8Array(file), { headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="mau_du_lieu_tai_khoan.xlsx"',
      'Cache-Control': 'private, no-store',
    } });
  } catch {
    return new Response(null, { status: 503 });
  }
}

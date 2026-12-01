import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function GET() {
  const file = await readFile(join(process.cwd(), 'templates', 'mau_ke_hoach.xlsx'));
  return new Response(new Uint8Array(file), { headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': 'attachment; filename="mau_ke_hoach.xlsx"',
  } });
}

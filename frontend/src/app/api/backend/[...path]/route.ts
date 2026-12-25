import { NextRequest } from 'next/server';
import { backendUrl } from '@/lib/backend';
import { accountImportMaxMiB } from '@/lib/account-import-limits';
import { taskEvidenceMaxMiB } from '@/lib/task-evidence-limits';

const routes = new Map([
  ['PATCH:users/me', 'users/me'],
  ['POST:proposals/public', 'proposals/public'], ['GET:proposals', 'proposals'],
  ['GET:auth/session', 'auth/session'], ['POST:auth/login/password', 'auth/login/password'],
  ['POST:auth/face/enroll', 'auth/face/enroll'],
  ['POST:auth/login/face', 'auth/login/face'], ['POST:auth/password/change', 'auth/password/change'],
  ['POST:auth/logout', 'auth/logout'], ['GET:posts/public', 'posts/public'], ['GET:activities', 'activities'],
  ['GET:notifications', 'notifications'], ['POST:notifications/read-all', 'notifications/read-all'],
  ['POST:activities', 'activities'],
  ['POST:activities/spreadsheet', 'activities/spreadsheet'],
  ['POST:activities/evidence-spreadsheet-preview', 'activities/evidence-spreadsheet-preview'],
  ['GET:users', 'users'], ['GET:users/faculties', 'users/faculties'], ['POST:users', 'users'],
  ['GET:users/departments', 'users/departments'], ['POST:users/departments', 'users/departments'], ['DELETE:users/departments', 'users/departments'], ['PATCH:users/departments', 'users/departments'], ['PATCH:users/faculties', 'users/faculties'],
  ['GET:users/departments/options', 'users/departments/options'],
  ['POST:users/import/preview', 'users/import/preview'], ['POST:users/import/commit', 'users/import/commit'],
  ['GET:activities/assignees', 'activities/assignees'],
  ['GET:activities/scope-options', 'activities/scope-options'],
  ['GET:activities/reviews', 'activities/reviews'],
]);

async function readUploadBody(request: NextRequest, limit: number) {
  const body = request.body?.getReader();
  if (!body) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await body.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await body.cancel();
      return null;
    }
    chunks.push(value);
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

async function forward(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const path = (await context.params).path.join('/');
  const editor = request.method === 'GET' && /^activities\/[1-9]\d*\/editor$/.test(path);
  const activityImage = request.method === 'GET' && /^activities\/[1-9]\d*\/image$/.test(path);
  const proposalDetails = request.method === 'GET' && /^proposals\/[1-9]\d*$/.test(path);
  const proposalDocument = request.method === 'GET' && /^proposals\/[1-9]\d*\/plan$/.test(path);
  const activityDocument = request.method === 'GET' && (/^activities\/[1-9]\d*\/plan$/.test(path) ||
    /^activities\/reviews\/[1-9]\d*\/documents\/(?:plan|letter)$/.test(path));
  const activityReview = (request.method === 'GET' && /^activities\/reviews\/[1-9]\d*$/.test(path)) ||
    (request.method === 'POST' && /^activities\/reviews\/[1-9]\d*\/decision$/.test(path));
  const activityRecords = request.method === 'GET' && /^activities\/[1-9]\d*\/(?:attendance-review|registrations)$/.test(path);
  const attendanceQr = request.method === 'GET' && /^attendance-sessions\/[1-9]\d*\/qr$/.test(path);
  const activityAction = request.method === 'POST' && /^activities\/[1-9]\d*\/(?:register|unregister|withdraw-review|cancel|end-early|incident|resume|close-incident|finalize|attendance-sessions(?:\/(?:cancel|draft)|\/[1-9]\d*\/open)?|tasks\/[1-9]\d*\/(?:accept|complete|requests(?:\/[1-9]\d*\/decision)?))$/.test(path);
  const testAttendance = process.env.NODE_ENV === 'development' && request.method === 'POST' &&
    /^activities\/[1-9]\d*\/attendance-test\/(face|gps)$/.test(path);
  const studentAttendance = request.method === 'POST' && /^activities\/[1-9]\d*\/attendance\/(prepare|face|gps|confirm)$/.test(path);
  const update = (['PATCH', 'DELETE'].includes(request.method) && /^activities\/[1-9]\d*$/.test(path)) ||
    (request.method === 'PATCH' && /^activities\/[1-9]\d*\/(?:attendance-sessions|attendance-review)$/.test(path));
  const account = (['GET', 'PATCH'].includes(request.method) && /^users\/[1-9]\d{0,9}$/.test(path)) ||
    (request.method === 'POST' && /^users\/[1-9]\d{0,9}\/(?:lock|unlock)$/.test(path));
  const notificationRead = request.method === 'POST' && /^notifications\/[1-9]\d*\/read$/.test(path);
  const externalFile = request.method === 'GET' && /^evidence\/[1-9]\d*\/file$/.test(path);
  const reviewEvidence = request.method === 'POST' && /^evidence\/[1-9]\d*\/(approve|reject)$/.test(path);
  const submitEvidence = request.method === 'POST' && path === 'evidence';
  const taskEvidence = request.method === 'GET' && /^activities\/[1-9]\d*\/tasks\/[1-9]\d*\/evidence$/.test(path);
  const target = routes.get(`${request.method}:${path}`) ?? ((editor || proposalDetails || proposalDocument || activityImage || activityDocument || activityReview || activityRecords || attendanceQr || activityAction || update || account || testAttendance || studentAttendance || notificationRead || taskEvidence || externalFile || submitEvidence || reviewEvidence) ? path : undefined);
  if (!target) return Response.json({ code: 'RESOURCE_NOT_FOUND', message: 'Không tìm thấy tài nguyên.' }, { status: 404 });
  const expectedOrigin = `${request.nextUrl.protocol}//${request.headers.get('host')}`;
  if (['POST', 'PATCH', 'DELETE'].includes(request.method) && request.headers.get('origin') !== expectedOrigin) {
    return Response.json({ code: 'FORBIDDEN', message: 'Yêu cầu không hợp lệ.' }, { status: 403 });
  }
  const headers = new Headers();
  for (const key of ['cookie', 'origin', 'content-type']) {
    const value = request.headers.get(key);
    if (value) headers.set(key, value);
  }
  const attendanceProof = request.headers.get('x-attendance-proof');
  if (studentAttendance && attendanceProof) headers.set('x-attendance-proof', attendanceProof);
  try {
    const url = backendUrl(target);
    url.search = request.nextUrl.search;
    let body: BodyInit | undefined;
    const importAccounts = target.startsWith('users/import/');
    const uploadProposal = target === 'proposals/public';
    const uploadSpreadsheet = target === 'activities/spreadsheet';
    const uploadTaskEvidence = target === 'activities/evidence-spreadsheet-preview' ||
      (request.method === 'POST' && /^activities\/[1-9]\d*\/tasks\/[1-9]\d*\/complete$/.test(target) &&
        headers.get('content-type')?.startsWith('multipart/form-data'));
    const uploadActivity = ['PATCH', 'POST'].includes(request.method) && /^activities(?:\/[1-9]\d*)?$/.test(target) &&
      headers.get('content-type')?.startsWith('multipart/form-data');
    if (submitEvidence || uploadProposal || uploadActivity || uploadSpreadsheet || uploadTaskEvidence || importAccounts || target === 'auth/face/enroll' || target === 'auth/login/face' || ((testAttendance || studentAttendance) && target.endsWith('/face'))) {
      const authorization = request.headers.get('authorization');
      if (authorization) headers.set('authorization', authorization);
      const upload = await readUploadBody(request, (submitEvidence ? 10 : uploadActivity ? 15 : uploadTaskEvidence ? taskEvidenceMaxMiB : (uploadSpreadsheet || uploadProposal) ? 5 : importAccounts ? accountImportMaxMiB : 2) * 1024 * 1024 +
        (submitEvidence || uploadActivity || uploadProposal ? 73728 : 8192) + (importAccounts ? 512 * 1024 : 0));
      if (!upload) return Response.json({ message: submitEvidence || uploadActivity || uploadProposal || uploadSpreadsheet || uploadTaskEvidence || importAccounts ? 'Tệp vượt quá dung lượng cho phép.' : 'Ảnh vượt quá dung lượng cho phép.' }, { status: 413 });
      body = upload;
    } else if (['POST', 'PATCH'].includes(request.method) || (request.method === 'DELETE' && target === 'users/departments')) {
      body = await request.text();
    }
    const upstream = await fetch(url, { method: request.method, headers, body, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(importAccounts ? 60000 : 10000) });
    const resultHeaders = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    if ((externalFile || taskEvidence) && upstream.ok) {
      resultHeaders.set('Content-Type', upstream.headers.get('content-type') ?? 'application/octet-stream');
      resultHeaders.set('Content-Disposition', externalFile && request.nextUrl.searchParams.get('download') === '1'
        ? 'attachment' : upstream.headers.get('content-disposition') ?? 'attachment');
      resultHeaders.set('X-Content-Type-Options', 'nosniff');
      return new Response(upstream.body, { status: upstream.status, headers: resultHeaders });
    }
    if ((activityDocument || proposalDocument) && upstream.ok) {
      resultHeaders.set('Content-Type', upstream.headers.get('content-type') === 'application/pdf' ? 'application/pdf' : 'application/octet-stream');
      resultHeaders.set('X-Content-Type-Options', 'nosniff');
      resultHeaders.set('Content-Disposition', upstream.headers.get('content-disposition') ?? 'attachment');
      return new Response(upstream.body, { status: upstream.status, headers: resultHeaders });
    }
    if (activityImage && upstream.ok) {
      const mime = upstream.headers.get('content-type');
      if (!mime || !['image/jpeg', 'image/png', 'image/webp'].includes(mime)) return new Response(null, { status: 502 });
      resultHeaders.set('Content-Type', mime);
      resultHeaders.set('X-Content-Type-Options', 'nosniff');
      return new Response(upstream.body, { status: upstream.status, headers: resultHeaders });
    }
    for (const key of ['set-cookie', 'x-request-id']) {
      const value = upstream.headers.get(key);
      if (value) resultHeaders.set(key, value);
    }
    return new Response(await upstream.text(), { status: upstream.status, headers: resultHeaders });
  } catch {
    return Response.json({ code: 'DEPENDENCY_UNAVAILABLE', message: 'Dịch vụ tạm thời không khả dụng.' }, { status: 503 });
  }
}

export { forward as GET, forward as POST, forward as PATCH, forward as DELETE };

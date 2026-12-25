import { BadRequestException } from '@nestjs/common';
import { read, utils } from 'xlsx';
import { validateScheduleTime } from '../../common/schedule-time';
import { activityPlanLimit, type ActivityImageUpload } from './activity-image';

const invalid = (message: string) => new BadRequestException({ code: 'INVALID_ACTIVITY_PLAN', message });
export const planLookupKey = (value: string) => value.trim().normalize('NFC').toLocaleLowerCase('vi');
const key = planLookupKey;
const scopes = new Map<string, 'toan_truong' | 'khoa' | 'khoa_hoc'>([
  ['toàn trường', 'toan_truong'], ['khoa', 'khoa'], ['khóa học', 'khoa_hoc'],
]);

function hasBoundedZipEntries(buffer: Buffer) {
  const end = buffer.lastIndexOf(Buffer.from([80, 75, 5, 6]));
  if (end < 0 || end + 22 > buffer.length || end + 22 + buffer.readUInt16LE(end + 20) !== buffer.length) return false;
  const count = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16);
  let total = 0;
  if (count > 256) return false;
  for (let index = 0; index < count; index++) {
    if (offset + 46 > end || buffer.readUInt32LE(offset) !== 0x02014b50) return false;
    total += buffer.readUInt32LE(offset + 24);
    if (total > 32 * 1024 * 1024) return false;
    offset += 46 + buffer.readUInt16LE(offset + 28) + buffer.readUInt16LE(offset + 30) + buffer.readUInt16LE(offset + 32);
  }
  return offset === end;
}

export function readActivitySpreadsheet(file: ActivityImageUpload | undefined, preview: boolean, limit = activityPlanLimit) {
  if (!file?.buffer.length || file.buffer.length > limit) throw invalid(`Chọn tệp Excel hợp lệ, tối đa ${limit / (1024 * 1024)} MB.`);
  const { buffer, originalname } = file;
  const xlsx = /\.xlsx$/i.test(originalname) && buffer.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4])) && hasBoundedZipEntries(buffer);
  const xls = /\.xls$/i.test(originalname) && buffer.subarray(0, 8).equals(Buffer.from('d0cf11e0a1b11ae1', 'hex'));
  if (!xlsx && !(preview && xls)) throw invalid(preview ? 'Không thể mở tệp Excel này.' : 'Chọn tệp .xlsx theo mẫu kế hoạch.');
  try {
    const workbook = read(buffer, { dense: true, sheetRows: preview ? 100 : 105, cellHTML: false, cellFormula: false,
      ...(!preview && { sheets: ['Kế hoạch hoạt động', 'Phân công nhiệm vụ'] }) });
    return workbook.SheetNames.slice(0, preview ? 10 : undefined).flatMap((name) => {
      const sheet = workbook.Sheets[name];
      if (!sheet) return [];
      const range = utils.decode_range(sheet['!ref'] || 'A1');
      range.e.c = Math.min(range.e.c, preview ? range.s.c + 19 : 3);
      const rows = utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, blankrows: true, defval: '', range })
        .map((row) => row.map((cell) => String(cell).trim().slice(0, preview ? 1000 : 10001)));
      const fullRange = utils.decode_range(sheet['!fullref'] || sheet['!ref'] || 'A1');
      return [{ name, rows, truncated: fullRange.e.r > range.e.r || fullRange.e.c > range.e.c || (preview && workbook.SheetNames.length > 10),
        rowCount: fullRange.e.r + 1 }];
    });
  } catch { throw invalid('Không thể đọc nội dung tệp Excel.'); }
}

export function readActivityPlanFields(sheets: ReturnType<typeof readActivitySpreadsheet>) {
  const information = sheets.find(({ name }) => name === 'Kế hoạch hoạt động');
  const tasks = sheets.find(({ name }) => name === 'Phân công nhiệm vụ');
  if (!information || !tasks || information.rows[3]?.[0] !== 'Trường thông tin' ||
    tasks.rows[3]?.slice(0, 4).join('|') !== 'Loại nhiệm vụ|Tên nhiệm vụ|Mã đăng nhập|Mô tả nhiệm vụ') {
    throw invalid('Dùng đúng mẫu Excel có hai trang Kế hoạch hoạt động và Phân công nhiệm vụ.');
  }
  const fields = new Map(information.rows.slice(4).map(([label, value]) => [label, value]));
  function field(label: string, max: number, required = false) {
    if (!fields.has(label)) throw invalid(`Mẫu kế hoạch thiếu trường ${label}.`);
    const value = fields.get(label) || '';
    if ((required && !value) || value.length > max) throw invalid(`Kiểm tra nội dung trường ${label}.`);
    return value;
  }
  function date(label: string) {
    const text = field(label, 16, true);
    const match = /^(\d{2})\/(\d{2})\/(\d{4})\s(\d{2}):(\d{2})$/.exec(text);
    if (!match) throw invalid(`${label} phải theo dạng dd/mm/yyyy HH:mm.`);
    const [, day, month, year, hour, minute] = match;
    const value = new Date(`${year}-${month}-${day}T${hour}:${minute}:00+07:00`);
    const local = new Date(value.getTime() + 7 * 3600000);
    if (Number(year) < 1000 || !Number.isFinite(local.getTime()) ||
      local.toISOString().slice(0, 16) !== `${year}-${month}-${day}T${hour}:${minute}`) throw invalid(`${label} không hợp lệ.`);
    validateScheduleTime(value);
    return value.toISOString();
  }
  function integer(label: string, min: number, max: number) {
    const input = field(label, 10);
    if (!input) return null;
    const value = Number(input);
    if (!/^\d+$/.test(input) || value < min || value > max) throw invalid(`${label} không hợp lệ.`);
    return value;
  }
  const startAt = date('Bắt đầu'), endAt = date('Kết thúc');
  if (endAt <= startAt) throw invalid('Giờ kết thúc phải sau giờ bắt đầu.');
  const scope = scopes.get(key(field('Phạm vi tham gia', 30, true)));
  const faculty = field('Khoa', 150);
  const cohorts = [...new Set(field('Khóa học', 2000).split(',').map(key).filter(Boolean))];
  if (!scope || (scope === 'khoa' && !faculty) || (scope === 'khoa_hoc' && !cohorts.length) ||
    (scope === 'toan_truong' && (faculty || cohorts.length)) || cohorts.length > 100) {
    throw invalid('Kiểm tra Phạm vi tham gia, Khoa và Khóa học theo hướng dẫn của mẫu.');
  }
  const entries = tasks.rows.slice(4);
  if (tasks.rowCount > 104) throw invalid('Tệp kế hoạch chỉ được có tối đa 100 dòng nhiệm vụ.');
  const leaderNames = ['trưởng btc', 'chủ toạ', 'chủ tọa'];
  // The template pre-fills only the first role, even without an assignment.
  const hasLeader = leaderNames.includes(key(entries[0]?.[0] ?? ''));
  const hasAssignments = entries.some((row, index) =>
    (index === 0 && hasLeader ? row.slice(1, 4) : row.slice(0, 4)).some(Boolean));
  if (hasAssignments && !hasLeader) throw invalid('Dòng nhiệm vụ đầu tiên bắt buộc là Chủ toạ.');
  const assignments = (hasAssignments ? entries : []).flatMap(([role, name, username, description], index) => {
    if (![role, name, username, description].some(Boolean)) return [];
    const roleName = key(role || '');
    if ((index > 0 && !['thành viên', 'hậu cần'].includes(roleName)) || !name || name.length > 255 ||
      !username || username.length > 100 || (description?.length ?? 0) > 2000) {
      throw invalid(`Kiểm tra loại, tên nhiệm vụ và mã đăng nhập ở dòng ${index + 5}.`);
    }
    return [{ name, username, description: description ?? '', type: index === 0 ? 'leader' as const : roleName === 'hậu cần' ? 'logistics' as const : 'member' as const }];
  });
  if (assignments.length > 100) throw invalid('Tệp kế hoạch chỉ được có tối đa 100 nhiệm vụ.');
  return { name: field('Tên hoạt động', 255, true), description: field('Mô tả', 10000) || null,
    location: field('Địa điểm', 2000, true), locationNote: field('Ghi chú địa điểm', 4000) || null,
    capacity: integer('Giới hạn đăng ký', 1, 4294967295), points: integer('Điểm hoạt động', 0, 2147483647) ?? 0,
    startAt, endAt, scope, faculty: key(faculty), cohorts, assignments };
}

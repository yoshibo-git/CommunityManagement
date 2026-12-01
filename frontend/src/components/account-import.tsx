'use client';

import { useRef } from 'react';
import { useToast } from './toast';
import { accountImportMaxAccounts, accountImportMaxMiB, accountImportMaxPdfPages } from '@/lib/account-import-limits';

export type ImportRow = { line: number; username: string; name: string; email: string; faculty: string; facultyName: string | null; department?: string; departmentName?: string | null; cohortName: string | null; role: string; position?: 'head' | 'deputy'; errors: string[] };
const roles: Record<string, string> = { sinh_vien: 'Sinh viên', staff: 'Quản lý', can_bo_chuc_nang: 'Cán bộ chức năng', can_bo_khoa: 'Cán bộ khoa' };

export function AccountImport({ file, rows, editedLines, pending, onFileChange, onRun, onSelect, selectedLine, disabled }: {
  file: File | null;
  rows: ImportRow[] | null;
  editedLines: Pick<ReadonlySet<number>, 'size' | 'has'>;
  pending: boolean;
  onFileChange: (file: File | null) => void;
  onRun: (action: 'preview' | 'commit') => Promise<void>;
  onSelect: (row: ImportRow) => void;
  selectedLine?: number;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const guide = useRef<HTMLDialogElement>(null);
  const confirmation = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const busy = pending || disabled;

  const canCommit = !!rows?.length && rows.every(({ errors }) => errors.length === 0);

  return <section className="surface activity-detail account-import" aria-labelledby="account-import-title">
      <div className="activity-detail-section-heading">
        <h2 id="account-import-title">Danh sách tải lên</h2>
        <button type="button" className="button button-outline" aria-haspopup="dialog" onClick={() => guide.current?.showModal()}>Hướng dẫn</button>
      </div>
      <dialog ref={guide} className="surface face-guide" aria-labelledby="account-import-guide-title">
        <h2 id="account-import-guide-title">Hướng dẫn</h2>
        <p>Hàng đầu tiên gồm 6 cột: STT, Mã số định danh, Họ và tên, Email, Khoa, Vai trò. Thêm cột Đơn vị công tác ở cuối nếu danh sách có cán bộ chức năng. Nhập mã đơn vị, ví dụ <code>CTSV</code>. Hệ thống tự đánh lại STT và lấy hai chữ số đầu của mã sinh viên để xác định khóa học. Vai trò nhận mã <code>sinh_vien</code>, <code>staff</code>, <code>can_bo_chuc_nang</code>, <code>can_bo_khoa</code> hoặc tên tương ứng: Sinh viên, Quản lý, Cán bộ chức năng, Cán bộ khoa.</p>
        <p>Chọn tệp .xlsx hoặc PDF có bảng kẻ ô và văn bản chọn được. Tối đa {accountImportMaxAccounts} tài khoản và {accountImportMaxMiB} MiB mỗi tệp. PDF tối đa {accountImportMaxPdfPages} trang. Lưu các ô Excel ở dạng văn bản. Cột Khoa dùng mã trong danh mục Khoa và có thể để trống trừ khi vai trò là <code>can_bo_khoa</code>.</p>
        <form method="dialog" className="face-guide-actions"><button className="button button-primary" type="submit">Đóng</button></form>
      </dialog>
      <dialog ref={confirmation} className="surface face-guide" aria-labelledby="account-import-confirmation-title">
        <h2 id="account-import-confirmation-title">Xác nhận nhập tài khoản</h2>
        <p>Bạn có muốn tạo {rows?.length ?? 0} tài khoản từ tệp đã kiểm tra?</p>
        {editedLines.size > 0 && <ul className="account-import-edits" aria-label="Các dòng đã chỉnh sửa">
          {rows?.map(({ line }, index) => editedLines.has(line) && <li key={line}>Đã chỉnh sửa dữ liệu ở STT {index + 1}.</li>)}
        </ul>}
        <form method="dialog" className="face-guide-actions">
          <button className="button button-outline" type="submit">Quay lại</button>
          <button className="button button-primary" type="button" disabled={busy || !canCommit} onClick={() => {
            confirmation.current?.close();
            void onRun('commit');
          }}>Xác nhận</button>
        </form>
      </dialog>
      <form onSubmit={(event) => { event.preventDefault(); void onRun('preview'); }}>
        <input ref={input} aria-label="Tệp tài khoản" hidden type="file" accept=".xlsx,.pdf" disabled={busy} onChange={(event) => {
          const selected = event.target.files?.[0] ?? null;
          event.target.value = '';
          if (!selected) return;
          if (!/\.(xlsx|pdf)$/i.test(selected.name)) {
            toast('error', 'Chọn tệp Excel (.xlsx) hoặc PDF.');
            return;
          }
          if (selected.size > accountImportMaxMiB * 1024 * 1024) {
            toast('error', `Tệp vượt quá dung lượng ${accountImportMaxMiB} MiB.`);
            return;
          }
          onFileChange(selected);
        }} />
        <div className="activity-plan-upload">
          <input aria-label="Tên tệp tài khoản" readOnly value={file?.name ?? ''} placeholder="Chọn tệp tài khoản" title={file?.name} />
          <button type="button" className="button button-outline" disabled={busy} onClick={() => input.current?.click()}>Tải lên</button>
          <button type="submit" className="button button-outline" disabled={busy || !file}>Kiểm tra</button>
          <button type="button" className="button button-outline activity-danger" disabled={busy || !file} onClick={() => onFileChange(null)}>Gỡ</button>
        </div>
        <div className="surface workspace-table" role="region" aria-label="Kết quả kiểm tra tệp" tabIndex={0}>
          <table><thead><tr><th scope="col">STT</th><th scope="col">Mã số định danh</th><th scope="col">Họ và tên</th><th scope="col">Email</th><th scope="col">Khoa</th><th scope="col">Vai trò</th><th scope="col">Đơn vị công tác</th><th scope="col">Khóa học</th><th scope="col">Kết quả</th></tr></thead>
            <tbody>{rows?.length ? rows.map((row, index) => <tr key={row.line} data-selected={selectedLine === row.line || undefined}>
              <td>{index + 1}</td><td><button type="button" className="text-button" aria-pressed={selectedLine === row.line}
                disabled={busy} onClick={() => onSelect(row)}>{row.username || `Tài khoản số ${index + 1}`}</button></td>
              <td>{row.name}</td><td>{row.email}</td><td>{row.facultyName ?? (row.faculty ? 'Không tìm thấy khoa' : 'Chưa gán')}</td><td>{roles[row.role] ?? 'Chưa hợp lệ'}</td><td>{row.departmentName ?? (row.department || '—')}</td><td>{row.cohortName ?? '—'}</td><td>{row.errors.join(' ') || 'Hợp lệ'}</td>
            </tr>) : <tr><td colSpan={9}>Chưa có tài khoản nào.</td></tr>}</tbody>
          </table>
        </div>
        <div className="face-guide-actions">
          <button type="button" className="button button-primary" disabled={busy || !canCommit} aria-haspopup="dialog" onClick={() => confirmation.current?.showModal()}>Xác nhận</button>
        </div>
      </form>
    </section>;
}

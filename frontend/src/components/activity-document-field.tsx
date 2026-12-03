'use client';

import { DialogCloseButton } from './dialog-close-button';

import { useId, useRef, useState } from 'react';
import { Icon } from './icon';
import { useToast } from './toast';

export type ActivityDocument = { file: File; url: string };

type PreviewSheet = { name: string; rows: string[][]; truncated: boolean };

export async function requestActivitySpreadsheet<T>(file: File, preview = false): Promise<T> {
  const form = new FormData();
  form.set('plan', file);
  const response = await fetch(`/api/backend/activities/spreadsheet${preview ? '?preview=1' : ''}`, { method: 'POST', body: form });
  if (!response.ok) {
    const failure = await response.json().catch(() => null) as { message?: unknown } | null;
    throw new Error(typeof failure?.message === 'string' ? failure.message : 'Không thể đọc tệp Excel.');
  }
  return response.json() as Promise<T>;
}

export function ActivityDocumentField({ label, documentLabel, savedName, savedUrl, selected, removed, onSelect, onRemove, onReadPlan, readingPlan }: {
  label: string; documentLabel: string; savedName?: string | null; savedUrl?: string | null;
  selected: ActivityDocument | null; removed: boolean;
  onReadPlan?: (file: File) => void; readingPlan?: boolean;
  onSelect: (document: ActivityDocument | null) => void; onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);
  const previewTitle = useId();
  const toast = useToast();
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [sheets, setSheets] = useState<PreviewSheet[]>([]);
  const [previewName, setPreviewName] = useState('');
  const name = selected?.file.name ?? (removed ? '' : savedName ?? '');
  const pdf = /\.pdf$/i.test(name);
  const preview = selected?.url ?? (!removed && savedUrl ? savedUrl + (pdf ? '?preview=1' : '') : null);

  async function openSpreadsheet() {
    if (!preview || loadingPreview) return;
    setLoadingPreview(true);
    try {
      let file = selected?.file;
      if (!file) {
        const response = await fetch(preview, { cache: 'no-store' });
        if (!response.ok) throw new Error('Không thể tải tệp để xem trước.');
        file = new File([await response.blob()], name);
      }
      const result = await requestActivitySpreadsheet<{ sheets: PreviewSheet[] }>(file, true);
      setSheets(result.sheets);
      setPreviewName(name);
      previewDialog.current?.showModal();
    } catch (error) {
      toast('error', error instanceof Error ? error.message : 'Không thể mở bản xem trước.');
    } finally { setLoadingPreview(false); }
  }

  return <div className="field">
    <span className="field-label">{label}</span>
    <input ref={input} type="file" hidden accept=".pdf,.xls,.xlsx" aria-label={`Chọn tệp ${documentLabel}`} onChange={(event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      if (!/\.(pdf|xls|xlsx)$/i.test(file.name) || !file.size || file.size > 5 * 1024 * 1024) {
        toast('error', 'Chọn tệp PDF, XLS hoặc XLSX hợp lệ, tối đa 5 MB.');
        return;
      }
      onSelect({ file, url: URL.createObjectURL(/\.pdf$/i.test(file.name) ? file.slice(0, file.size, 'application/pdf') : file) });
    }} />
    <div className="activity-plan-upload">
      <input aria-label={`Tên tệp ${documentLabel}`} readOnly value={name} placeholder={`Chọn tệp ${documentLabel}`} title={name} />
      <div className="activity-file-actions">
        <button type="button" className="button button-outline" aria-label={`Tải lên tệp ${documentLabel}`} title="Tải lên"
          onClick={() => input.current?.click()}><Icon name="upload" /></button>
        {preview && pdf ? <a className="button button-outline" href={preview} aria-label={`Xem tệp ${documentLabel}`} title="Xem"
          target="_blank" rel="noopener noreferrer"><Icon name="eye" /></a>
          : <button type="button" className="button button-outline" aria-label={`Xem tệp ${documentLabel}`} title="Xem"
            disabled={!preview || loadingPreview} aria-busy={loadingPreview} onClick={() => void openSpreadsheet()}><Icon name="eye" /></button>}
        <button type="button" className="button button-outline activity-danger" aria-label={`Gỡ tệp ${documentLabel}`} title="Gỡ" disabled={!name}
          onClick={() => { if (selected) onSelect(null); else onRemove(); }}><Icon name="close" /></button>
        {onReadPlan && <button type="button" className="button button-outline" aria-label="Đọc tệp kế hoạch"
          title="Đọc tệp kế hoạch Excel theo mẫu" disabled={!selected || !/\.xlsx$/i.test(name) || readingPlan}
          aria-busy={readingPlan} onClick={() => { if (selected) onReadPlan(selected.file); }}><Icon name="check" /></button>}
      </div>
    </div>
    <p className="field-hint">PDF, XLS hoặc XLSX · Tối đa 5 MB</p>
    <dialog ref={previewDialog} className="surface face-guide activity-spreadsheet-dialog" aria-labelledby={previewTitle}>
      <div className="activity-detail-section-heading">
        <h2 id={previewTitle}>Xem trước {previewName}</h2>
        <DialogCloseButton onClose={() => previewDialog.current?.close()} />
      </div>
      {sheets.map((sheet) => <section key={sheet.name} className="activity-spreadsheet-sheet">
        <h3>{sheet.name}</h3>
        {sheet.rows.length ? <div className="workspace-table" role="region" aria-label={sheet.name} tabIndex={0}>
          <table><tbody>{sheet.rows.map((row, index) => <tr key={index}>
            {row.map((cell, column) => <td key={column}>{cell}</td>)}
          </tr>)}</tbody></table>
        </div> : <p>Trang tính trống.</p>}
        {sheet.truncated && <p className="field-hint">Bản xem trước hiển thị tối đa 10 trang tính, 100 dòng và 20 cột mỗi trang.</p>}
      </section>)}
    </dialog>
  </div>;
}

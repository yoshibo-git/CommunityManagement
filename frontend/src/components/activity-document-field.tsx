'use client';

import { DialogCloseButton } from './dialog-close-button';

import { useId, useRef, useState } from 'react';
import { Icon } from './icon';
import { useToast } from './toast';
import { taskEvidenceMaxMiB } from '@/lib/task-evidence-limits';

export type ActivityDocument = { file: File; url: string };

type PreviewSheet = { name: string; rows: string[][]; truncated: boolean };
const browserPreviewTypes: Record<string, string> = {
  '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
};

export async function requestActivitySpreadsheet<T>(file: File, preview = false, evidence = false): Promise<T> {
  const form = new FormData();
  form.set(evidence ? 'evidence' : 'plan', file);
  const endpoint = evidence ? 'evidence-spreadsheet-preview' : `spreadsheet${preview ? '?preview=1' : ''}`;
  const response = await fetch(`/api/backend/activities/${endpoint}`, { method: 'POST', body: form });
  if (!response.ok) {
    const failure = await response.json().catch(() => null) as { message?: unknown } | null;
    throw new Error(typeof failure?.message === 'string' ? failure.message : 'Không thể đọc tệp Excel.');
  }
  return response.json() as Promise<T>;
}

async function resolveDocumentFile(name: string, preview: string | null, errorMessage: string, selected?: ActivityDocument | null) {
  if (selected?.file) return selected.file;
  if (!preview) throw new Error(errorMessage);
  const response = await fetch(preview, { cache: 'no-store' });
  if (!response.ok) throw new Error(errorMessage);
  return new File([await response.blob()], name);
}

export function SpreadsheetPreview({ name, preview, label, selected, evidence = false }: {
  name: string; preview: string | null; label: string; selected?: ActivityDocument | null; evidence?: boolean;
}) {
  const previewDialog = useRef<HTMLDialogElement>(null);
  const previewTitle = useId();
  const toast = useToast();
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [sheets, setSheets] = useState<PreviewSheet[]>([]);
  const trigger = useRef<HTMLButtonElement>(null);

  async function openSpreadsheet() {
    if (!preview || loadingPreview) return;
    setLoadingPreview(true);
    try {
      const file = await resolveDocumentFile(name, preview, 'Không thể tải tệp để xem trước.', selected);
      const result = await requestActivitySpreadsheet<{ sheets: PreviewSheet[] }>(file, true, evidence);
      if (!result.sheets.length) throw new Error('Tệp không có trang tính để xem.');
      setSheets(result.sheets);
      previewDialog.current?.showModal();
    } catch (error) {
      toast('error', error instanceof Error ? error.message : 'Không thể mở bản xem trước.', trigger.current?.closest('dialog'));
    } finally { setLoadingPreview(false); }
  }
  return <>
    <button ref={trigger} type="button" className="button button-outline" aria-label={label} title="Xem"
      disabled={!preview || loadingPreview} aria-busy={loadingPreview} aria-haspopup="dialog" onClick={() => void openSpreadsheet()}>
      <Icon name="eye" />{loadingPreview && 'Đang mở…'}
    </button>
    <dialog ref={previewDialog} className="surface face-guide activity-spreadsheet-dialog" aria-labelledby={previewTitle} onClose={() => setSheets([])}>
      <div className="activity-detail-section-heading">
        <h2 id={previewTitle}>Xem trước {name}</h2>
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
  </>;
}

export function ActivityDocumentField({ label, documentLabel, savedName, savedUrl, selected, removed, onSelect, onRemove, onReadPlan, readingPlan,
  evidence = false, external = false, disabled = false }: {
  label: string; documentLabel: string; savedName?: string | null; savedUrl?: string | null;
  selected: ActivityDocument | null; removed: boolean;
  onReadPlan?: (file: File) => void | Promise<void>; readingPlan?: boolean;
  onSelect: (document: ActivityDocument | null) => void; onRemove: () => void;
  evidence?: boolean; external?: boolean; disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [fetchingPlan, setFetchingPlan] = useState(false);
  const name = selected?.file.name ?? (removed ? '' : savedName ?? '');
  const pdf = /\.pdf$/i.test(name);
  const image = (external || evidence) && /\.(jpe?g|png|webp)$/i.test(name);
  const openInBrowser = external || pdf || image;
  const officeDownload = evidence && /\.(docx?|pptx?)$/i.test(name);
  const accept = external ? '.jpg,.jpeg,.png,.pdf' : evidence ? '.doc,.docx,.xls,.xlsx,.ppt,.pptx,.pdf,.jpg,.jpeg,.png,.webp' : '.pdf,.xls,.xlsx';
  const hint = external ? 'JPG, JPEG, PNG hoặc PDF' : evidence ? 'Word, Excel, PowerPoint, PDF hoặc ảnh JPG, PNG, WebP' : 'PDF, XLS hoặc XLSX';
  const maxMiB = external ? 10 : evidence ? taskEvidenceMaxMiB : 5;
  const preview = selected?.url ?? (!removed && savedUrl ? savedUrl + (pdf ? '?preview=1' : '') : null);

  async function handleReadPlan() {
    if (!onReadPlan || !preview || !/\.xlsx$/i.test(name) || fetchingPlan || readingPlan) return;
    setFetchingPlan(true);
    try {
      const file = await resolveDocumentFile(name, preview, 'Không thể tải tệp kế hoạch.', selected);
      await onReadPlan(file);
    } catch (error) {
      toast('error', error instanceof Error ? error.message : 'Không thể đọc tệp kế hoạch.', input.current?.closest('dialog'));
    } finally { setFetchingPlan(false); }
  }

  return <div className="field">
    <span className="field-label">{label}</span>
    <input ref={input} type="file" hidden accept={accept} disabled={disabled} aria-label={`Chọn tệp ${documentLabel}`} onChange={(event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      if (!accept.split(',').includes(extension) || !file.size || file.size > maxMiB * 1024 * 1024) {
        toast('error', `Chọn tệp ${hint} hợp lệ, tối đa ${maxMiB} MB.`, input.current?.closest('dialog'));
        return;
      }
      const mime = browserPreviewTypes[extension];
      onSelect({ file, url: URL.createObjectURL(mime ? file.slice(0, file.size, mime) : file) });
    }} />
    <div className="activity-plan-upload">
      <input aria-label={`Tên tệp ${documentLabel}`} readOnly value={name} placeholder={`Chọn tệp ${documentLabel}`} title={name} />
      <div className="activity-file-actions">
        <button type="button" className="button button-outline" aria-label={`Tải lên tệp ${documentLabel}`} title="Tải lên"
          disabled={disabled}
          onClick={() => input.current?.click()}><Icon name="upload" /></button>
        {preview && openInBrowser ? <a className="button button-outline" href={preview} aria-label={`Xem tệp ${documentLabel}`} title="Xem"
          target="_blank" rel="noopener noreferrer"><Icon name="eye" /></a>
          : preview && officeDownload ? <a className="button button-outline" href={preview} download={name}
            aria-label={`Tải xuống tệp ${documentLabel}`} title="Tải xuống để mở tệp"><Icon name="download" /></a>
          : <SpreadsheetPreview key={preview} label={`Xem tệp ${documentLabel}`} name={name} preview={preview} selected={selected} evidence={evidence} />}
        <button type="button" className="button button-outline activity-danger" aria-label={`Gỡ tệp ${documentLabel}`} title="Gỡ" disabled={disabled || !name || (external && !selected)}
          onClick={() => { if (selected) onSelect(null); else onRemove(); }}><Icon name="close" /></button>
        {onReadPlan && <button type="button" className="button button-outline" aria-label="Đọc tệp kế hoạch"
          title="Đọc tệp kế hoạch Excel theo mẫu" disabled={disabled || !preview || !/\.xlsx$/i.test(name) || fetchingPlan || readingPlan}
          aria-busy={fetchingPlan || readingPlan} onClick={() => void handleReadPlan()}><Icon name="check" /></button>}
      </div>
    </div>
    <p className="field-hint">{hint} · Tối đa {maxMiB} MB</p>
  </div>;
}

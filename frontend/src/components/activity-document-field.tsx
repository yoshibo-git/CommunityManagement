'use client';

import { useRef } from 'react';
import { Icon } from './icon';
import { useToast } from './toast';

export type ActivityDocument = { file: File; url: string };

export function ActivityDocumentField({ label, documentLabel, savedName, savedUrl, selected, removed, onSelect, onRemove, showCheck }: {
  label: string; documentLabel: string; savedName?: string | null; savedUrl?: string | null;
  selected: ActivityDocument | null; removed: boolean;
  showCheck?: boolean;
  onSelect: (document: ActivityDocument | null) => void; onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const name = selected?.file.name ?? (removed ? '' : savedName ?? '');
  const pdf = /\.pdf$/i.test(name);
  const preview = selected?.url ?? (!removed && savedUrl ? savedUrl + (pdf ? '?preview=1' : '') : null);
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
        {preview ? <a className="button button-outline" href={preview} aria-label={`Xem tệp ${documentLabel}`} title="Xem"
          target={pdf ? '_blank' : undefined} rel={pdf ? 'noopener noreferrer' : undefined} download={pdf ? undefined : name}><Icon name="eye" /></a>
          : <button type="button" className="button button-outline" aria-label={`Xem tệp ${documentLabel}`} title="Xem" disabled><Icon name="eye" /></button>}
        <button type="button" className="button button-outline activity-danger" aria-label={`Gỡ tệp ${documentLabel}`} title="Gỡ" disabled={!name}
          onClick={() => { if (selected) onSelect(null); else onRemove(); }}><Icon name="close" /></button>
        {showCheck && <button type="button" className="button button-outline" aria-label="Kiểm tra tệp kế hoạch"
          title="Kiểm tra · Chưa khả dụng" disabled><Icon name="check" /></button>}
      </div>
    </div>
    <p className="field-hint">PDF, XLS hoặc XLSX · Tối đa 5 MB</p>
  </div>;
}

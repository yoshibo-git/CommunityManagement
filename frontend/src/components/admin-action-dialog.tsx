'use client';

import { useState, type RefObject } from 'react';

export function AdminActionDialog({ dialog, title, message, onConfirm }: {
  dialog: RefObject<HTMLDialogElement | null>;
  title: string;
  message: string;
  onConfirm: () => Promise<string | null>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return <dialog ref={dialog} className="surface face-guide" aria-label={title} onClose={() => setError(null)}
    onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <h2>{title}</h2>
    <p>{message}</p>
    {error && <p role="alert">{error}</p>}
    <div className="face-guide-actions">
      <button type="button" className="button button-outline" disabled={pending} onClick={() => dialog.current?.close()}>Hủy</button>
      <button type="button" className="button button-outline activity-danger" disabled={pending} onClick={async () => {
        if (pending) return;
        setError(null);
        setPending(true);
        try {
          const failure = await onConfirm();
          if (failure) setError(failure);
          else dialog.current?.close();
        } catch {
          setError('Không thể kết nối dịch vụ.');
        } finally {
          setPending(false);
        }
      }}>{pending ? 'Đang xử lý…' : title}</button>
    </div>
  </dialog>;
}

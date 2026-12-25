'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { TaskTiming } from '@/lib/workspace';
import { displayDate } from '@/lib/officer-activities';
import { useToast } from './toast';
import { SelectField } from './select-field';
import styles from './task-list.module.css';

type Candidate = { id_nguoi_dung: number; ten_dang_nhap: string; ho_ten: string };
const vietnamTime = (ms: number) => new Date(ms + 7 * 3600000).toISOString().slice(0, 16);

function Replacement({ leader }: { leader: boolean }) {
  const [search, setSearch] = useState('');
  const [people, setPeople] = useState<Candidate[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/backend/activities/assignees?search=${encodeURIComponent(search)}${leader ? '&role=leader' : ''}`,
          { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error();
        const rows = await response.json() as Candidate[];
        if (!controller.signal.aborted) setPeople(rows);
      } catch { if (!controller.signal.aborted) setError(true); }
    }, 250);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [search, leader]);
  return <>
    <label className="field">Tìm người thay thế
      <input type="search" placeholder="Mã hoặc họ tên" maxLength={100} value={search}
        onChange={e => { setSearch(e.target.value); setPeople(undefined); setError(false); }} />
    </label>
    <label className="field">Người nhận nhiệm vụ
      <SelectField name="replacementId" required key={search} defaultValue="">
        <option value="">{error ? 'Không thể tải danh sách' : !people ? 'Đang tìm…' : people.length ? 'Chọn người thay thế' : 'Không tìm thấy người phù hợp'}</option>
        {people?.map(person => <option key={person.id_nguoi_dung} value={person.id_nguoi_dung}>{person.ten_dang_nhap} — {person.ho_ten}</option>)}
      </SelectField>
    </label>
  </>;
}

export function TaskChangeForm({ endpoint, intent, accepted, manager, leader, change, requestLimit, deadlineAt, saving, setSaving }: TaskTiming & {
  intent?: 'transfer' | 'extension'; accepted: boolean; endpoint: string; manager: boolean; leader: boolean; saving: boolean; setSaving: (value: boolean) => void;
}) {
  const [action, setAction] = useState<'transfer' | 'extension' | 'approved' | 'rejected' | undefined>(intent);
  const router = useRouter();
  const toast = useToast();
  if (!requestLimit || !deadlineAt || (manager && !change)) return null;
  const pending = change?.status === 'pending';
  const transfer = change?.kind === 'transfer';
  const limit = Date.parse(requestLimit);
  const earliest = Math.floor(Date.parse(deadlineAt) / 60000) * 60000 + 60000;
  const latest = limit - 60000;
  const reassigning = manager && transfer && pending;
  const chooseReplacement = manager && transfer && action === 'approved';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !action || (manager && !pending)) return;
    const dialog = event.currentTarget.closest('dialog');
    const form = new FormData(event.currentTarget);
    const reason = String(form.get('reason') ?? '').trim();
    if ((!manager || action === 'rejected') && !reason) return toast('error', 'Vui lòng nhập lý do.', dialog);
    const deadline = action === 'extension' ? Date.parse(`${form.get('deadline')}:00+07:00`) : undefined;
    if (deadline !== undefined && !(deadline >= earliest && deadline > Date.now() && deadline < limit)) {
      toast('error', 'Chọn hạn mới trong tương lai, sau hạn hiện tại và trước mốc giới hạn.', dialog);
      return;
    }
    const payload = manager
      ? { decision: action, reason: reason || undefined, replacementId: chooseReplacement ? Number(form.get('replacementId')) : undefined }
      : { kind: action, reason, deadlineAt: deadline === undefined ? undefined : new Date(deadline).toISOString() };
    setSaving(true);
    try {
      const response = await fetch(manager ? `${endpoint}/${change?.id}/decision` : endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => null) as { message?: string } | null;
        toast('error', failure?.message || 'Không thể xử lý yêu cầu.', dialog);
        return;
      }
      dialog?.close();
      toast('success', manager ? 'Đã xử lý yêu cầu.' : action === 'transfer' ? 'Đã từ chối nhiệm vụ.' : 'Đã gửi yêu cầu cho nhân viên quản lý.');
      router.refresh();
    } catch { toast('error', 'Không thể gửi yêu cầu. Hãy tải lại để kiểm tra.', dialog); }
    finally { setSaving(false); }
  }

  return <section className={intent ? undefined : reassigning ? styles.reassignment : 'record-register'}>
    {!intent && change && <>
      <h3>{transfer ? 'Phân công lại nhiệm vụ' : 'Gia hạn nhiệm vụ'}{reassigning
        ? <span>Chờ xử lý</span>
        : ` · ${pending ? 'Chờ xử lý' : change.status === 'approved' ? 'Đã duyệt' : 'Bị từ chối'}`}</h3>
      <p>Lý do gửi yêu cầu: {change.reason}</p>
      {change.deadlineAt && <p>Hạn đề xuất: {displayDate(change.deadlineAt)}</p>}
      {change.response && <p>Phản hồi: {change.response}</p>}
      {pending && !manager && <p>Trong khi chờ duyệt, bạn vẫn phụ trách nhiệm vụ theo hạn hiện tại.</p>}
    </>}
    {!intent && !chooseReplacement && <div className="form-actions">
      {manager && pending && <>
        <button type="button" className="button button-outline" disabled={saving} onClick={() => setAction('approved')}>{transfer ? 'Chọn người thay thế' : 'Duyệt gia hạn'}</button>
        {!transfer && <button type="button" className="button button-outline activity-danger" disabled={saving} onClick={() => setAction('rejected')}>Từ chối yêu cầu</button>}
      </>}
      {!manager && !pending && !intent && <>
        {!accepted && <button type="button" className="button button-outline" disabled={saving} onClick={() => setAction('transfer')}>Từ chối nhiệm vụ</button>}
        {accepted && earliest <= latest && <button type="button" className="button button-outline" disabled={saving} onClick={() => setAction('extension')}>Xin gia hạn</button>}
      </>}
    </div>}
    {action && <form key={action} onSubmit={submit} className={intent || chooseReplacement ? undefined : 'record-register'}>
      {!intent && action === 'transfer' && <p>Sau khi xác nhận, bạn sẽ không còn phụ trách nhiệm vụ này.</p>}
      {action === 'extension' && <label className="field">Hạn đề xuất
        <input type="datetime-local" name="deadline" required min={vietnamTime(earliest)} max={vietnamTime(latest)} disabled={saving} />
        <small>Muộn nhất {displayDate(new Date(latest).toISOString())}</small>
      </label>}
      {chooseReplacement && <Replacement leader={leader} />}
      <label className="field">{action === 'approved' ? 'Phản hồi (không bắt buộc)' : action === 'transfer' ? 'Lý do từ chối' : 'Lý do'}
        <textarea name="reason" rows={3} required={action !== 'approved'} maxLength={1000} disabled={saving} />
      </label>
      <div className="form-actions">
        {!intent && <button className="button button-outline" type="button" disabled={saving} onClick={() => setAction(undefined)}>Quay lại</button>}
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Đang xử lý…' : intent ? 'Xác nhận' : action === 'transfer' ? 'Xác nhận từ chối' : !manager ? 'Gửi yêu cầu' :
          action === 'rejected' ? 'Xác nhận từ chối' : transfer ? 'Xác nhận chuyển giao' : 'Xác nhận gia hạn'}</button>
      </div>
    </form>}
  </section>;
}

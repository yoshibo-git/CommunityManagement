'use client';

import { useRef, useState } from 'react';
import { DateTimeField } from './date-time-field';
import { Icon } from './icon';

const timeError = 'Thời gian dự kiến phải nằm trong tương lai.';

export function ProposalForm() {
  const requestId = useRef<string | null>(null);
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [planName, setPlanName] = useState('');
  const [invalidTime, setInvalidTime] = useState(false);
  const [invalidPlan, setInvalidPlan] = useState(false);
  const [received, setReceived] = useState(false);
  function validateTime(form: HTMLFormElement) {
    const value = form.querySelector<HTMLInputElement>('[name="proposedAt"]')?.value;
    const invalid = !!value && Date.parse(value) <= Date.now();
    setInvalidTime(invalid);
    return !invalid;
  }

  if (received) return <section className="surface proposal-success" role="status"><Icon name="check" /><h2>Đã tiếp nhận đề xuất</h2><p>Thông tin và tệp kế hoạch đã được gửi.</p></section>;
  return <form className="proposal-form" aria-busy={pending} onInvalidCapture={event => validateTime(event.currentTarget)} onSubmit={async (event) => {
    event.preventDefault();
    if (inFlight.current) return;
    const element = event.currentTarget;
    if (!validateTime(element)) {
      setError('');
      element.querySelector<HTMLInputElement>('input[type="date"]')?.focus();
      return;
    }
    const form = new FormData(element);
    const plan = form.get('plan');
    if (!(plan instanceof File) || !plan.size || plan.size > 5 * 1024 * 1024 || !/\.(pdf|xlsx?)$/i.test(plan.name)) {
      setInvalidPlan(true);
      setError('');
      event.currentTarget.querySelector<HTMLInputElement>('#proposal-plan')?.focus();
      return;
    }
    for (const [name, value] of form) if (value === '') form.delete(name);
    form.set('submissionId', requestId.current ??= crypto.randomUUID());
    inFlight.current = true;
    setPending(true);
    setError('');
    try {
      const response = await fetch('/api/backend/proposals/public', { method: 'POST', body: form });
      const result = await response.json();
      if (response.ok && result.received === true) setReceived(true);
      else if (result.message === timeError) {
        setInvalidTime(true);
        element.querySelector<HTMLInputElement>('input[type="date"]')?.focus();
      } else setError(typeof result.message === 'string' ? result.message : 'Không thể gửi đề xuất. Vui lòng kiểm tra thông tin và tệp.');
    } catch {
      setError('Không thể kết nối dịch vụ. Vui lòng thử lại.');
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }} aria-label="Đề xuất hoạt động">
    <fieldset id="don-vi" tabIndex={-1}><legend>Thông tin đơn vị</legend><p className="fieldset-description">Đơn vị đề xuất và thông tin để nhà trường liên hệ.</p><div className="form-grid">
      <div className="field"><label htmlFor="organizationName">Tên đơn vị <span aria-hidden="true">*</span></label><input id="organizationName" name="organizationName" maxLength={200} autoComplete="organization" placeholder="Ghi rõ tên đơn vị" required /></div>
      <div className="field"><label htmlFor="organizationType">Loại đơn vị</label><input id="organizationType" name="organizationType" maxLength={100} placeholder="Ví dụ: Doanh nghiệp, tổ chức xã hội" /></div>
      <div className="field"><label htmlFor="contactName">Người liên hệ</label><input id="contactName" name="contactName" maxLength={150} autoComplete="name" placeholder="Họ và tên người liên hệ" /></div>
      <div className="field"><label htmlFor="phone">Số điện thoại</label><input id="phone" name="phone" type="tel" maxLength={20} autoComplete="tel" placeholder="Số điện thoại liên hệ" /></div>
      <div className="field span-all"><label htmlFor="contactEmail">Email liên hệ</label><input id="contactEmail" name="contactEmail" type="email" maxLength={150} autoComplete="email" placeholder="Email để nhận thông tin phản hồi" /></div>
    </div></fieldset>
    <fieldset id="noi-dung-hoat-dong" tabIndex={-1}><legend>Nội dung hoạt động</legend><p className="fieldset-description">Giúp nhà trường hiểu rõ ý tưởng và kế hoạch của bạn.</p><div className="form-grid">
      <div className="field span-all"><label htmlFor="activityName">Tên hoạt động <span aria-hidden="true">*</span></label><input id="activityName" name="activityName" maxLength={255} placeholder="Điền vào tên hoạt động" required /></div>
      <div className="field span-all"><label htmlFor="description">Mô tả hoạt động</label><textarea id="description" name="description" maxLength={10000} rows={5} placeholder="Mục tiêu, nội dung chính, đối tượng tham gia và giá trị mang lại cho cộng đồng…" /></div>
      <div className="field span-all"><label htmlFor="location">Địa điểm dự kiến</label><textarea id="location" name="location" maxLength={2000} rows={2} placeholder="Địa điểm tổ chức hoạt động" /></div>
      <div className="field span-all"><DateTimeField label="Thời gian dự kiến" name="proposedAt" error={invalidTime ? timeError : undefined} onChange={() => setInvalidTime(false)} /></div>
    </div></fieldset>
    <fieldset id="ke-hoach" tabIndex={-1} className="proposal-submit"><legend>Kế hoạch và xác nhận</legend>
    <p className="fieldset-description">Vui lòng lập kế hoạch theo mẫu của nhà trường và tải tệp lên tại đây.</p>
    <div className="field">
      <label htmlFor="proposal-plan">Tệp kế hoạch hoạt động</label>
      <div className="proposal-upload">
        <span id="proposal-plan-hint" aria-live="polite" title={planName || undefined}>
          {planName || 'PDF, XLS, XLSX · Tối đa 5 MB'}
        </span>
        <div className="proposal-picker" title={planName ? 'Đổi tệp kế hoạch' : 'Tải tệp kế hoạch lên'}>
          <Icon name="upload" />
          <input id="proposal-plan" name="plan" type="file" accept=".pdf,.xls,.xlsx" required aria-invalid={invalidPlan || undefined}
            aria-describedby={invalidPlan ? 'proposal-plan-error' : 'proposal-plan-hint'} onChange={event => {
              setPlanName(event.target.files?.[0]?.name ?? '');
              setInvalidPlan(false);
            }} />
        </div>
        <a href="/api/activity-plan-template" download aria-label="Tải mẫu kế hoạch" title="Tải mẫu kế hoạch">
          <Icon name="download" /><span>Tải mẫu kế hoạch</span>
        </a>
      </div>
      {invalidPlan && <p className="form-error" id="proposal-plan-error" role="alert">Chọn tệp PDF, XLS hoặc XLSX, tối đa 5 MB.</p>}
    </div>
    <label className="checkbox-field"><input type="checkbox" name="confirmation" required /><span>Tôi xác nhận thông tin trong đề xuất là chính xác.</span></label>
    <p className="field-hint">Sau khi gửi, nhà trường tiếp nhận hồ sơ để xem xét. Việc tiếp nhận chưa xác nhận phê duyệt hoặc công bố.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="form-actions"><button className="button button-primary" type="submit" disabled={pending}>{pending ? 'Đang gửi…' : 'Gửi đề xuất'}</button></div>
    </fieldset>
  </form>;
}

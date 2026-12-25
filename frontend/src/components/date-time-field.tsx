'use client';

import { useEffect, useId, useState } from 'react';
import { SelectField } from './select-field';

const hours = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'));
const minutes = Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, '0'));

export function DateTimeField({ label, name, defaultValue, required, error, onChange, onValueChange, activityDate }: {
  label: string; name: string; defaultValue?: string | null; required?: boolean; onChange?: () => void;
  error?: string;
  activityDate?: string | null;
  onValueChange?: (value: string) => void;
}) {
  const id = useId();
  const local = defaultValue ? new Date(Date.parse(defaultValue) + 7 * 3600000).toISOString() : '';
  const initialDate = local.slice(0, 10);
  const initialHour = local.slice(11, 13);
  const initialMinute = local.slice(14, 16);
  const legacy = !!local && (!minutes.includes(initialMinute) || local.slice(17) !== '00.000Z');
  const [selectedDate, setDate] = useState(initialDate);
  const fixed = activityDate !== undefined;
  const timestamp = Date.parse(activityDate ?? '');
  const date = !fixed ? selectedDate : initialDate || (Number.isFinite(timestamp)
    ? new Date(timestamp + 7 * 3600000).toISOString().slice(0, 10) : '');
  const [hour, setHour] = useState(initialHour);
  const [minute, setMinute] = useState(legacy ? 'legacy' : initialMinute);
  const unchanged = legacy && date === initialDate && hour === initialHour;
  const hasInput = !!((!fixed && date) || hour || minute);
  const parsed = date && hour && minute !== 'legacy' && minutes.includes(minute)
    ? Date.parse(`${date}T${hour}:${minute}:00+07:00`) : NaN;
  const value = minute === 'legacy' && unchanged ? defaultValue
    : Number.isFinite(parsed) ? new Date(parsed).toISOString() : hasInput ? 'invalid' : '';
  useEffect(() => { onValueChange?.(value ?? ''); }, [onValueChange, value]);

  return <fieldset className="date-time-field" onChange={onChange}>
    <legend>{label}</legend>
    <div className="date-time-parts">
      {fixed ? <label className="field">Ngày<input readOnly value={date ? date.split('-').reverse().join('/') : 'Chưa có lịch'} /></label>
        : <label className="field" htmlFor={id}>Ngày<input id={id} type="date" value={date} aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined} required={required || hasInput}
        onChange={(event) => {
          const nextDate = event.target.value;
          setDate(nextDate);
          if (!nextDate) { setHour(''); setMinute(''); }
        }} /></label>}
      <label className="field">Giờ<SelectField value={hour} required={required || hasInput}
        onChange={(event) => setHour(event.target.value)}>
        <option value="">—</option>{hours.map((item) => <option key={item}>{item}</option>)}
      </SelectField></label>
      <label className="field">Phút<SelectField value={minute === 'legacy' && !unchanged ? '' : minute} required={required || hasInput}
        onChange={(event) => setMinute(event.target.value)}>
        <option value="">—</option>
        {unchanged && minute === 'legacy' && <option value="legacy">{initialMinute}</option>}
        {minutes.map((item) => <option key={item}>{item}</option>)}
      </SelectField></label>
    </div>
    {error && <p className="form-error" id={`${id}-error`} role="alert">{error}</p>}
    <input name={name} type="hidden" value={value ?? ''} />
  </fieldset>;
}

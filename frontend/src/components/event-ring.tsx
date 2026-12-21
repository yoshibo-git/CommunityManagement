'use client';

import { useState, type ReactNode } from 'react';
import styles from './workspace.module.css';

type Slice = { label: string; count: number; color: string };

export function EventRing({ slices, total, children }: {
  slices: Slice[]; total: number; children: ReactNode;
}) {
  const [active, setActive] = useState<number | null>(null);
  const selected = active === null ? undefined : slices[active];
  const percent = (n: number) => (n * 100 / total).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%';
  const stops = [];
  let sum = 0;
  for (const { count, color } of slices) {
    const start = sum;
    sum += count;
    stops.push(`${color} ${start * 100 / total}% ${sum * 100 / total}%`);
  }

  function locate(event: React.PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    const radius = Math.hypot(x, y);
    if (radius < 0.38 || radius > 0.5) return setActive(null);
    // CSS conic gradients start at twelve o'clock and run clockwise.
    let position = ((Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1) * total;
    for (const [index, slice] of slices.entries()) {
      position -= slice.count;
      if (position < 0) return setActive(index);
    }
  }

  return <div className={styles.chart}>
    <div className={`${styles.ring} ${styles.eventRing}`} style={{ background: `conic-gradient(${stops.join(', ')})` }}
      onPointerMove={locate} onPointerDown={locate} onPointerLeave={() => setActive(null)}>
      <div>{children}</div>
      {selected && <span className={styles.sliceInfo} role="tooltip">
        <strong>{selected.label}</strong>{selected.count} hoạt động · {percent(selected.count)}
      </span>}
    </div>
    <div className={styles.legend}>
      {slices.map(({ label, count, color }, index) => <button key={label} type="button"
        aria-label={`${label}, ${count} hoạt động, ${percent(count)}`} aria-pressed={active === index}
        onPointerEnter={() => setActive(index)} onPointerLeave={() => setActive(null)}
        onFocus={() => setActive(index)} onBlur={() => setActive(null)} onClick={() => setActive(index)}
        onKeyDown={event => { if (event.key === 'Escape') setActive(null); }}>
        <i style={{ background: color }} />{label}
      </button>)}
    </div>
  </div>;
}

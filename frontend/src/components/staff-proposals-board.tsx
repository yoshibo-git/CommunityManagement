'use client';

import Link from 'next/link';
import { useState } from 'react';
import { formatActivityDay } from '@/lib/workspace';
import { Icon } from './icon';
import list from './task-list.module.css';
import styles from './staff-proposals.module.css';

export type StaffProposalSummary = {
  id_de_xuat: number;
  ten_hoat_dong: string;
  thoi_gian_du_kien: string | null;
  trang_thai: string;
  don_vi_ben_ngoai: {
    ten_don_vi: string;
    loai_don_vi: string | null;
  };
  hoat_dong: {
    id_hoat_dong: number;
  } | null;
};

type StatusFilter = 'all' | 'pending' | 'processed';

export function StaffProposalsBoard({ proposals }: { proposals: StaffProposalSummary[] }) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');

  const pendingCount = proposals.filter((item) => item.trang_thai === 'pending').length;
  const processedCount = proposals.length - pendingCount;
  const keyword = search.trim().toLocaleLowerCase('vi');

  const visible = proposals.filter((item) => {
    const isPending = item.trang_thai === 'pending';
    if (filter === 'pending' && !isPending) return false;
    if (filter === 'processed' && isPending) return false;
    if (!keyword) return true;
    return [item.ten_hoat_dong, item.don_vi_ben_ngoai.ten_don_vi, item.don_vi_ben_ngoai.loai_don_vi ?? '']
      .some((value) => value.toLocaleLowerCase('vi').includes(keyword));
  });

  const filters: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: 'Tất cả', count: proposals.length },
    { key: 'pending', label: 'Chờ xử lý', count: pendingCount },
    { key: 'processed', label: 'Đã xử lý', count: processedCount },
  ];

  return (
    <div className={styles.board}>
      <div className={styles.controls}>
        <div className={styles.filterGroup} role="group" aria-label="Lọc theo trạng thái đề xuất">
          {filters.map(({ key, label, count }) => (
            <button
              key={key}
              type="button"
              className={styles.filterTab}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              <span>{label}</span>
              <span className={styles.filterCount}>{count}</span>
            </button>
          ))}
        </div>

        <div className={styles.searchWrap} role="search">
          <Icon name="search" />
          <input
            type="search"
            aria-label="Tìm đề xuất hoạt động"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tìm tên hoạt động hoặc đơn vị gửi"
          />
        </div>
      </div>

      <section className={list.panel} aria-label="Danh sách đề xuất">
        <header>
          <h2>Danh sách đề xuất</h2>
          <span role="status">{visible.length} / {proposals.length} đề xuất</span>
        </header>
        {visible.length ? (
          <>
            <div className={`${list.columns} ${styles.layout}`} aria-hidden="true">
              <span>Hoạt động</span><span>Đơn vị gửi đề xuất</span><span>Trạng thái</span><span>Thao tác</span>
            </div>
            {visible.map((item) => {
              const pending = item.trang_thai === 'pending';
              const href = item.hoat_dong
                ? `/system?view=activities&activity=${item.hoat_dong.id_hoat_dong}`
                : pending
                  ? `/system?view=activities&editor=new&proposal=${item.id_de_xuat}`
                  : null;

              const action = item.hoat_dong ? 'Xem hoạt động' : 'Chuẩn bị hồ sơ';
              return (
                <article key={item.id_de_xuat} className={`${list.row} ${styles.layout}`}>
                  <div>
                    <h3>{item.ten_hoat_dong}</h3>
                    {item.thoi_gian_du_kien && (
                      <p><time dateTime={item.thoi_gian_du_kien}>{formatActivityDay(item.thoi_gian_du_kien)}</time></p>
                    )}
                  </div>
                  <div className={list.assignee}>
                    <span>Đơn vị gửi đề xuất</span>
                    {item.don_vi_ben_ngoai.ten_don_vi}
                    {item.don_vi_ben_ngoai.loai_don_vi && <small>{item.don_vi_ben_ngoai.loai_don_vi}</small>}
                  </div>
                  <div className={list.states}>
                    <span className={styles.statusPill} data-status={pending ? 'pending' : 'approved'}>
                      {pending ? 'Chờ xử lý' : 'Đã xử lý'}
                    </span>
                  </div>
                  <div className={list.actions}>
                    {href ? (
                      <Link className={`button button-primary ${styles.action}`} href={href} prefetch={false}
                        aria-label={`${action} · ${item.ten_hoat_dong}`}>
                        {action}
                      </Link>
                    ) : <span className="field-hint">Chưa liên kết hoạt động</span>}
                  </div>
                </article>
              );
            })}
          </>
        ) : (
          <div className="surface workspace-empty">
            <Icon name="document" />
            <p>Không có đề xuất phù hợp với điều kiện lọc hiện tại.</p>
            {(filter !== 'all' || search) && (
              <button
                type="button"
                className="button button-outline"
                onClick={() => {
                  setFilter('all');
                  setSearch('');
                }}
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

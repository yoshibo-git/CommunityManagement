'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AdminActionDialog } from './admin-action-dialog';
import { AttendanceConfiguration, AttendanceSessionFields } from './attendance-configuration';
import { DateTimeField } from './date-time-field';
import { ActivityDocumentField, requestActivitySpreadsheet, type ActivityDocument } from './activity-document-field';
import { SelectField } from './select-field';
import { Icon } from './icon';
import { ActivityImageDialog } from './activity-media';
import { LocationPicker } from './location-picker';
import { useToast } from './toast';
import styles from './activity-editor.module.css';
import workspace from './workspace.module.css';
import { assignmentKey, readAssignments, type Assignment } from '@/lib/activity-draft';
import { isActivityPublicationExpired, type SystemActivity } from '@/lib/workspace';

type Draft = { contact?: Record<string, string | null>; proposedAt?: string | null; id?: number; status: string; editable: boolean; canPublish?: boolean; external?: boolean; revision?: string; imageUrl?: string | null; imageName?: string | null; planUrl?: string | null; planName?: string | null; locationNote?: string | null; name: string; description: string | null; startAt: string | null; endAt: string | null; location: string | null; latitude: number | null; longitude: number | null; capacity: number | null; points: number; scope?: string | null; facultyId?: string | null; cohortIds?: number[]; reviewStatus?: string | null; reviewId?: number | null; letterName?: string | null };
type ScopeOptions = { faculties: { id_khoa: string; ten_khoa: string }[]; cohorts: { id_khoa_hoc: number; ten_khoa_hoc: string }[] };
type ImportedPlan = Pick<Draft, 'name' | 'description' | 'startAt' | 'endAt' | 'location' | 'locationNote' | 'capacity' | 'points' | 'scope' | 'facultyId' | 'cohortIds'> & {
  assignments: Omit<Assignment, 'key'>[];
};
const empty: Draft = { status: 'draft', editable: true, name: '', description: '', startAt: null, endAt: null, location: '', latitude: null, longitude: null, capacity: null, points: 0 };
const attendanceTypes = [['check_in', 'Check-in'], ['check_out', 'Check-out']] as const;
const proposalDateTime = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const draftFields = (draft: Draft | null) => draft && [
  draft.name.trim(), draft.description?.trim() || null, draft.location ?? '', draft.locationNote?.trim() || null,
  draft.latitude, draft.longitude, draft.capacity, draft.scope || null, draft.facultyId || null,
  [...(draft.cohortIds ?? [])].sort((first, second) => first - second),
];

async function readDraft(id: number | null, signal?: AbortSignal, proposalId?: number): Promise<Draft & { assignments?: Assignment[] }> {
  if (!id && proposalId) {
    const response = await fetch(`/api/backend/proposals/${proposalId}`, { signal, cache: 'no-store' });
    if (!response.ok) throw new Error('Không thể tải đề xuất.');
    const proposal = await response.json() as { ten_hoat_dong: string; mo_ta: string | null; dia_diem: string | null; thoi_gian_du_kien: string | null; planName: string; planUrl: string; ben_lien_he: string | null; email_lien_he: string | null; so_dien_thoai: string | null; don_vi_ben_ngoai: { ten_don_vi: string; loai_don_vi: string | null }; hoat_dong: unknown; trang_thai: string };
    if (proposal.hoat_dong || proposal.trang_thai !== 'pending') throw new Error('Đề xuất đã được xử lý.');
    return { ...empty, external: true, name: proposal.ten_hoat_dong, description: proposal.mo_ta, location: proposal.dia_diem,
      proposedAt: proposal.thoi_gian_du_kien, planName: proposal.planName, planUrl: proposal.planUrl,
      contact: {
        'Tên đơn vị': proposal.don_vi_ben_ngoai.ten_don_vi,
        'Loại đơn vị': proposal.don_vi_ben_ngoai.loai_don_vi,
        'Người liên hệ': proposal.ben_lien_he,
        'Email': proposal.email_lien_he,
        'Số điện thoại': proposal.so_dien_thoai,
      } };
  }
  if (!id) return { ...empty };
  const response = await fetch(`/api/backend/activities/${id}/editor`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Không thể tải hoạt động hoặc bạn không có quyền truy cập.');
  return response.json();
}
export function ActivityEditor({ actorId, id, openConfiguration = false, savedActivity, serverTime, proposalId, retryId }: {
  retryId?: number;
  actorId: number; id: number | null; openConfiguration?: boolean; savedActivity?: SystemActivity; serverTime: string; proposalId?: number;
}) {
  const router = useRouter();
  const formId = useId();
  const editorForm = useRef<HTMLFormElement>(null);
  const toast = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [originalDraft, setOriginalDraft] = useState<Draft | null>(null);
  const [formStart, setFormStart] = useState('');
  const [formEnd, setFormEnd] = useState('');
  const [originalAssignments, setOriginalAssignments] = useState<Assignment[]>([]);
  const [tab, setTab] = useState(openConfiguration ? 'configuration' : proposalId ? 'organization' : 'information');
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [accounts, setAccounts] = useState<{ id_nguoi_dung: number; ten_dang_nhap: string; ho_ten: string }[]>([]);
  const [leaders, setLeaders] = useState<typeof accounts>([]);
  const [loadedSearch, setLoadedSearch] = useState<string>();
  const [search, setSearch] = useState('');
  const lookupPending = loadedSearch !== search;
  const [locationSearch, setLocationSearch] = useState('');
  const [error, setError] = useState('');
  const [lookupFailed, setLookupFailed] = useState(false);
  const [draftFailed, setDraftFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [readingPlan, setReadingPlan] = useState(false);
  const [planVersion, setPlanVersion] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [pointsInput, setPointsInput] = useState('0');
  const leaveDialog = useRef<HTMLDialogElement>(null);
  const submitReviewDialog = useRef<HTMLDialogElement>(null);
  const publishDialog = useRef<HTMLDialogElement>(null);
  const leaveTarget = useRef<URL | null>(null);
  const leaveConfirmed = useRef(false);
  const submissionId = useRef<string | null>(null);
  const [assignmentDirty, setAssignmentDirty] = useState(false);
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [plan, setPlan] = useState<ActivityDocument | null>(null);
  const [letter, setLetter] = useState<ActivityDocument | null>(null);
  const [removeLetter, setRemoveLetter] = useState(false);
  const [scopeOptions, setScopeOptions] = useState<ScopeOptions>();
  const [removePlan, setRemovePlan] = useState(false);
  const [removeFile, setRemoveFile] = useState<'image' | 'plan' | 'letter'>();
  const removeDialog = useRef<HTMLDialogElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const imageDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);
  useEffect(() => () => { if (plan) URL.revokeObjectURL(plan.url); }, [plan]);
  useEffect(() => () => { if (letter) URL.revokeObjectURL(letter.url); }, [letter]);
  const heading = useRef<HTMLHeadingElement>(null);
  const ready = draft !== null;
  useEffect(() => {
    if (ready) (id ? heading.current : document.getElementById('create-activity-title'))?.focus({ preventScroll: true });
  }, [ready, id]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/backend/activities/scope-options', { signal: controller.signal, cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error();
      setScopeOptions(await response.json() as ScopeOptions);
    }).catch(() => { if (!controller.signal.aborted) toast('error', 'Không thể tải danh mục khoa và khóa học.'); });
    return () => controller.abort();
  }, [toast]);
  useEffect(() => {
    const controller = new AbortController();
    void readDraft(retryId ?? id, controller.signal, proposalId).then((data) => {
      if (controller.signal.aborted) return;
      if (retryId) {
        if (data.id !== retryId || data.status !== 'draft' || data.reviewStatus !== 'rejected' ||
          data.external !== false || data.editable) throw new Error('Invalid retry source');
        const { name, description, location, locationNote, latitude, longitude, capacity, points,
          scope, facultyId, cohortIds, assignments } = data;
        data = { ...empty, name, description, location, locationNote, latitude, longitude, capacity,
          points, scope, facultyId, cohortIds, assignments };
      }
      setDraft(data);
      setOriginalDraft(data);
      setFormStart(data.startAt ?? '');
      setFormEnd(data.endAt ?? '');
      setPointsInput(String(data.points));
      try {
        if (data.editable) {
          const currentAssignments = retryId ? data.assignments ?? [] : data.assignments?.length ? data.assignments : readAssignments(actorId, id);
          setAssignments(currentAssignments);
          setOriginalAssignments(data.assignments ?? []);
        }
      } catch { toast('error', 'Không thể tải một số phân công cũ.'); }
    }).catch(() => {
      if (controller.signal.aborted) return;
      setDraftFailed(true);
      toast('error', 'Không thể tải hoạt động hoặc bạn không có quyền truy cập.');
    });
    return () => controller.abort();
  }, [actorId, id, proposalId, retryId, toast]);
  useEffect(() => {
    if (tab !== 'assignments') return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const url = `/api/backend/activities/assignees?search=${encodeURIComponent(search)}`;
      const read = async (target: string) => {
        const response = await fetch(target, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error();
        return response.json();
      };
      void Promise.all([read(url), read(url + '&role=leader')]).then(([data, eligibleLeaders]) => {
        if (!controller.signal.aborted) { setAccounts(data); setLeaders(eligibleLeaders); setLookupFailed(false); setLoadedSearch(search); }
      }).catch(() => {
        if (controller.signal.aborted) return;
        setLookupFailed(true); setLoadedSearch(search);
        toast('error', 'Không thể tải người phụ trách.');
      });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, tab, toast]);
  useEffect(() => {
    if (!dirty && !assignmentDirty && !image && !plan && !letter && !removeImage && !removePlan && !removeLetter) return;
    function unload(event: BeforeUnloadEvent) { if (!leaveConfirmed.current) event.preventDefault(); }
    function navigate(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
      const destination = new URL(link.href);
      if (!['http:', 'https:'].includes(destination.protocol) || (destination.origin === location.origin && destination.pathname === location.pathname && destination.search === location.search)) return;
      event.preventDefault();
      event.stopPropagation();
      if (leaveDialog.current?.open) return;
      leaveTarget.current = destination;
      link.closest<HTMLDialogElement>('dialog[data-workspace-drawer]')?.close();
      leaveDialog.current?.showModal();
    }
    window.addEventListener('beforeunload', unload); document.addEventListener('click', navigate, true);
    return () => { window.removeEventListener('beforeunload', unload); document.removeEventListener('click', navigate, true); };
  }, [dirty, assignmentDirty, image, plan, letter, removeImage, removePlan, removeLetter]);

  function clearImageSelection() {
    setImage(null);
    if (imageInput.current) imageInput.current.value = '';
  }

  function change(field: keyof Draft, value: Draft[keyof Draft]) { setDraft((current) => current ? { ...current, [field]: value } : current); setDirty(true); }
  function changeAssignment(index: number, field: keyof Assignment, value: string) { setAssignments((current) => current.map((row, i) => i === index ? { ...row, [field]: value } : row)); setAssignmentDirty(true); }
  async function importPlan(file: File) {
    if (!draft?.editable || readingPlan || saving) return;
    setReadingPlan(true);
    try {
      const { assignments: importedAssignments, ...fields } = await requestActivitySpreadsheet<ImportedPlan>(file);
      setDraft((current) => current ? { ...current, ...fields,
        ...(current.location !== fields.location && { latitude: null, longitude: null }),
      } : current);
      setAssignments(importedAssignments.map((task) => ({ ...task, key: crypto.randomUUID() })));
      setFormStart(fields.startAt ?? ''); setFormEnd(fields.endAt ?? '');
      setPointsInput(String(fields.points));
      setLocationSearch(fields.location ?? '');
      setPlanVersion((current) => current + 1);
      setDirty(true); setAssignmentDirty(true); setError('');
      toast('success', 'Đã điền thông tin và phân công từ tệp kế hoạch.');
    } catch (error) {
      toast('error', error instanceof Error ? error.message : 'Không thể đọc tệp kế hoạch.');
    } finally { setReadingPlan(false); }
  }

  function readAttendanceSessions(form: FormData, optional = false) {
    const sessions = [];
    for (const [type, label] of attendanceTypes) {
      const radius = Number(form.get(type + '-radius'));
      const startAt = Date.parse(String(form.get(type + '-start')));
      const endAt = Date.parse(String(form.get(type + '-end')));
      if (optional && !form.get(type + '-start') && !form.get(type + '-end')) continue;
      if (!Number.isFinite(startAt) || !Number.isFinite(endAt) || !Number.isInteger(radius) || radius < 30 || radius > 1000) {
        setTab('configuration');
        toast('error', `Nhập đủ giờ bắt đầu, giờ kết thúc và bán kính từ 30 đến 1.000 m cho phiên ${label}.`);
        return null;
      }
      if (endAt - startAt < 5 * 60 * 1000) {
        setTab('configuration');
        toast('error', `Phiên ${label} phải kéo dài ít nhất 5 phút.`);
        return null;
      }
      sessions.push({ type, startAt: new Date(startAt).toISOString(), endAt: new Date(endAt).toISOString(), radius });
    }
    const [first, second] = sessions;
    if (first && second && second.startAt < first.endAt) {
      setTab('configuration');
      toast('error', 'Check-out chỉ được bắt đầu từ lúc phiên Check-in kết thúc.');
      return null;
    }
    return sessions;
  }

  const contentChanged = JSON.stringify(draftFields(draft)) !== JSON.stringify(draftFields(originalDraft)) ||
    !!originalDraft && (String(Number(pointsInput)) !== String(originalDraft.points) ||
      formStart !== (originalDraft.startAt ?? '') || formEnd !== (originalDraft.endAt ?? '')) ||
    !!(image || plan || letter || removeImage || removePlan || removeLetter);
  const assignmentsChanged = JSON.stringify(assignments) !== JSON.stringify(originalAssignments);
  const hasChanges = contentChanged || assignmentsChanged;
  const saveAssignmentsOnly = !!draft?.id && assignmentsChanged && !contentChanged;
  const [publicationClock, setPublicationClock] = useState(0);
  const serverNow = Date.parse(serverTime);
  const clockStart = useRef(0);
  useEffect(() => { clockStart.current = performance.now(); }, [serverNow]);
  const publicationExpired = !retryId && isActivityPublicationExpired(draft?.startAt, Math.max(serverNow, publicationClock));
  const publicationStart = Date.parse(draft?.startAt ?? '');
  useEffect(() => {
    if (retryId || !Number.isFinite(publicationStart) || publicationExpired) return;
    const started = performance.now();
    const timer = window.setInterval(() => {
      const now = serverNow + performance.now() - started;
      if (now >= publicationStart) setPublicationClock(now);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [publicationStart, publicationExpired, serverNow, retryId]);
  const canPublish = !!draft?.canPublish && !publicationExpired && !contentChanged && !saving && !readingPlan;

  async function publish() {
    if (!draft?.id || !canPublish) return 'Hoạt động chưa đủ điều kiện công bố.';
    if (assignments.filter(({ type }) => type === 'leader').length > 1) return 'Mỗi hoạt động chỉ có thể có một Chủ toạ.';
    if (assignments.some(({ name, userId }) => !name.trim() || !userId)) return 'Nhập tên và chọn người phụ trách cho từng nhiệm vụ.';
    setSaving(true);
    try {
      const response = await fetch(`/api/backend/activities/${draft.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: draft.name, revision: draft.revision, publish: true,
          assignments: assignments.map(({ name, userId, type, description }) => ({ name, userId: Number(userId), type, description })) }),
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => null) as { message?: string } | null;
        return failure?.message ?? 'Không thể công bố hoạt động.';
      }
      leaveConfirmed.current = true;
      try { localStorage.removeItem(assignmentKey(actorId, draft.id)); } catch { /* The publication was committed. */ }
      toast('success', 'Đã công bố hoạt động.');
      router.replace('/system?view=activities&group=upcoming');
      router.refresh();
      return null;
    } finally { setSaving(false); }
  }

  const reviewAssignments = assignments.filter(row =>
    row.name.trim() || row.userId || row.description.trim() || originalAssignments.some(saved => saved.key === row.key));

  async function save(confirmed = false) {
    if (!draft || !draft.editable || publicationExpired || saving || readingPlan || !editorForm.current || (draft.id && !hasChanges && draft.reviewStatus !== 'withdrawn')) return;
    const submitReview = !saveAssignmentsOnly;
    if (submitReview && (!draft.scope || (draft.scope === 'khoa' && !draft.facultyId) || (draft.scope === 'khoa_hoc' && !draft.cohortIds?.length))) {
      setTab('information'); setError('Chọn phạm vi và đối tượng tham gia.'); return;
    }
    if (submitReview && !plan && (removePlan || !draft.planName)) {
      setTab('information'); setError('Đính kèm kế hoạch hoạt động để gửi xét duyệt.'); return;
    }
    const rows = submitReview ? reviewAssignments : assignments;
    if (rows.filter(({ type }) => type === 'leader').length > 1) {
      setTab('assignments');
      setError('Mỗi hoạt động chỉ có thể có một nhiệm vụ Chủ toạ.');
      return;
    }
    if (rows.some((row) => !row.name.trim() || !row.userId)) {
      setTab('assignments');
      toast('error', 'Nhập tên và chọn người phụ trách cho từng nhiệm vụ.');
      return;
    }
    const points = pointsInput === '' ? 0 : Number(pointsInput);
    if (!/^\d*$/.test(pointsInput) || !Number.isSafeInteger(points) || points < 0 || points > 2147483647) {
      toast('error', 'Điểm hoạt động phải là số nguyên không âm hợp lệ.');
      return;
    }
    const fields = new FormData(editorForm.current);
    const startAt = String(fields.get('startAt') ?? '') || null;
    const endAt = String(fields.get('endAt') ?? '') || null;
    if (startAt === 'invalid' || endAt === 'invalid') {
      setTab('schedule'); setError('Chọn đủ ngày, giờ và phút theo bước 5 phút.'); return;
    }
    const now = serverNow + performance.now() - clockStart.current;
    if (retryId && (!startAt || !endAt || !(Date.parse(startAt) > now && Date.parse(endAt) > Date.parse(startAt)))) {
      setTab('schedule'); setError('Chọn giờ bắt đầu trong tương lai và giờ kết thúc sau giờ bắt đầu.'); return;
    }
    const attendanceSessions = draft.id ? [] : readAttendanceSessions(fields, true);
    if (!attendanceSessions) return;
    if (submitReview && !confirmed) {
      submitReviewDialog.current?.showModal();
      return;
    }
    setSaving(true); setError('');
    try {
      const { name, description, location, locationNote, latitude, longitude, capacity } = draft;
      const assignmentPayload = rows.map((row) => ({ name: row.name, userId: Number(row.userId), type: row.type, description: row.description }));
      const payload = JSON.stringify(saveAssignmentsOnly ? { name, saveAssignments: true, assignments: assignmentPayload, revision: draft.revision }
        : { name, description: description?.trim() || null, startAt, endAt, location, locationNote: locationNote?.trim() || null, latitude, longitude, capacity, points,
        assignments: assignmentPayload,
        ...(attendanceSessions.length > 0 && { attendanceSessions }),
        ...(removeImage && { removeImage }), ...(removePlan && { removePlan }), ...(removeLetter && { removeLetter }),
        scope: draft.scope, facultyId: draft.facultyId, cohortIds: draft.cohortIds,
        ...(!draft.id && proposalId && { proposalId }),
        ...(submitReview && { submitReview, submissionId: submissionId.current ??= crypto.randomUUID() }),
        ...(draft.id ? { revision: draft.revision } : {}) });
      const form = new FormData();
      if (image || plan || letter) {
        form.set('draft', payload);
        if (image) form.set('image', image.file);
        if (plan) form.set('plan', plan.file);
        if (letter) form.set('letter', letter.file);
      }
      const response = await fetch(`/api/backend/activities${draft.id ? `/${draft.id}` : ''}`, {
        method: draft.id ? 'PATCH' : 'POST', ...(image || plan || letter ? {} : { headers: { 'Content-Type': 'application/json' } }), body: image || plan || letter ? form : payload,
      });
      if (!response.ok) {
        const body = await response.json() as { message?: string };
        const message = body.message ?? 'Không thể lưu hoạt động.';
        toast('error', message);
        return;
      }
      const result = await response.json() as { id: number };
      submissionId.current = null;
      toast('success', submitReview ? 'Đã gửi hồ sơ xét duyệt.' : saveAssignmentsOnly ? 'Đã lưu phân công.' : 'Đã lưu hoạt động.');
      setAssignmentDirty(false);
      try {
        if (!retryId) localStorage.removeItem(assignmentKey(actorId, draft.id));
      } catch { /* Old local drafts are only a fallback. */ }
      if (submitReview) router.replace(`/system?view=activities&activity=${result.id}`);
      else {
        const saved = await readDraft(result.id);
        setAssignments(saved.assignments ?? []);
        setOriginalAssignments(saved.assignments ?? []);
        if (!saved.contact && tab === 'organization') setTab('information');
        setDraft(saved); setOriginalDraft(saved); setFormStart(saved.startAt ?? ''); setFormEnd(saved.endAt ?? '');
        setPointsInput(String(saved.points)); setDirty(false); clearImageSelection();
        setRemoveImage(false); setRemovePlan(false); setPlan(null);
        router.refresh();
      }
    } catch { toast('error', 'Không thể tải phản hồi từ dịch vụ. Vui lòng kiểm tra trạng thái hoạt động trước khi lưu lại.'); }
    finally { setSaving(false); }
  }
  if (!draft) return <div className="container system-workspace">{id && <h1>Chỉnh sửa hoạt động</h1>}{draftFailed
    ? <button type="button" className="button button-outline" onClick={() => window.location.reload()}>Thử lại</button>
    : <p role="status">Đang tải hoạt động…</p>}</div>;
  const disabled = !draft.editable || publicationExpired || saving || readingPlan;
  const previewImage = removeImage ? null : image?.url ?? draft.imageUrl;
  const imageName = previewImage ? image?.file.name ?? draft.imageName ?? 'Ảnh minh họa' : '';
  const sections = [
    ...(draft.contact ? [{ key: 'organization', label: 'Thông tin đơn vị', title: 'Thông tin đơn vị gửi đề xuất', icon: 'people' as const }] : []),
    { key: 'information', label: 'Tổng quan', title: 'Thông tin chung', icon: 'info' as const },
    { key: 'schedule', label: 'Lịch và địa điểm', title: 'Lịch và địa điểm', icon: 'calendar' as const },
    { key: 'assignments', label: 'Phân công', title: 'Phân công', icon: 'people' as const },
    { key: 'configuration', label: 'Điểm danh', title: 'Cấu hình phiên điểm danh', icon: 'check' as const },
  ];
  const current = sections.find(section => section.key === tab) ?? sections[0];
  const organizationContact = tab === 'organization' ? draft.contact : undefined;
  const status = draft.editable && !publicationExpired && <p role="status" className={styles.status} data-dirty={hasChanges}>
    {saving ? 'Đang xử lý hồ sơ…' : hasChanges ? 'Có thay đổi chưa lưu' : draft.id ? 'Chưa có thay đổi' : 'Hồ sơ mới'}
  </p>;
  return <div className={`container system-workspace activity-editor ${styles.editor}`}>
    {(id || retryId) ? <header className={styles.heading}>
      <div>
        {id && <h1 ref={heading} tabIndex={-1}>Chỉnh sửa hoạt động</h1>}
        {retryId && <p className="field-hint">Hồ sơ cũ đã quá giờ bắt đầu. Hãy chọn lịch mới và đính kèm lại tệp kế hoạch. Hồ sơ cũ được giữ nguyên.</p>}
      </div>
      {id && status}
    </header> : null}
    <dialog ref={leaveDialog} className={`surface ${styles.leaveDialog}`} aria-labelledby="leave-activity-title" aria-describedby="leave-activity-description">
      <h2 id="leave-activity-title">Hoạt động chưa được lưu</h2>
      <p id="leave-activity-description">Nếu rời trang, các thay đổi chưa lưu có thể bị mất.</p>
      <div className={styles.leaveActions}>
        <button type="button" className="button" onClick={() => leaveDialog.current?.close()}>Tiếp tục chỉnh sửa</button>
        <button type="button" className="button" onClick={() => {
          const target = leaveTarget.current;
          leaveDialog.current?.close();
          if (!target) return;
          if (target.origin === location.origin) router.push(target.pathname + target.search + target.hash);
          else { leaveConfirmed.current = true; location.assign(target.href); }
        }}>Rời khỏi trang</button>
      </div>
    </dialog>
    {(!draft.editable || publicationExpired) && <p className="service-notice">{draft.status === 'draft' && publicationExpired
      ? 'Hoạt động đã hết hạn chỉnh sửa.' : draft.reviewStatus === 'pending' ? 'Hồ sơ đang chờ xét duyệt.' : 'Hoạt động đã công bố chỉ được xem.'}</p>}
    <div className="activity-editor-layout">
    <section className={styles.toolbar} aria-label="Điều hướng và thao tác hồ sơ">
      <div className={workspace.activityTabs} role="group" aria-label="Nội dung hoạt động">
        {sections.map(section => (section.key !== 'configuration' || draft.editable) &&
          <button type="button" key={section.key} aria-pressed={tab === section.key} onClick={() => setTab(section.key)}>
            {section.label}
          </button>)}
      </div>
      <div className={styles.actions}>
        {!id && status}
        {draft.id && draft.status === 'draft' && draft.reviewStatus === 'approved' && !publicationExpired && <button className="button button-outline" type="button" disabled={!canPublish}
          onClick={() => publishDialog.current?.showModal()}>Công bố</button>}
        <button className="button button-primary" type="submit" form={formId} disabled={disabled || (!!draft.id && !hasChanges && draft.reviewStatus !== 'withdrawn')}>{saveAssignmentsOnly ? 'Lưu phân công' : saving ? 'Đang gửi…' : 'Gửi xét duyệt'}</button>
      </div>
    </section>
    {draft.id && <AdminActionDialog dialog={publishDialog} title="Công bố hoạt động?" confirmLabel="Xác nhận công bố"
      confirmClass="button button-primary" message={`Hoạt động “${draft.name}” sẽ mở đăng ký. Nếu có phân công, người phụ trách sẽ nhận thông báo.`}
      onConfirm={publish} />}
    <dialog ref={removeDialog} className="surface face-guide" aria-labelledby="remove-activity-file-title">
      <h2 id="remove-activity-file-title">{removeFile === 'image' ? 'Gỡ ảnh minh họa?' : removeFile === 'letter' ? 'Gỡ tệp công văn?' : 'Gỡ tệp kế hoạch?'}</h2>
      <p>Tệp đã lưu sẽ được gỡ sau khi bạn lưu thay đổi.</p>
      <div className="face-guide-actions">
        <button type="button" className="button button-outline" onClick={() => removeDialog.current?.close()}>Giữ lại</button>
        <button type="button" className="button button-primary" onClick={() => {
          if (removeFile === 'image') setRemoveImage(true);
          else if (removeFile === 'letter') setRemoveLetter(true);
          else setRemovePlan(true);
          removeDialog.current?.close();
        }}>Xác nhận gỡ</button>
      </div>
    </dialog>
    <dialog ref={submitReviewDialog} className="surface face-guide" aria-labelledby="submit-review-title">
      <h2 id="submit-review-title">Xác nhận gửi xét duyệt</h2>
      <p>Bạn có thể gửi hồ sơ trước khi phân công và thiết lập điểm danh. Hoạt động sẽ được công bố ngay khi duyệt.</p>
      <div className="face-guide-actions">
        <button type="button" className="button button-outline" onClick={() => submitReviewDialog.current?.close()}>Kiểm tra lại</button>
        <button type="button" className="button button-primary" disabled={disabled} onClick={() => {
          submitReviewDialog.current?.close();
          void save(true);
        }}>Xác nhận gửi</button>
      </div>
    </dialog>
    <ActivityImageDialog src={previewImage} dialog={imageDialog} label="Xem trước ảnh trong biểu mẫu" />
    {organizationContact && <section className={`surface ${styles.sender}`} aria-labelledby="proposal-sender-title">
      <div className={styles.panelTitle}>
        <h2 id="proposal-sender-title"><Icon name="people" />Thông tin đơn vị gửi đề xuất</h2>

      </div>
      <dl>
        {Object.entries(organizationContact).map(([label, value]) => {
          const text = value?.trim() ?? '';
          return <div key={label} className={styles.senderCard}>
            <dt>{label}</dt>
            <dd>
              {!text ? <span>Chưa cung cấp</span>
                : label === 'Email' ? <a href={`mailto:${text}`}>{text}</a>
                : label === 'Số điện thoại' ? <a href={`tel:${text}`}>{text}</a>
                : text}
            </dd>
          </div>;
        })}
        {draft.proposedAt && <div className={styles.senderCard}>
          <dt>Thời gian dự kiến (tham khảo)</dt>
          <dd>{proposalDateTime.format(new Date(draft.proposedAt))}</dd>
        </div>}
      </dl>
      {draft.planName && draft.planUrl && <div className={styles.senderFooter}>
        <a className="button button-outline" href={draft.planUrl} download={draft.planName}>
          <Icon name="download" />Tải kế hoạch ({draft.planName})
        </a>
      </div>}
    </section>}
    {tab === 'configuration' && draft.editable && draft.id && (savedActivity?.status === 'draft' && savedActivity.startAt
      ? <AttendanceConfiguration activity={savedActivity} serverTime={serverTime} />
      : <section className="surface workspace-empty">
        <h2>Cấu hình phiên điểm danh</h2>
        <p>Lưu bản nháp có lịch và vị trí đã ghim để cấu hình phiên.</p>
        <button type="button" className="button button-primary" disabled={disabled || !hasChanges} onClick={() => void save()}>{saving ? 'Đang lưu…' : 'Lưu bản nháp'}</button>
      </section>)}
    <form className="activity-editor-form" data-section={tab} ref={editorForm} id={formId} hidden={!!organizationContact || (tab === 'configuration' && !!draft.id)} noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
      {error && <p className="form-error" role="alert">{error}</p>}
      <fieldset disabled={disabled} className="surface editor-fields">
        <div className={styles.panelTitle}>
          <h2><Icon name={current.icon} />{current.title}</h2>
          {tab === 'assignments' && <span>{assignments.length} nhiệm vụ</span>}
        </div>
        {!draft.id && <div className="editor-grid" hidden={tab !== 'configuration'}>
          <p className="field-hint full-width">Có thể thiết lập phiên điểm danh trong lúc chờ xét duyệt.</p>
          {attendanceTypes.map(([type]) => <AttendanceSessionFields optional key={type} type={type}
            activityDate={type === 'check_in' ? formStart : formEnd} onChange={() => setDirty(true)} />)}
          <div className="face-guide-actions full-width">
            <button type="button" className="button button-primary" onClick={() => {
              if (editorForm.current && readAttendanceSessions(new FormData(editorForm.current))) toast('success', 'Đã lưu cấu hình trong biểu mẫu.');
            }}>Lưu</button>
          </div>
        </div>}
        <div hidden={tab !== 'information'} className="editor-grid activity-information-fields">
          <div className="activity-information-row full-width">
            <div className="field"><label htmlFor="activity-name">Tên hoạt động</label><input id="activity-name" placeholder="Nhập tên hoạt động" value={draft.name} required maxLength={255} onChange={(event) => change('name', event.target.value)} /></div>
            <div className="field"><label htmlFor="activity-capacity">Giới hạn đăng ký</label><input id="activity-capacity" type="number" min={1} max={4294967295} value={draft.capacity ?? ''} onChange={(event) => change('capacity', event.target.value ? Number(event.target.value) : null)} /></div>
            <div className="field"><label htmlFor="activity-points">Điểm hoạt động</label><input id="activity-points" inputMode="numeric" value={pointsInput} onChange={(event) => { setPointsInput(event.target.value); setDirty(true); }} /></div>
          </div>
          <div className="field full-width"><label htmlFor="activity-description">Mô tả</label><textarea id="activity-description" placeholder="Giới thiệu mục tiêu và nội dung hoạt động" rows={3} value={draft.description ?? ''} maxLength={10000} onChange={(event) => change('description', event.target.value)} /></div>
          {<div className="activity-scope-fields full-width">
            <div className="field"><label htmlFor="activity-scope">Phạm vi tham gia</label>
              <SelectField id="activity-scope" value={draft.scope ?? ''} onChange={(event) => {
                const scope = event.target.value;
                setDraft({ ...draft, scope, ...((!scope || scope === 'toan_truong') && { facultyId: null, cohortIds: [] }) });
                setDirty(true);
              }}>
                <option value="">Chọn phạm vi</option><option value="khoa">Khoa</option><option value="khoa_hoc">Khóa học</option><option value="toan_truong">Toàn trường</option>
              </SelectField></div>
            <div className="field"><label htmlFor="activity-faculty">Khoa</label>
              <SelectField id="activity-faculty" disabled={!draft.scope || draft.scope === 'toan_truong' || !scopeOptions} value={draft.facultyId ?? ''} onChange={(event) => { setDraft({ ...draft, facultyId: event.target.value || null }); setDirty(true); }}>
                <option value="">{draft.scope === 'khoa_hoc' ? 'Tất cả khoa' : 'Chọn khoa'}</option>{scopeOptions?.faculties.map((faculty) => <option key={faculty.id_khoa} value={faculty.id_khoa}>{faculty.ten_khoa}</option>)}
              </SelectField></div>
            <div className="field">
              <span className="field-label" id={formId + '-cohorts'}>Khóa học</span>
              {(draft.scope === 'khoa' || draft.scope === 'khoa_hoc') && !!scopeOptions?.cohorts.length && !disabled ? <details className="activity-cohort-picker" onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
              }} onKeyDown={(event) => {
                if (event.key === 'Escape' && event.currentTarget.open) {
                  event.preventDefault(); event.currentTarget.open = false;
                  event.currentTarget.querySelector('summary')?.focus();
                }
              }}>
                <summary className="select-control" aria-labelledby={formId + '-cohorts ' + formId + '-cohort-selection'}>
                  <span id={formId + '-cohort-selection'}>{draft.cohortIds?.length ? `Đã chọn ${draft.cohortIds.length} khóa` : draft.scope === 'khoa' ? 'Tất cả khóa học' : 'Chọn khóa học'}</span><Icon name="chevronDown" />
                </summary>
                <fieldset className="surface activity-cohort-options" aria-labelledby={formId + '-cohorts'}>{scopeOptions.cohorts.map((cohort) => <label key={cohort.id_khoa_hoc}>
                  <input type="checkbox" checked={draft.cohortIds?.includes(cohort.id_khoa_hoc) ?? false} onChange={(event) => {
                    const picked = draft.cohortIds ?? [];
                    setDraft({ ...draft, cohortIds: event.target.checked ? [...picked, cohort.id_khoa_hoc] : picked.filter((value) => value !== cohort.id_khoa_hoc) }); setDirty(true);
                  }} />{cohort.ten_khoa_hoc}
                </label>)}</fieldset>
              </details> : <SelectField aria-labelledby={formId + '-cohorts'} disabled><option>{draft.cohortIds?.length
                ? `Đã chọn ${draft.cohortIds.length} khóa` : 'Chọn khóa học'}</option></SelectField>}
            </div>
          </div>}
          <div className="field full-width activity-image-field">
            <span className="field-label">Ảnh minh họa</span>
            <input ref={imageInput} id="activity-image" type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 10 * 1024 * 1024) {
                clearImageSelection();
                toast('error', 'Chọn ảnh JPG, PNG hoặc WebP hợp lệ, tối đa 10 MB.');
                return;
              }
              setRemoveImage(false);
              setImage({ file, url: URL.createObjectURL(file) });
            }} />
            <div className="activity-plan-upload activity-image-upload">
              <input aria-label="Tên tệp hình ảnh minh họa" readOnly value={imageName} placeholder="Chọn ảnh minh họa" title={imageName} />
              <div className="activity-file-actions">
                <button type="button" className="button button-outline" aria-label="Tải lên ảnh minh họa" title="Tải lên"
                  onClick={() => imageInput.current?.click()}><Icon name="upload" /></button>
                <button type="button" className="button button-outline" aria-label="Xem ảnh minh họa" title="Xem"
                  disabled={!previewImage} onClick={() => imageDialog.current?.showModal()}><Icon name="eye" /></button>
                <button type="button" className="button button-outline activity-danger" aria-label="Gỡ ảnh" title="Gỡ" disabled={!previewImage} onClick={() => {
                  if (image) clearImageSelection();
                  else { setRemoveFile('image'); removeDialog.current?.showModal(); }
                }}><Icon name="close" /></button>
              </div>
            </div>
            <p className="field-hint">JPG, PNG hoặc WebP · Tối đa 10 MB</p>
          </div>
        </div>
        <div hidden={tab !== 'schedule'} className="editor-grid">
          <DateTimeField key={`start:${draft.startAt}:${planVersion}`} label="Bắt đầu" name="startAt" defaultValue={draft.startAt} onValueChange={setFormStart} onChange={() => setDirty(true)} />
          <DateTimeField key={`end:${draft.endAt}:${planVersion}`} label="Kết thúc" name="endAt" defaultValue={draft.endAt} onValueChange={setFormEnd} onChange={() => setDirty(true)} />
          <div className="field full-width"><label htmlFor="activity-location">Địa điểm</label><input id="activity-location" maxLength={2000} value={draft.location ?? ''} onChange={(event) => { const location = event.target.value; setDraft((current) => current ? { ...current, location, latitude: null, longitude: null } : current); setLocationSearch(location); setDirty(true); }} /><p className="field-hint">Nhập địa chỉ kèm tỉnh/thành để bản đồ tự tìm vị trí.</p></div>
          <div className="field full-width"><label htmlFor="activity-location-note">Ghi chú địa điểm</label><textarea id="activity-location-note" rows={3} maxLength={4000} value={draft.locationNote ?? ''} placeholder="Ví dụ: cổng vào, tầng hoặc hướng dẫn tìm địa điểm" onChange={(event) => change('locationNote', event.target.value)} /></div>
          {tab === 'schedule' && <LocationPicker latitude={draft.latitude} longitude={draft.longitude} searchQuery={locationSearch} disabled={disabled}
            onSelect={({ label, lat, lng }) => {
              setDraft((current) => current ? { ...current, location: label, latitude: lat, longitude: lng } : current);
              setDirty(true);
            }}
            onChange={(point) => { setDraft((current) => current ? { ...current, latitude: point?.lat ?? null, longitude: point?.lng ?? null } : current); setLocationSearch(''); setDirty(true); }} />}
        </div>
        <div hidden={tab !== 'assignments'} className="assignment-editor">
          {!assignments.length && <p className="field-hint">Phân công nhiệm vụ là tùy chọn.</p>}
          <div className="field"><label htmlFor="assignee-search">Tìm người phụ trách</label><input id="assignee-search" type="search" maxLength={100} value={search} onChange={(event) => setSearch(event.target.value)} /></div>
          {lookupPending && <p role="status">Đang tải người phụ trách…</p>}
          {!lookupPending && !lookupFailed && accounts.length === 0 && <p role="status">Không tìm thấy người phụ trách phù hợp.</p>}
          {assignments.map((row, index) => <section className="assignment-row" key={row.key}><div className="assignment-row-heading"><h2>Nhiệm vụ {index + 1}</h2><button className="text-button activity-danger" type="button" onClick={() => { setAssignments((current) => current.filter((item) => item.key !== row.key)); setAssignmentDirty(true); }}>Xóa nhiệm vụ</button></div><div className="editor-grid">
            <div className="field"><label htmlFor={`task-type-${row.key}`}>Loại nhiệm vụ</label><SelectField id={`task-type-${row.key}`} value={row.type} onChange={(event) => {
              if (event.target.value === 'leader' && assignments.some((item) => item.key !== row.key && item.type === 'leader')) {
                toast('error', 'Hoạt động đã có nhiệm vụ Chủ toạ.');
                return;
              }
              const type: Assignment['type'] = event.target.value === 'leader' ? 'leader' : event.target.value === 'logistics' ? 'logistics' : 'member';
              setAssignments((current) => current.map((item) => item.key === row.key ? {
                ...item, type, ...(type === 'leader' && !leaders.some((person) => String(person.id_nguoi_dung) === item.userId) && { userId: '', assigneeName: undefined }),
              } : item));
              setAssignmentDirty(true);
            }}><option value="member">Thành viên</option><option value="logistics">Hậu cần</option><option value="leader" disabled={assignments.some((item) => item.key !== row.key && item.type === 'leader')}>Chủ toạ</option></SelectField></div>
            <div className="field"><label htmlFor={`task-name-${row.key}`}>Tên nhiệm vụ</label><input id={`task-name-${row.key}`} maxLength={255} value={row.name} onChange={(event) => changeAssignment(index, 'name', event.target.value)} /></div>
            <div className="field"><label htmlFor={`task-user-${row.key}`}>Người phụ trách</label><SelectField id={`task-user-${row.key}`} value={row.userId} aria-busy={lookupPending} onChange={(event) => {
              const userId = event.target.value;
              setAssignments((current) => current.map((item) => item.key === row.key ? { ...item, userId, assigneeName: (row.type === 'leader' ? leaders : accounts).find((account) => String(account.id_nguoi_dung) === userId)?.ho_ten } : item));
              setAssignmentDirty(true);
            }}><option value="">Chọn người phụ trách</option>{row.userId && !(row.type === 'leader' ? leaders : accounts).some((account) => String(account.id_nguoi_dung) === row.userId) && <option value={row.userId}>{row.assigneeName ?? `Tài khoản #${row.userId}`}</option>}{(row.type === 'leader' ? leaders : accounts).map((account) => <option value={account.id_nguoi_dung} key={account.id_nguoi_dung}>{account.ten_dang_nhap} — {account.ho_ten}</option>)}</SelectField></div>
            <div className="field"><label htmlFor={`task-description-${row.key}`}>Mô tả nhiệm vụ</label><input id={`task-description-${row.key}`} value={row.description} onChange={(event) => changeAssignment(index, 'description', event.target.value)} /></div>
          </div></section>)}
          <div className="activity-card-actions"><button className="button button-outline" type="button" onClick={() => { setAssignments((current) => [...current, { key: crypto.randomUUID(), userId: '', name: '', description: '', type: 'member' }]); setAssignmentDirty(true); }}>Thêm nhiệm vụ</button></div>
        </div>
      </fieldset>
      <fieldset hidden={tab !== 'information'} disabled={disabled} className="surface editor-fields activity-documents">
        <div className={styles.panelTitle}><h2><Icon name="document" />Kế hoạch hoạt động</h2>
          <a className="button button-outline template-download" href="/api/activity-plan-template" download="mau_ke_hoach.xlsx" aria-label="Tải mẫu kế hoạch">
            <Icon name="download" />Tải mẫu
          </a>
        </div>
        <ActivityDocumentField label="Tệp kế hoạch" documentLabel="kế hoạch" savedName={draft.planName} savedUrl={draft.planUrl}
          onReadPlan={importPlan} readingPlan={readingPlan}
          selected={plan} removed={removePlan} onSelect={(document) => { setPlan(document); if (document) setRemovePlan(false); }}
          onRemove={() => { setRemoveFile('plan'); removeDialog.current?.showModal(); }} />
        {<ActivityDocumentField label="Công văn" documentLabel="công văn" savedName={draft.letterName}
          savedUrl={draft.letterName && draft.reviewId ? '/api/backend/activities/reviews/' + draft.reviewId + '/documents/letter' : undefined}
          selected={letter} removed={removeLetter} onSelect={(document) => { setLetter(document); if (document) setRemoveLetter(false); }}
          onRemove={() => { setRemoveFile('letter'); removeDialog.current?.showModal(); }} />}
      </fieldset>
    </form>
    </div>
  </div>;
}

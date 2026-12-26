'use client';

import { useEffect, useRef, useState } from 'react';
import { answer, guide, guides, suggestions, type Reply, type Topic } from '@/lib/activity-assistant';
import { isStudentRole } from '@/lib/workspace';
import { useAuth } from './auth-context';
import { Icon } from './icon';
import styles from './activity-assistant.module.css';

type Turn = { question: string; reply: Reply };

export function ActivityAssistant() {
  const { user } = useAuth();
  return <Chat key={user?.id ?? 'guest'} student={!!user && isStudentRole(user.role) && user.type === 'student'} />;
}

function Chat({ student }: { student: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef<HTMLDivElement>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState<Turn | null>(null);
  const [draft, setDraft] = useState('');
  const last = turns.at(-1)?.reply;
  const topic = last?.topic;
  const destination = topic === 'proposal' ? ['/proposals', 'Đề xuất hoạt động']
    : !student ? null
    : topic === 'evidence' || topic === 'file' || topic === 'evidenceStatus' || topic === 'externalScore' ? ['/system?view=evidence', 'Kê khai hoạt động bên ngoài']
    : topic === 'tasks' ? ['/system?view=tasks', 'Nhiệm vụ hoạt động']
    : topic === 'points' || topic === 'finalize' ? ['/system?view=overview', 'Tổng quan']
    : topic && topic !== 'review' && topic !== 'schedule' ? ['/system?view=activities', 'Khám phá hoạt động'] : null;

  useEffect(() => {
    latest.current?.scrollIntoView({ block: 'start' });
  }, [turns, pending]);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => {
      setTurns(current => [...current.slice(-19), pending]);
      setPending(null);
    }, 750);
    return () => window.clearTimeout(timer);
  }, [pending]);

  function send(question: string, selected?: Topic) {
    if (!question || pending) return;
    const reply = selected ? guide(selected) : answer(question, topic);
    setPending({ question, reply });
    setDraft('');
    input.current?.focus({ preventScroll: true });
  }

  return <>
    <button type="button" className={styles.launcher} aria-label="Mở trợ lý hoạt động" aria-haspopup="dialog"
      onClick={() => { dialog.current?.showModal(); input.current?.focus(); }}>
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 19H6l-4 3V8a5 5 0 0 1 5-5h10a5 5 0 0 1 5 5v6a5 5 0 0 1-5 5H8Z" />
        <path d="M7 9h10M7 13h6" />
      </svg>
      <span>Hỏi trợ lý</span>
    </button>
    <dialog ref={dialog} className={styles.panel} aria-labelledby="assistant-title"
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className={styles.inner}>
        <header>
          <div><h2 id="assistant-title">Trợ lý hoạt động</h2><p>ACM UTE · Hướng dẫn sử dụng</p></div>
          <button type="button" aria-label="Đóng trợ lý" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
        </header>
        <div className={styles.scroll}>
          <div role="log" aria-label="Cuộc trò chuyện" aria-relevant="additions">
            <p className={styles.bubble}>Chào bạn! Mình có thể giúp bạn tìm quy định và hướng dẫn từng bước trên hệ thống. Bạn muốn hỏi gì?</p>
            {turns.map(({ question, reply }, index) => <div key={index} ref={!pending && index === turns.length - 1 ? latest : undefined}>
              <p className={styles.question}>{question}</p>
              <p className={styles.bubble}>{reply.text}</p>
            </div>)}
            {pending && <div ref={latest}>
              <p className={styles.question}>{pending.question}</p>
              <div className={`${styles.bubble} ${styles.typing}`} role="status" aria-label="Trợ lý đang trả lời">
                <span /><span /><span />
              </div>
            </div>}
          </div>
          {!pending && destination && <a className={styles.destination} href={destination[0]}>{destination[1]} <Icon name="arrowRight" /></a>}
          {!pending && <div className={styles.options} aria-label="Câu hỏi gợi ý" role="group">
            {(last?.next ?? suggestions).map(id => <button key={id} type="button" onClick={() => send(guides[id].title, id)}>
              {guides[id].title}
            </button>)}
          </div>}
        </div>
        <footer>
          <form onSubmit={event => { event.preventDefault(); send(draft.trim()); }}>
            <input aria-label="Câu hỏi của bạn" ref={input} value={draft} maxLength={500} autoComplete="off"
              onChange={event => setDraft(event.target.value)} placeholder="Nhập câu hỏi của bạn…" />
            <button type="submit" aria-label="Gửi câu hỏi" disabled={!!pending || !draft.trim()}><Icon name="arrowRight" /></button>
          </form>
          {(pending || turns.length > 0) && <button type="button" className={styles.clear}
            onClick={() => { setPending(null); setTurns([]); setDraft(''); input.current?.focus(); }}>Xóa cuộc trò chuyện</button>}
        </footer>
      </div>
    </dialog>
  </>;
}

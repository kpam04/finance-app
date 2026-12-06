import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { supportCss, StatusPill, ImageAttach, Thread } from '../components/SupportUi.jsx';
import { IconBack, IconSend, IconCheck, IconBug, IconBulb, IconMore } from '../components/PlanIcons.jsx';
import { TYPE_TH } from '../utils/supportFormat.js';
import { thDate } from '../utils/adminFormat.js';

// หน้าเรื่อง (ผู้ใช้): บทสนทนากับผู้ดูแลระบบ + ช่องตอบ + ยืนยันว่าแก้แล้ว / ยังพบปัญหา
// ข้อความใหม่ขึ้นเองทุก 30 วินาที (ไม่ใช่แชตสด) เรื่องที่ปิดแล้วคุยต่อไม่ได้ ต้องส่งเรื่องใหม่
const POLL_MS = 30000;
const css = `
.tk-wrap { max-width: 820px; margin: 0 auto; }
.tk-back { display: inline-flex; align-items: center; gap: 4px; margin-bottom: 10px; color: var(--primary-dark, #74896F); font-size: 13px; text-decoration: none; }
.tk-h { display: flex; align-items: flex-start; gap: 12px; padding: 18px 20px; border-bottom: 1px solid #EFE9DF; }
.tk-hi { display: flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 36px; height: 36px; border-radius: 10px; background: #F1EDE5; color: #74896F; }
.tk-ht { flex: 1; min-width: 0; }
.tk-ht h2 { margin: 0; font-size: 18px; overflow-wrap: anywhere; }
.tk-ht span { font-size: 12.5px; color: #9a9184; }
.tk-confirm { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 0 20px 16px; padding: 12px 14px; border: 1px solid #D7E1D1; border-radius: 12px; background: #EEF3EA; }
.tk-confirm b { flex: 1 1 220px; font-weight: 600; color: #40563C; }
.tk-btn { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border: 1px solid transparent; border-radius: 10px; background: #74896F; color: #fff; font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; }
.tk-btn.light { background: #fff; border-color: var(--border); color: var(--text); }
.tk-btn:disabled { opacity: .55; cursor: default; }
.tk-reply { padding: 14px 16px; border-top: 1px solid #EFE9DF; }
.tk-row { display: flex; align-items: flex-end; gap: 10px; }
.tk-row textarea { flex: 1; min-height: 52px; resize: vertical; box-sizing: border-box; }
.tk-sub { margin-top: 8px; font-size: 12px; color: #9a9184; }
.tk-closed { padding: 14px 20px; border-top: 1px solid #EFE9DF; font-size: 13px; color: #8A8177; }
.tk-err { margin-top: 8px; font-size: 13px; color: #B8304F; }
@media (max-width: 600px) { .tk-h { flex-wrap: wrap; padding: 16px; } .tk-ht { flex: 1 1 calc(100% - 48px); } .tk-h .sp-st { margin-left: 48px; } .tk-confirm { margin: 0 14px 14px; } }
`;
const ICON = { problem: IconBug, suggestion: IconBulb, other: IconMore };

export default function ContactTicket() {
  const { id } = useParams();
  const [t, setT] = useState(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [images, setImages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [sendErr, setSendErr] = useState('');
  const [reopening, setReopening] = useState(false);
  const endRef = useRef(null);
  const countRef = useRef(0);

  const load = useCallback(() => api.supportGet(id).then((r) => { setT(r.data); setError(''); }).catch((e) => setError(e.message)), [id]);
  useEffect(() => {
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);
  // เลื่อนลงข้อความล่าสุดเมื่อมีข้อความใหม่
  useEffect(() => {
    const n = t ? t.messages.length : 0;
    if (n > countRef.current && endRef.current && typeof endRef.current.scrollIntoView === 'function') endRef.current.scrollIntoView({ block: 'nearest' });
    countRef.current = n;
  }, [t]);

  if (error && !t) return <div className="alert">{error}</div>;
  if (!t) return <div className="center-msg">กำลังโหลด...</div>;
  const Ic = ICON[t.type] || IconMore;

  const send = async () => {
    setSendErr('');
    if (!text.trim()) { setSendErr('กรุณาพิมพ์ข้อความ'); return; }
    setBusy(true);
    try {
      if (reopening) await api.supportReopen(id, { body: text.trim(), images });
      else await api.supportReply(id, { body: text.trim(), images });
      setText(''); setImages([]); setReopening(false);
      await load();
    } catch (e) { setSendErr(e.message); } finally { setBusy(false); }
  };
  const confirm = async () => {
    setBusy(true);
    try { await api.supportConfirm(id); await load(); } catch (e) { setSendErr(e.message); } finally { setBusy(false); }
  };

  const showReply = t.status !== 'closed' && (t.status !== 'resolved' || reopening);
  return (
    <div className="tk-wrap" data-contact-ticket>
      <style>{supportCss}</style>
      <style>{css}</style>
      <Link to="/contact" className="tk-back"><IconBack size={15} />กลับไปติดต่อเรา</Link>
      <div className="sp-card">
        <div className="tk-h">
          <span className="tk-hi"><Ic size={17} /></span>
          <div className="tk-ht"><h2>{t.subject}</h2><span>{TYPE_TH[t.type]} · ส่งเมื่อ {thDate(t.created_at)} · คุยกับ ผู้ดูแลระบบ</span></div>
          <StatusPill status={t.status} waiting="แก้แล้ว รอคุณยืนยัน" />
        </div>
        <Thread messages={t.messages} viewer="user" />
        <div ref={endRef} />

        {t.status === 'resolved' && !reopening && (
          <div className="tk-confirm" data-confirm-box>
            <b>ผู้ดูแลแจ้งว่าแก้แล้ว ปัญหาหายไปหรือยัง?</b>
            <button type="button" className="tk-btn" disabled={busy} onClick={confirm} data-confirm-yes><IconCheck size={15} />ยืนยันว่าแก้แล้ว</button>
            <button type="button" className="tk-btn light" disabled={busy} onClick={() => setReopening(true)} data-confirm-no>ยังพบปัญหา</button>
          </div>
        )}

        {showReply ? (
          <div className="tk-reply" data-reply>
            <div className="tk-row">
              <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={reopening ? 'เล่าว่ายังพบปัญหาอะไร' : 'พิมพ์ข้อความถึงผู้ดูแล…'} aria-label="ข้อความถึงผู้ดูแล" disabled={!t.can_reply && !reopening} data-reply-text />
              <button type="button" className="tk-btn" disabled={busy || (!t.can_reply && !reopening)} onClick={send} data-reply-send><IconSend size={15} />ส่ง</button>
            </div>
            <ImageAttach images={images} onChange={setImages} disabled={!t.can_reply && !reopening} />
            {sendErr && <div className="tk-err" role="alert">{sendErr}</div>}
            <div className="tk-sub">
              {!t.can_reply && !reopening ? `ส่งติดกันได้ไม่เกิน ${t.max_streak} ข้อความ รอผู้ดูแลตอบกลับก่อนนะ` : 'ผู้ดูแลจะตอบกลับในเรื่องนี้ และแจ้งเตือนคุณที่กระดิ่ง'}
              {t.status === 'resolved' && ' · ถ้าไม่ได้กดยืนยัน เรื่องจะปิดเองใน 7 วัน'}
            </div>
          </div>
        ) : t.status === 'resolved' ? (
          <div className="tk-sub" style={{ padding: '0 20px 16px' }}>ถ้าไม่ได้กดยืนยัน เรื่องจะปิดเองใน 7 วัน</div>
        ) : (
          <div className="tk-closed" data-closed>เรื่องนี้ปิดแล้ว ถ้ายังมีปัญหา <Link to="/contact">ส่งเรื่องใหม่</Link> ได้เลย</div>
        )}
      </div>
    </div>
  );
}

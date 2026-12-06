import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import InfoTitle from '../../components/InfoTitle.jsx';
import { supportCss, StatusPill, ImageAttach, Thread } from '../../components/SupportUi.jsx';
import { IconBack, IconSend, IconCheck, IconSpark } from '../../components/PlanIcons.jsx';
import { TYPE_TH, STATUS_TH, CATEGORY_TH, CATEGORY_CLASS, CATEGORY_DEF, thDateTime } from '../../utils/supportFormat.js';
import { BY_TH } from './AdminTickets.jsx';

// หน้าเรื่อง (แอดมิน): บทสนทนา + ช่องตอบ / ด้านขวา: ปุ่มสถานะ ป้ายหมวดปัญหา (แตะเปลี่ยน) ข้อมูลประกอบ
const POLL_MS = 30000;
const css = `
.ak-back { display: inline-flex; align-items: center; gap: 4px; margin-bottom: 10px; color: var(--primary-dark, #74896F); font-size: 13px; text-decoration: none; }
.ak-grid { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 16px; align-items: start; }
.ak-h { padding: 18px 20px; border-bottom: 1px solid #EFE9DF; }
.ak-h h2 { margin: 0; font-size: 18px; overflow-wrap: anywhere; }
.ak-h span { font-size: 12.5px; color: #9a9184; }
.ak-reply { padding: 14px 16px; border-top: 1px solid #EFE9DF; }
.ak-row { display: flex; align-items: flex-end; gap: 10px; }
.ak-row textarea { flex: 1; min-height: 52px; resize: vertical; box-sizing: border-box; }
.ak-btn { display: inline-flex; align-items: center; gap: 6px; padding: 10px 16px; border: 0; border-radius: 10px; background: #74896F; color: #fff; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.ak-btn:disabled { opacity: .55; cursor: default; }
.ak-err { margin-top: 8px; font-size: 13px; color: #B8304F; }
.ak-side { display: flex; flex-direction: column; gap: 14px; }
.ak-box { padding: 16px 18px; }
.ak-bt { display: flex; align-items: center; gap: 6px; margin: 0 0 12px; font-size: 14.5px; font-weight: 700; }
.ak-bt small { margin-left: auto; display: inline-flex; align-items: center; gap: 3px; font-size: 12px; font-weight: 400; color: #9a9184; }
.ak-bt .it-title h3 { font-size: 14.5px; }
.ak-sts { display: flex; flex-direction: column; gap: 8px; }
.ak-st { display: flex; align-items: center; gap: 8px; padding: 9px 12px; border: 1px solid var(--border); border-radius: 10px; background: #fff; color: var(--text); font: inherit; font-size: 13.5px; text-align: left; cursor: pointer; }
.ak-st.on { border-color: #9DB894; background: #F4F7F1; color: #40563C; font-weight: 700; cursor: default; }
.ak-st:disabled:not(.on) { opacity: .55; cursor: default; }
.ak-cats { display: flex; flex-wrap: wrap; gap: 6px; }
.ak-cats button { font: inherit; font-size: 12.5px; font-weight: 600; padding: 4px 10px; cursor: pointer; }
.ak-cats button.on { box-shadow: 0 0 0 2px currentColor; }
.ak-cats button:disabled { cursor: default; }
.ak-cats button:disabled:not(.on) { opacity: .45; }
.ak-hint { margin-top: 8px; font-size: 12px; color: #9a9184; }
.ak-dl { display: grid; grid-template-columns: 96px 1fr; gap: 8px 10px; margin: 0; font-size: 13.5px; }
.ak-dl dt { color: #9a9184; }
.ak-dl dd { margin: 0; overflow-wrap: anywhere; }
.ak-def p { margin: 0 0 6px; }
@media (max-width: 960px) { .ak-grid { grid-template-columns: minmax(0, 1fr); } }
`;
const STATUSES = ['pending', 'in_progress', 'resolved', 'closed'];
const STATUS_BTN = { ...STATUS_TH, resolved: 'แก้แล้ว (รอผู้ใช้ยืนยัน)', closed: 'ปิดเรื่อง' };

export default function AdminTicket() {
  const { id } = useParams();
  const ctx = useOutletContext() || {};
  const [t, setT] = useState(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [images, setImages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [actErr, setActErr] = useState('');
  const endRef = useRef(null);
  const countRef = useRef(0);

  const load = useCallback(() => api.adminTicket(id).then((r) => { setT(r.data); setError(''); }).catch((e) => setError(e.message)), [id]);
  useEffect(() => {
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => {
    const n = t ? t.messages.length : 0;
    if (n > countRef.current && endRef.current && typeof endRef.current.scrollIntoView === 'function') endRef.current.scrollIntoView({ block: 'nearest' });
    countRef.current = n;
  }, [t]);

  if (error && !t) return <div className="alert">{error}</div>;
  if (!t) return <div className="center-msg">กำลังโหลด...</div>;

  const run = async (fn) => {
    setBusy(true); setActErr('');
    try { await fn(); await load(); if (ctx.refreshBadge) ctx.refreshBadge(); } catch (e) { setActErr(e.message); } finally { setBusy(false); }
  };
  const send = () => {
    if (!text.trim()) { setActErr('กรุณาพิมพ์ข้อความ'); return; }
    run(async () => { await api.adminTicketReply(id, { body: text.trim(), images }); setText(''); setImages([]); });
  };
  // ปิดเรื่องแล้วเปิดกลับไม่ได้: ถามยืนยันก่อน
  const setStatus = (s) => {
    if (s === 'closed' && !window.confirm('ปิดเรื่องนี้? ปิดแล้วเปลี่ยนสถานะกลับหรือตอบกลับไม่ได้อีก')) return;
    run(() => api.adminTicketStatus(id, s));
  };
  const ctxInfo = t.context || {};

  return (
    <div data-admin-ticket>
      <style>{supportCss}</style>
      <style>{css}</style>
      <Link to="/admin/tickets" className="ak-back"><IconBack size={15} />กลับไปรายการคำร้อง</Link>
      <div className="ak-grid">
        <div className="sp-card">
          <div className="ak-h">
            <h2>{t.subject}</h2>
            <span>{TYPE_TH[t.type]} · จาก {t.user_name} ({t.user_email}) · ส่งเมื่อ {thDateTime(t.created_at)}</span>
          </div>
          <Thread messages={t.messages} viewer="admin" imagesPurged={t.images_purged} />
          <div ref={endRef} />
          {t.status !== 'closed' ? (
            <div className="ak-reply" data-admin-reply>
              <div className="ak-row">
                <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="ตอบกลับผู้ใช้…" aria-label="ตอบกลับผู้ใช้" data-admin-reply-text />
                <button type="button" className="ak-btn" disabled={busy} onClick={send} data-admin-reply-send><IconSend size={15} />ส่ง</button>
              </div>
              <ImageAttach images={images} onChange={setImages} warn={false} />
              {actErr && <div className="ak-err" role="alert">{actErr}</div>}
            </div>
          ) : <div className="ak-reply" style={{ color: '#9a9184', fontSize: 13 }} data-closed-note>เรื่องนี้ปิดแล้ว ตอบกลับหรือเปลี่ยนสถานะไม่ได้ ถ้าผู้ใช้ยังมีปัญหาจะส่งเรื่องใหม่</div>}
        </div>

        <div className="ak-side">
          <div className="sp-card ak-box" data-status-box>
            <div className="ak-bt">สถานะ<small><StatusPill status={t.status} /></small></div>
            <div className="ak-sts">
              {STATUSES.map((s) => (
                <button key={s} type="button" className={`ak-st${t.status === s ? ' on' : ''}`} disabled={busy || t.status === s || t.status === 'closed'} onClick={() => setStatus(s)} data-set-status={s}>
                  {t.status === s && <IconCheck size={15} />}{STATUS_BTN[s]}
                </button>
              ))}
            </div>
            <div className="ak-hint">{t.status === 'closed' ? 'เรื่องที่ปิดแล้วเปลี่ยนสถานะกลับไม่ได้' : 'เปลี่ยนสถานะแล้วผู้ใช้จะได้รับแจ้งเตือน · ตอบครั้งแรกขณะรอตรวจสอบ ระบบเปลี่ยนเป็นกำลังดำเนินการให้ · ปิดเรื่องแล้วเปิดกลับไม่ได้'}</div>
          </div>

          <div className="sp-card ak-box" data-category-box>
            <div className="ak-bt">
              <InfoTitle title="หมวดปัญหา" label="นิยามหมวดปัญหา" popId="ak-def">
                <div className="ak-def">{CATEGORY_DEF.map(([k, v]) => <p key={k}><b>{k}:</b> {v}</p>)}</div>
              </InfoTitle>
              {t.category_by && <small>{t.category_by === 'ai' && <IconSpark size={11} />}{BY_TH[t.category_by]}</small>}
            </div>
            <div className="ak-cats">
              {Object.entries(CATEGORY_TH).map(([k, v]) => (
                <button key={k} type="button" className={`sp-cat ${CATEGORY_CLASS[k]}${t.category === k ? ' on' : ''}`} disabled={busy || t.status === 'closed'} onClick={() => run(() => api.adminTicketCategory(id, k))} data-set-category={k}>{v}</button>
              ))}
            </div>
            <div className="ak-hint">{t.status === 'closed' ? 'เรื่องที่ปิดแล้วแก้หมวดปัญหาไม่ได้' : t.category ? 'แตะเพื่อเปลี่ยน ป้ายจะเป็น "แอดมินแก้"' : 'ยังไม่ติดป้าย แตะเพื่อเลือกหมวด'}</div>
          </div>

          <div className="sp-card ak-box" data-context-box>
            <div className="ak-bt">ข้อมูลประกอบ</div>
            <dl className="ak-dl">
              <dt>หน้า</dt><dd>{ctxInfo.page || '-'}</dd>
              <dt>อุปกรณ์</dt><dd>{ctxInfo.device || '-'}</dd>
              <dt>เบราว์เซอร์</dt><dd>{ctxInfo.browser || '-'}</dd>
              <dt>ตอบครั้งแรก</dt><dd>{t.first_reply_minutes === null ? 'ยังไม่ได้ตอบ' : t.first_reply_minutes < 60 ? `${t.first_reply_minutes} นาที` : `${Math.round(t.first_reply_minutes / 60)} ชม.`}</dd>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}

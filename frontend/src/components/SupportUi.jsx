import { useRef, useState } from 'react';
import { IconImage, IconClose, IconShield, IconUser } from './PlanIcons.jsx';
import { prepareAttachment } from '../utils/attachImage.js';
import { STATUS_TH, STATUS_CLASS, CATEGORY_TH, CATEGORY_CLASS, thDateTime } from '../utils/supportFormat.js';

// ชิ้นส่วนที่ใช้ร่วมกันของหน้า "ติดต่อเรา" (ผู้ใช้) และ "คำร้อง" (แอดมิน): ป้ายสถานะ ป้ายหมวด แนบรูป บทสนทนา
export const supportCss = `
.sp-card { background: var(--card); border: 1px solid var(--border); border-radius: 16px; box-shadow: var(--shadow); }
.sp-st { display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; }
.sp-st::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.sp-st.pend { background: #F3EEDC; color: #8B6914; }
.sp-st.prog { background: #E6EEF0; color: #3E6E7A; }
.sp-st.res { background: #EEF3EA; color: #4F7A4A; }
.sp-st.closed { background: #F1EDE5; color: #8A8177; }
.sp-cat { display: inline-flex; align-items: center; padding: 2px 9px; border: 1px solid; border-radius: 8px; font-size: 12px; font-weight: 600; white-space: nowrap; background: #fff; }
.sp-cat.c-ai { background: #F5F0FA; color: #6E5A86; border-color: #E3D9EE; }
.sp-cat.c-bug { background: #FBEDEA; color: #A2522A; border-color: #F0D6CC; }
.sp-cat.c-ux { background: #F3EEDC; color: #8B6914; border-color: #E9DDB4; }
.sp-cat.c-feat { background: #E6EEF0; color: #3E6E7A; border-color: #CFE0E4; }
.sp-cat.c-other { background: #F7F4EE; color: #6b6358; border-color: #E9E1D6; }
.sp-cat.c-none { color: #9a9184; border-color: #E9E1D6; border-style: dashed; }
.sp-new { display: inline-flex; align-items: center; padding: 0 7px; border-radius: 999px; background: #D9A48C; color: #fff; font-size: 10.5px; font-weight: 700; line-height: 17px; }
.sp-att { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
.sp-ab { display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border: 1px dashed #CFDCC8; border-radius: 10px; background: #F7FAF5; color: #4F6A4A; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
.sp-ab:disabled { opacity: .5; cursor: default; }
.sp-hint { font-size: 12px; color: #9a9184; }
.sp-warn { margin-top: 8px; padding: 9px 11px; border: 1px solid #EFE2CC; border-radius: 10px; background: #FBF6EE; color: #7A5B2E; font-size: 12.5px; line-height: 1.6; }
.sp-thumbs { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.sp-th { position: relative; width: 72px; height: 72px; border: 1px solid var(--border); border-radius: 10px; overflow: visible; background: #F1EDE5; }
.sp-th img { width: 100%; height: 100%; object-fit: cover; border-radius: 10px; display: block; }
.sp-x { position: absolute; top: -7px; right: -7px; display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; padding: 0; border: 1px solid var(--border); border-radius: 50%; background: #fff; color: #8A8177; cursor: pointer; }
.sp-err { margin-top: 6px; font-size: 12.5px; color: #B8304F; }
.sp-thread { display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; background: #FBF9F5; }
.sp-msg { max-width: 78%; padding: 10px 14px; border-radius: 14px; font-size: 14px; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.sp-msg small { display: block; margin-top: 4px; font-size: 11.5px; color: #9a9184; white-space: normal; }
.sp-me { align-self: flex-end; background: #E8EDE4; border-bottom-right-radius: 4px; }
.sp-them { align-self: flex-start; background: #fff; border: 1px solid #EFE9DF; border-bottom-left-radius: 4px; }
.sp-who { display: flex; align-items: center; gap: 5px; margin-bottom: 2px; font-size: 12px; font-weight: 700; color: #74896F; white-space: normal; }
.sp-who.user { color: #8A8177; }
.sp-ev { align-self: center; max-width: 90%; padding: 3px 12px; border-radius: 999px; background: #F1EDE5; color: #9a9184; font-size: 12px; text-align: center; }
.sp-mimgs { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.sp-mimgs button { padding: 0; border: 1px solid var(--border); border-radius: 8px; background: none; cursor: zoom-in; }
.sp-mimgs img { display: block; width: 96px; height: 96px; object-fit: cover; border-radius: 8px; }
.sp-gone { font-size: 12px; color: #9a9184; font-style: italic; margin-top: 6px; white-space: normal; }
.sp-view { position: fixed; inset: 0; z-index: 400; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(30, 27, 24, .75); }
.sp-view img { max-width: 100%; max-height: 100%; border-radius: 10px; background: #fff; }
.sp-view button { position: absolute; top: 14px; right: 14px; display: flex; padding: 8px; border: 0; border-radius: 50%; background: #fff; cursor: pointer; }
@media (max-width: 600px) { .sp-msg { max-width: 90%; } .sp-thread { padding: 14px; } }
`;

export const StatusPill = ({ status, waiting }) => (
  <span className={`sp-st ${STATUS_CLASS[status] || 'closed'}`} data-status={status}>
    {status === 'resolved' ? (waiting || 'แก้แล้ว') : STATUS_TH[status] || status}
  </span>
);

export const CategoryTag = ({ category }) => (
  <span className={`sp-cat ${category ? CATEGORY_CLASS[category] : 'c-none'}`} data-category={category || 'none'}>
    {category ? CATEGORY_TH[category] : 'ยังไม่ติดป้าย'}
  </span>
);

// ปุ่มแนบรูป (ไม่บังคับ ไม่เกิน max รูป) + ข้อความเตือนใต้ปุ่ม + ภาพย่อพร้อมปุ่ม × เอาออก
//  warn = แสดงข้อความเตือนว่าผู้ดูแลจะเห็นรูป (ฝั่งผู้ใช้เท่านั้น)
export function ImageAttach({ images, onChange, max = 3, disabled, warn = true }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setErr('');
    const room = max - images.length;
    if (files.length > room) setErr(`แนบได้ไม่เกิน ${max} รูป`);
    setBusy(true);
    const next = [...images];
    for (const f of files.slice(0, Math.max(0, room))) {
      try { next.push(await prepareAttachment(f)); } catch (ex) { setErr(ex.message); }
    }
    setBusy(false);
    onChange(next);
  };
  return (
    <div data-image-attach>
      <div className="sp-att">
        <button type="button" className="sp-ab" disabled={disabled || busy || images.length >= max} onClick={() => inputRef.current && inputRef.current.click()} data-attach-btn>
          <IconImage size={15} />{busy ? 'กำลังเตรียมรูป…' : 'แนบรูป'}
        </button>
        <span className="sp-hint">{images.length ? `${images.length}/${max} รูป` : `ไม่บังคับ · สูงสุด ${max} รูป`}</span>
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={pick} data-attach-input />
      </div>
      {warn && <div className="sp-warn">ผู้ดูแลระบบจะเห็นรูปที่แนบ ถ้าในภาพมียอดเงินหรือข้อมูลที่ไม่อยากให้เห็น ครอบตัดหรือปิดบังก่อนแนบได้</div>}
      {images.length > 0 && (
        <div className="sp-thumbs">
          {images.map((src, i) => (
            <div className="sp-th" key={i}>
              <img src={src} alt={`รูปที่แนบ ${i + 1}`} />
              <button type="button" className="sp-x" aria-label={`เอารูปที่ ${i + 1} ออก`} onClick={() => onChange(images.filter((_, j) => j !== i))}><IconClose size={12} /></button>
            </div>
          ))}
        </div>
      )}
      {err && <div className="sp-err" role="alert">{err}</div>}
    </div>
  );
}

// บทสนทนาในเรื่อง: viewer = 'user' | 'admin' (ข้อความของฝั่งตัวเองอยู่ขวา)
const EVENT_TH = { pending: 'รอตรวจสอบ', in_progress: 'กำลังดำเนินการ', resolved: 'แก้แล้ว รอผู้ใช้ยืนยัน', closed: 'ปิดแล้ว' };
export function Thread({ messages, viewer, imagesPurged }) {
  const [view, setView] = useState(null);
  return (
    <div className="sp-thread" data-thread>
      {messages.map((m) => {
        if (m.author === 'system') {
          const to = m.event && m.event.to ? `สถานะ: ${EVENT_TH[m.event.to] || m.event.to}` : '';
          return <div className="sp-ev" key={m.message_id}>{[to, m.body].filter(Boolean).join(' · ')} · {thDateTime(m.created_at)}</div>;
        }
        const mine = m.author === viewer;
        const who = m.author === 'admin' ? (viewer === 'admin' ? 'ผู้ดูแล (คุณ)' : 'ผู้ดูแลระบบ') : viewer === 'user' ? '' : 'ผู้ใช้';
        return (
          <div className={`sp-msg ${mine ? 'sp-me' : 'sp-them'}`} key={m.message_id} data-msg={m.author}>
            {who && <div className={`sp-who${m.author === 'user' ? ' user' : ''}`}>{m.author === 'admin' ? <IconShield size={13} /> : <IconUser size={13} />}{who}</div>}
            {m.body}
            {m.images && m.images.length > 0 && (
              <div className="sp-mimgs">
                {m.images.map((src, i) => <button type="button" key={i} onClick={() => setView(src)} aria-label="ดูรูปขนาดเต็ม"><img src={src} alt={`รูปที่แนบ ${i + 1}`} /></button>)}
              </div>
            )}
            <small>{thDateTime(m.created_at)}</small>
          </div>
        );
      })}
      {imagesPurged && <div className="sp-gone">รูปที่แนบในเรื่องนี้ถูกลบแล้ว (ลบอัตโนมัติเมื่อปิดเรื่องครบ 30 วัน)</div>}
      {view && (
        <div className="sp-view" onClick={() => setView(null)} role="dialog" aria-label="รูปขนาดเต็ม">
          <img src={view} alt="รูปที่แนบ" />
          <button type="button" aria-label="ปิด" onClick={() => setView(null)}><IconClose size={18} /></button>
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import InfoTitle from '../components/InfoTitle.jsx';
import { supportCss, StatusPill, ImageAttach } from '../components/SupportUi.jsx';
import { IconChat, IconSend, IconBug, IconBulb, IconMore, IconChevronRight } from '../components/PlanIcons.jsx';
import { deviceContext, thDateTime } from '../utils/supportFormat.js';
import { thDate } from '../utils/adminFormat.js';

// ติดต่อเรา (ผู้ใช้): ส่งเรื่องถึงผู้ดูแลระบบ + รายการ "เรื่องของฉัน"
//  หัวข้อและรายละเอียดต้องกรอก แนบรูปได้ไม่เกิน 3 รูป (ไม่บังคับ) เรื่องที่ยังไม่จบ (รอตรวจสอบ/กำลังดำเนินการ) ได้ไม่เกิน 3 เรื่อง
const css = `
.ct-head { margin-bottom: 16px; }
.ct-head h2 { display: inline-flex; align-items: center; gap: 10px; margin: 0; font-size: 24px; }
.ct-head h2 svg { color: var(--primary-dark, #74896F); }
.ct-grid { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 16px; align-items: start; }
.ct-pad { padding: 20px; }
.ct-title { display: flex; align-items: center; gap: 8px; margin: 0 0 14px; font-size: 16px; font-weight: 700; }
.ct-title svg { color: var(--primary-dark, #74896F); }
.ct-title small { margin-left: auto; font-size: 12.5px; font-weight: 400; color: #9a9184; }
.ct-lb { display: block !important; margin: 12px 0 6px !important; font-size: 13px; font-weight: 600; }
.ct-caps { display: flex; flex-wrap: wrap; gap: 8px; }
.ct-cap { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border: 1px solid var(--border); border-radius: 999px; background: #fff; color: #6b6358; font: inherit; font-size: 13.5px; cursor: pointer; }
.ct-cap.on { background: #E8EDE4; border-color: #CFDCC8; color: #40563C; font-weight: 700; }
.ct-in { width: 100%; box-sizing: border-box; }
.ct-in.bad { border-color: #D98A9C; }
textarea.ct-in { min-height: 110px; resize: vertical; }
.ct-meta { display: flex; justify-content: space-between; gap: 8px; margin-top: 4px; font-size: 12px; color: #9a9184; }
.ct-meta .e { color: #B8304F; }
.ct-note { display: flex; gap: 8px; margin-top: 12px; padding: 10px 12px; border: 1px solid #E1E9DC; border-radius: 10px; background: #F4F7F1; color: #55704F; font-size: 12.5px; line-height: 1.6; }
.ct-note svg { flex: 0 0 auto; margin-top: 2px; }
.ct-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-top: 14px; }
.ct-quota { font-size: 12.5px; color: #9a9184; }
.ct-quota.full { color: #A86A4F; font-weight: 600; }
.ct-btn { display: inline-flex; align-items: center; gap: 6px; padding: 10px 18px; border: 0; border-radius: 10px; background: #74896F; color: #fff; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.ct-btn:disabled { opacity: .55; cursor: default; }
.ct-ok { margin-bottom: 12px; padding: 11px 14px; border: 1px solid #D7E1D1; border-radius: 12px; background: #EEF4EA; color: #40563C; font-size: 13.5px; }
.ct-err { margin-top: 10px; padding: 9px 12px; border-radius: 10px; background: #FBEDEA; color: #A2522A; font-size: 13px; }
.ct-tk { display: flex; align-items: center; gap: 12px; padding: 13px 0; border-bottom: 1px solid #F3EEE5; color: inherit; text-decoration: none; }
.ct-tk:last-child { border-bottom: 0; }
.ct-tk:hover .ct-chev { color: var(--primary-dark, #74896F); }
.ct-tki { display: flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 34px; height: 34px; border-radius: 10px; background: #F1EDE5; color: #74896F; }
.ct-tkt { flex: 1; min-width: 0; }
.ct-tkt b { display: flex; align-items: center; gap: 6px; overflow: hidden; font-weight: 600; }
.ct-tkt b span.t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ct-tkt > span { font-size: 12px; color: #9a9184; }
.ct-chev { color: #C2B9AB; display: flex; }
.ct-empty { padding: 24px 0; text-align: center; color: #9a9184; font-size: 13px; }
@media (max-width: 900px) { .ct-grid { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 600px) { .ct-pad { padding: 16px; } }
`;

const TYPES = [
  { key: 'problem', label: 'แจ้งปัญหา', icon: IconBug },
  { key: 'suggestion', label: 'ข้อเสนอแนะ', icon: IconBulb },
  { key: 'other', label: 'อื่น ๆ', icon: IconMore },
];
const ICON = { problem: IconBug, suggestion: IconBulb, other: IconMore };
const MAX_SUBJECT = 100;
const MAX_BODY = 1000;
const n = (s) => Array.from(s || '').length;

function subline(t) {
  if (t.status === 'resolved') return 'แก้แล้ว · รอคุณยืนยัน';
  if (t.status === 'closed') return `ปิดเมื่อ ${thDate(t.closed_at || t.updated_at)}`;
  if (t.last_admin_at) return `ผู้ดูแลตอบล่าสุด ${thDateTime(t.last_admin_at)}`;
  return `ส่งเมื่อ ${thDate(t.created_at)}`;
}

export default function Contact() {
  const navigate = useNavigate();
  const [type, setType] = useState('problem');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [images, setImages] = useState([]);
  const [fieldErr, setFieldErr] = useState({});
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState(null);
  const [openCount, setOpenCount] = useState(0);
  const [maxOpen, setMaxOpen] = useState(3);

  const load = useCallback(() => {
    api.supportList().then((r) => { setList(r.data || []); setOpenCount(r.open_count || 0); setMaxOpen(r.max_open || 3); }).catch((e) => setError(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);

  const full = openCount >= maxOpen;
  const submit = async (e) => {
    e.preventDefault();
    setError(''); setOk('');
    const fe = {};
    if (!subject.trim()) fe.subject = 'กรุณากรอกหัวข้อ';
    else if (n(subject.trim()) > MAX_SUBJECT) fe.subject = `หัวข้อต้องไม่เกิน ${MAX_SUBJECT} ตัวอักษร`;
    if (!body.trim()) fe.body = 'กรุณากรอกรายละเอียด';
    else if (n(body.trim()) > MAX_BODY) fe.body = `รายละเอียดต้องไม่เกิน ${MAX_BODY.toLocaleString('en-US')} ตัวอักษร`;
    setFieldErr(fe);
    if (fe.subject || fe.body) return;
    setBusy(true);
    try {
      const r = await api.supportCreate({ type, subject: subject.trim(), body: body.trim(), images, context: type === 'problem' ? deviceContext() : undefined });
      setSubject(''); setBody(''); setImages([]); setFieldErr({});
      setOk(r.message || 'ส่งเรื่องแล้ว');
      load();
    } catch (ex) {
      const f = ex.data && ex.data.field;
      if (f === 'subject' || f === 'body') setFieldErr({ [f]: ex.message });
      else setError(ex.message);
    } finally { setBusy(false); }
  };

  return (
    <div data-contact-page>
      <style>{supportCss}</style>
      <style>{css}</style>
      <div className="ct-head">
        <InfoTitle as="h2" title={<><IconChat size={24} />ติดต่อเรา</>} label="คำอธิบายหน้านี้" popId="ct-info">
          <p>ส่งเรื่องถึงผู้ดูแลระบบ เช่น แจ้งปัญหาการใช้งาน หรือเสนอแนะสิ่งที่อยากให้มี ผู้ดูแลจะตอบกลับในเรื่องนั้นและแจ้งเตือนคุณที่กระดิ่ง คุยต่อในเรื่องเดิมได้จนกว่าเรื่องจะปิด</p>
        </InfoTitle>
      </div>

      <div className="ct-grid">
        <form className="sp-card ct-pad" onSubmit={submit} noValidate data-contact-form>
          <div className="ct-title"><IconSend size={17} />ส่งเรื่องถึงผู้ดูแลระบบ</div>
          {ok && <div className="ct-ok" role="status" data-contact-ok>{ok}</div>}

          <span className="ct-lb">ประเภท</span>
          <div className="ct-caps" role="radiogroup" aria-label="ประเภท">
            {TYPES.map((t) => (
              <button key={t.key} type="button" role="radio" aria-checked={type === t.key} className={`ct-cap${type === t.key ? ' on' : ''}`} onClick={() => setType(t.key)} data-type={t.key}>
                <t.icon size={15} />{t.label}
              </button>
            ))}
          </div>

          <label className="ct-lb" htmlFor="ct-subject">หัวข้อ</label>
          <input id="ct-subject" className={`ct-in${fieldErr.subject ? ' bad' : ''}`} value={subject} maxLength={MAX_SUBJECT + 20} onChange={(e) => { setSubject(e.target.value); if (fieldErr.subject) setFieldErr((f) => ({ ...f, subject: '' })); }} placeholder="สรุปสั้น ๆ เช่น สแกนใบเสร็จแล้ววันที่ไม่ขึ้น" data-subject />
          <div className="ct-meta"><span className="e" role="alert">{fieldErr.subject || ''}</span><span>{n(subject)}/{MAX_SUBJECT}</span></div>

          <label className="ct-lb" htmlFor="ct-body">รายละเอียด</label>
          <textarea id="ct-body" className={`ct-in${fieldErr.body ? ' bad' : ''}`} value={body} onChange={(e) => { setBody(e.target.value); if (fieldErr.body) setFieldErr((f) => ({ ...f, body: '' })); }} placeholder={type === 'problem' ? 'เกิดอะไรขึ้น ทำอะไรอยู่ตอนนั้น และคาดว่าควรเป็นอย่างไร' : 'เล่ารายละเอียดได้เลย'} data-body />
          <div className="ct-meta"><span className="e" role="alert">{fieldErr.body || ''}</span><span>{n(body).toLocaleString('en-US')}/{MAX_BODY.toLocaleString('en-US')}</span></div>

          <div className="sp-hint" style={{ marginTop: 10 }}>ถ้ามีภาพหน้าจอหรือรูปใบเสร็จ แนบมาด้วยจะช่วยให้หาสาเหตุได้เร็วขึ้น</div>
          <ImageAttach images={images} onChange={setImages} />

          {error && <div className="ct-err" role="alert">{error}</div>}

          <div className="ct-foot">
            <span className={`ct-quota${full ? ' full' : ''}`} data-quota>{full ? `มีเรื่องที่ยังไม่จบครบ ${maxOpen} เรื่องแล้ว คุยต่อในเรื่องเดิมได้` : `เรื่องที่ยังไม่จบ ${openCount} จาก ${maxOpen} เรื่อง`}</span>
            <button type="submit" className="ct-btn" disabled={busy || full} data-contact-submit><IconSend size={15} />{busy ? 'กำลังส่ง…' : 'ส่งเรื่อง'}</button>
          </div>
        </form>

        <div className="sp-card ct-pad" data-my-tickets>
          <div className="ct-title"><IconChat size={17} />เรื่องของฉัน{list && <small>{list.length} เรื่อง</small>}</div>
          {list === null ? <div className="ct-empty">กำลังโหลด...</div> : list.length === 0 ? <div className="ct-empty">ยังไม่มีเรื่องที่ส่ง</div> : list.map((t) => {
            const Ic = ICON[t.type] || IconMore;
            return (
              <Link key={t.ticket_id} to={`/contact/${t.ticket_id}`} className="ct-tk" data-ticket={t.ticket_id} onClick={(e) => { e.preventDefault(); navigate(`/contact/${t.ticket_id}`); }}>
                <span className="ct-tki"><Ic size={16} /></span>
                <div className="ct-tkt"><b><span className="t">{t.subject}</span>{t.unread && <span className="sp-new">ใหม่</span>}</b><span>{subline(t)}</span></div>
                <StatusPill status={t.status} />
                <span className="ct-chev"><IconChevronRight size={16} /></span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

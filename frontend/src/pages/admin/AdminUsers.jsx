import { useCallback, useEffect, useRef, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { IconSearch, IconClose, IconUsers, IconAt, IconChevronRight } from '../../components/PlanIcons.jsx';
import SoftSelect from '../../components/SoftSelect.jsx';
import { AdminHead } from './adminUi.jsx';
import { thDate, relTime } from '../../utils/adminFormat.js';

// ผู้ใช้ (แอดมิน): 2 แท็บ "ผู้ใช้" / "คำขอเปลี่ยนชื่อผู้ใช้"
//  - เห็นเฉพาะข้อมูลบัญชี (ชื่อ ชื่อผู้ใช้ อีเมลปิดบางส่วน วันสมัคร ใช้งานล่าสุด สถานะ บทบาท) ไม่มีข้อมูลการเงิน
//  - ระงับบัญชีต้องใส่เหตุผล / เปิดใช้งานใส่เหตุผลได้ / ทำกับบัญชีตัวเองและบัญชีผู้ดูแลไม่ได้ (หลังบ้านกันซ้ำ)
const css = `
.au-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
.au-tab { display: inline-flex; align-items: center; gap: 6px; padding: 8px 16px; border: 1px solid var(--border); border-radius: 999px; background: #fff; color: #6b6358; font: inherit; font-size: 13.5px; cursor: pointer; }
.au-tab:hover { color: var(--primary-dark, #74896F); }
.au-tab.on { background: #E8EDE4; border-color: #D7E1D1; color: #40563C; font-weight: 700; }
.au-cnt { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 6px; border-radius: 999px; background: #D9A48C; color: #fff; font-size: 11px; font-weight: 700; }
.au-card { background: var(--card); border: 1px solid var(--border); border-radius: 16px; box-shadow: var(--shadow); overflow: hidden; }
.au-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 14px 16px; border-bottom: 1px solid #EFE9DF; }
.au-search { flex: 1 1 260px; display: flex; align-items: center; gap: 8px; height: 42px; padding: 0 12px; box-sizing: border-box; border: 1px solid var(--border); border-radius: 10px; background: #fff; color: #9a9184; }
.au-search input { flex: 1; width: auto; min-width: 0; padding: 0; border: 0; outline: 0; box-shadow: none; background: transparent; font: inherit; font-size: 14px; color: var(--text); }
.au-search input:focus { box-shadow: none; }
.au-search:focus-within { border-color: var(--primary); }
.au-filter { flex: 0 1 230px; min-width: 190px; }
.au-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.au-chip { padding: 7px 14px; border: 1px solid var(--border); border-radius: 999px; background: #fff; color: #6b6358; font: inherit; font-size: 13px; cursor: pointer; }
.au-chip.on { background: #E8EDE4; border-color: #D7E1D1; color: #40563C; font-weight: 700; }
.au-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
.au-table th { padding: 11px 16px; text-align: left; font-size: 12.5px; font-weight: 600; color: #9a9184; border-bottom: 1px solid #EFE9DF; white-space: nowrap; }
.au-table td { padding: 12px 16px; border-bottom: 1px solid #F3EEE5; vertical-align: middle; }
.au-table tr:last-child td { border-bottom: 0; }
.au-table tbody tr { cursor: pointer; transition: background .12s; }
.au-table tbody tr:hover td { background: #FBF8F2; }
.au-table tbody tr:hover .au-chev { color: var(--primary-dark, #74896F); }
.au-u { display: flex; align-items: center; gap: 11px; min-width: 0; }
.au-av { display: flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 36px; height: 36px; border-radius: 50%; font-weight: 700; font-size: 14px; color: #4F6A4A; }
.au-name { min-width: 0; }
.au-name b { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-weight: 600; }
.au-name span { font-size: 12px; color: #9a9184; }
.au-muted { color: #8A8177; white-space: nowrap; }
.au-pill { display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; }
.au-pill::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.au-pill.active { background: #EEF3EA; color: #4F7A4A; }
.au-pill.suspended { background: #F6E9E5; color: #A86A4F; }
.au-role { padding: 1px 8px; border: 1px solid #CFDCC8; border-radius: 999px; background: #F4F7F1; color: #4F6A4A; font-size: 11px; font-weight: 700; }
.au-chev { width: 28px; color: #C2B9AB; text-align: right; }
.au-empty { padding: 32px 16px; text-align: center; color: var(--muted); font-size: 13px; }
.au-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 11px 16px; border-top: 1px solid #EFE9DF; font-size: 12.5px; color: #9a9184; }
.au-pager { display: flex; align-items: center; gap: 8px; }
.au-pager button { padding: 6px 12px; border: 1px solid var(--border); border-radius: 8px; background: #fff; font: inherit; font-size: 13px; color: var(--text); cursor: pointer; }
.au-pager button:disabled { opacity: .45; cursor: default; }
.au-ov { position: fixed; inset: 0; z-index: 300; background: rgba(63, 58, 52, .28); display: flex; justify-content: flex-end; }
.au-drawer { width: min(400px, 100%); height: 100%; overflow-y: auto; background: var(--card); box-shadow: -8px 0 24px rgba(63, 58, 52, .12); padding: 20px; box-sizing: border-box; }
.au-dh { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 14px; }
.au-dh h2 { margin: 0; font-size: 18px; }
.au-dh span { font-size: 13px; color: var(--muted); }
.au-x { display: inline-flex; padding: 6px; border: 0; border-radius: 8px; background: none; color: var(--muted); cursor: pointer; }
.au-x:hover { background: #F3EFE6; }
.au-dl { display: grid; grid-template-columns: 110px 1fr; gap: 8px 10px; margin: 0 0 16px; font-size: 14px; }
.au-dl dt { color: var(--muted); }
.au-dl dd { margin: 0; overflow-wrap: anywhere; }
.au-note { padding: 10px 12px; border-radius: 10px; background: #F7F4EE; color: #6b6358; font-size: 13px; line-height: 1.6; }
.au-act { margin-top: 6px; padding-top: 14px; border-top: 1px solid var(--border); }
.au-act label { display: block !important; margin-bottom: 6px; font-size: 13px; font-weight: 600; }
.au-act textarea, .au-rq textarea { width: 100%; box-sizing: border-box; min-height: 70px; padding: 9px 11px; border: 1px solid var(--border); border-radius: 10px; font: inherit; font-size: 14px; resize: vertical; }
.au-hint { margin-top: 4px; font-size: 12px; color: var(--muted); }
.au-btns { display: flex; gap: 8px; margin-top: 10px; }
.au-btn { padding: 9px 14px; border: 1px solid transparent; border-radius: 10px; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.au-btn:disabled { opacity: .5; cursor: default; }
.au-btn.danger { background: #C98278; color: #fff; }
.au-btn.ok { background: #74896F; color: #fff; }
.au-btn.light { background: #fff; border-color: var(--border); color: var(--text); }
.au-err { margin-top: 8px; color: #B8304F; font-size: 13px; }
.au-tp { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--border); }
.au-tp h3 { display: flex; align-items: center; gap: 6px; margin: 0 0 4px; font-size: 14px; }
.au-tp-open { margin-top: 8px; }
.au-tp-chk { display: flex !important; flex-direction: row !important; gap: 8px; align-items: flex-start; margin: 10px 0 10px !important; padding: 9px 10px; border: 1px solid #F0E4CC; border-radius: 10px; background: #FBF6EC; font-weight: 400 !important; line-height: 1.45; cursor: pointer; }
.au-tp-chk input { flex: none; width: auto; margin: 3px 0 0; padding: 0; accent-color: #74896F; }
.au-tp input[type="password"] { width: 100%; box-sizing: border-box; }
.au-tp-pw { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 10px 0 6px; padding: 12px 14px; border: 1px dashed #B9C9B1; border-radius: 12px; background: #F3F6EF; font-family: ui-monospace, Consolas, monospace; font-size: 19px; font-weight: 700; letter-spacing: 1px; color: #2F4A2C; }
.au-sel { user-select: all; -webkit-user-select: all; cursor: text; }
.au-tp-copy { display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; border: 1px solid #C9D5C2; border-radius: 8px; background: #fff; font: inherit; font-family: inherit; font-size: 12.5px; font-weight: 600; letter-spacing: 0; color: #40563C; cursor: pointer; }
.au-tp-warn { display: flex; gap: 8px; margin-top: 8px; padding: 9px 11px; border-radius: 10px; background: #FDF3E7; color: #8A4B1F; font-size: 12.5px; line-height: 1.5; }
.au-tp-mail { margin-top: 10px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 10px; background: #fff; font-size: 12.5px; line-height: 1.6; color: #5B544B; }
.au-tp-mail b { display: block; margin-bottom: 2px; font-size: 12px; color: #8A8177; }
.au-msg { margin-bottom: 12px; padding: 10px 12px; border-radius: 10px; background: #EEF4EA; color: #40563C; font-size: 13px; }
.au-rq { display: flex; flex-direction: column; gap: 10px; padding: 16px; }
.au-dh .au-u { align-items: center; }
.au-ri { padding: 14px 16px; border: 1px solid #EFE9DF; border-radius: 12px; background: #fff; }
.au-rt { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.au-rt b { font-weight: 600; }
.au-rn { display: flex; align-items: center; gap: 6px; margin-top: 6px; font-size: 15px; }
.au-rn .from { color: var(--muted); text-decoration: line-through; }
.au-rn .to { color: #40563C; font-weight: 700; }
.au-rr { margin-top: 6px; font-size: 13px; color: #6b6358; }
@media (max-width: 760px) {
  .au-filter { flex: 1 1 100%; }
  .au-table thead, .au-table .au-chev { display: none; }
  .au-table, .au-table tbody, .au-table tr, .au-table td { display: block; width: 100%; box-sizing: border-box; }
  .au-table tr { padding: 12px 16px; border-bottom: 1px solid #F3EEE5; }
  .au-table td.au-cell-user { margin-bottom: 4px; }
  .au-table td { padding: 2px 0; border: 0; }
  .au-table td[data-k]::before { content: attr(data-k) " "; color: var(--muted); font-size: 12px; }
}
`;

const FILTERS = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'suspended', label: 'ถูกระงับ' },
  { key: 'inactive', label: 'ไม่ได้ใช้งานเกิน 30 วัน' },
];
const REQ_STATUS = [
  { key: 'pending', label: 'รออนุมัติ' },
  { key: 'approved', label: 'อนุมัติแล้ว' },
  { key: 'rejected', label: 'ปฏิเสธแล้ว' },
];
const ROLE_TH = { owner: 'เจ้าของ', admin: 'แอดมิน' };
const FILTER_OPTIONS = FILTERS.map((f) => ({ value: f.key, label: `สถานะ: ${f.label}` }));
// วงกลมตัวอักษรแรกของชื่อ (สีอ่อนวนตามรหัสผู้ใช้ ไม่มีความหมายอื่น)
const AV_BG = ['#E3E9DE', '#E6EEF0', '#EFEBDD', '#F0E6E2', '#E9E6F0'];
const initial = (u) => Array.from(String(u.full_name || u.username || '?').trim())[0] || '?';
const avBg = (u) => AV_BG[String(u.user_id || '').split('').reduce((s, c) => s + c.charCodeAt(0), 0) % AV_BG.length];
function UserAvatar({ u, size = 36 }) {
  return <span className="au-av" style={{ background: avBg(u), width: size, height: size }}>{initial(u)}</span>;
}

const IconLock = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5E7558" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>);
const IconCopy = () => (<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5h10" /></svg>);
const thDateTime = (d) => new Date(d).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
// คัดลอก: ใช้ clipboard API ก่อน ถ้าเบราว์เซอร์ไม่ให้ (ไม่ใช่ https / ไม่อนุญาต) ใช้วิธีเลือกข้อความแล้วสั่งคัดลอกแทน
async function copyText(t) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(t); return true; }
  } catch { /* ลองวิธีสำรอง */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = t;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.left = '0'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus(); ta.select(); ta.setSelectionRange(0, t.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
}

// ตั้งรหัสผ่านชั่วคราว (ผู้ใช้ลืมรหัสผ่านแล้วติดต่อมา) — รหัสแสดงครั้งเดียว ผู้ใช้ต้องตั้งรหัสใหม่ทันทีหลังเข้าสู่ระบบ
function TempPassword({ u, onIssued }) {
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState(false);
  const [reason, setReason] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState(null);
  const [copied, setCopied] = useState('');
  const who = u.username ? `@${u.username}` : u.email;
  const mail = res ? `สวัสดีค่ะ รหัสผ่านชั่วคราวของบัญชี ${who} คือ ${res.temp_password} ใช้ได้ภายใน 24 ชั่วโมง (ถึง ${thDateTime(res.expires_at)} น.) เข้าสู่ระบบแล้วระบบจะให้ตั้งรหัสผ่านใหม่ทันทีค่ะ` : '';
  const submit = async () => {
    if (!checked) { setErr('กรุณาติ๊กยืนยันว่าตรวจอีเมลผู้ติดต่อแล้ว'); return; }
    if (!reason.trim()) { setErr('กรุณาระบุเหตุผล'); return; }
    if (Array.from(reason).length > 100) { setErr('เหตุผลต้องไม่เกิน 100 ตัวอักษร'); return; }
    if (!pw) { setErr('กรุณากรอกรหัสผ่านของคุณ'); return; }
    setBusy(true); setErr('');
    try {
      const r = await api.adminTempPassword(u.user_id, { email_checked: true, reason: reason.trim(), password: pw });
      setRes(r.data); setPw('');
      if (onIssued) onIssued();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  // คัดลอกไม่ได้ (เช่น เบราว์เซอร์บล็อก) บอกให้เลือกข้อความเอง — รหัสและข้อความเลือกได้ทั้งก้อนด้วยการคลิก
  const copy = async (what, t) => { const ok = await copyText(t); setCopied(ok ? what : `fail-${what}`); setTimeout(() => setCopied(''), ok ? 1600 : 4000); };

  if (res) {
    return (
      <div className="au-tp" data-temp-result>
        <h3><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4F7A4A" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.5 2.5L16 9.5" /></svg>สร้างรหัสชั่วคราวแล้ว</h3>
        <div className="au-tp-pw"><span data-temp-pw className="au-sel">{res.temp_password}</span><button type="button" className="au-tp-copy" onClick={() => copy('pw', res.temp_password)}><IconCopy />{copied === 'pw' ? 'คัดลอกแล้ว' : copied === 'fail-pw' ? 'คัดลอกไม่ได้' : 'คัดลอก'}</button></div>
        <div className="au-hint">ใช้ได้ถึง {thDateTime(res.expires_at)} น. (24 ชั่วโมง) · รหัสเดิมใช้ไม่ได้แล้ว และอุปกรณ์ที่ล็อกอินค้างไว้ถูกออกจากระบบแล้ว</div>
        <div className="au-tp-warn">รหัสนี้แสดงครั้งเดียว ปิดหน้าต่างแล้วจะดูอีกไม่ได้ ถ้าหายให้สร้างใหม่</div>
        <div className="au-tp-mail"><b>ข้อความตัวอย่างสำหรับตอบอีเมล ({u.email})</b><span className="au-sel">{mail}</span></div>
        {copied.startsWith('fail') && <div className="au-err" role="alert">เบราว์เซอร์ไม่อนุญาตให้คัดลอก คลิกที่รหัสหรือข้อความเพื่อเลือกทั้งหมด แล้วกด Ctrl+C</div>}
        <div className="au-btns"><button type="button" className="au-btn light" onClick={() => copy('mail', mail)}>{copied === 'mail' ? 'คัดลอกแล้ว' : copied === 'fail-mail' ? 'คัดลอกไม่ได้' : 'คัดลอกข้อความ'}</button></div>
      </div>
    );
  }
  return (
    <div className="au-tp" data-temp-password>
      <h3><IconLock />ตั้งรหัสผ่านชั่วคราว</h3>
      <div className="au-hint">ใช้เมื่อผู้ใช้ลืมรหัสผ่านและติดต่อมา ระบบจะสุ่มรหัสให้ ผู้ใช้ต้องตั้งรหัสใหม่ทันทีหลังเข้าสู่ระบบ</div>
      {!open ? (
        <div className="au-tp-open"><button type="button" className="au-btn light" onClick={() => setOpen(true)} data-temp-open>ตั้งรหัสผ่านชั่วคราว</button></div>
      ) : (
        <>
          <label className="au-tp-chk"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} data-temp-check /><span>ตรวจแล้วว่าอีเมลที่ติดต่อมาคือ <b>{u.email}</b> (อีเมลที่ใช้สมัคร)</span></label>
          <label htmlFor="au-tp-reason">เหตุผล</label>
          <textarea id="au-tp-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เช่น ผู้ใช้ลืมรหัสผ่าน ติดต่อทางอีเมล" data-temp-reason />
          <label htmlFor="au-tp-pw" style={{ marginTop: 10 }}>รหัสผ่านของคุณ (ยืนยันตัวตนผู้ดูแล)</label>
          <input id="au-tp-pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" data-temp-admin-pw />
          {err && <div className="au-err" role="alert">{err}</div>}
          <div className="au-btns">
            <button type="button" className="au-btn ok" disabled={busy} onClick={submit} data-temp-submit>{busy ? 'กำลังสร้าง…' : 'สร้างรหัสชั่วคราว'}</button>
            <button type="button" className="au-btn light" onClick={() => { setOpen(false); setErr(''); }}>ยกเลิก</button>
          </div>
        </>
      )}
    </div>
  );
}

function UserDrawer({ u, me, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const suspended = u.status === 'suspended';
  const self = me && me.username && u.username === me.username;
  const locked = u.role !== 'user' || self;
  const len = Array.from(reason).length;

  const submit = async () => {
    if (!suspended && !reason.trim()) { setErr('กรุณาระบุเหตุผลในการระงับบัญชี'); return; }
    if (len > 100) { setErr('เหตุผลต้องไม่เกิน 100 ตัวอักษร'); return; }
    setBusy(true); setErr('');
    try {
      const r = suspended ? await api.adminUnsuspend(u.user_id, reason.trim()) : await api.adminSuspend(u.user_id, reason.trim());
      onDone(r.message || 'บันทึกแล้ว');
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="au-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} data-user-drawer>
      <div className="au-drawer" role="dialog" aria-modal="true" aria-label="ข้อมูลผู้ใช้">
        <div className="au-dh">
          <div className="au-u"><UserAvatar u={u} size={44} /><div><h2>{u.full_name || '(ไม่มีชื่อ)'}</h2><span>{u.username ? `@${u.username}` : 'ยังไม่ได้ตั้งชื่อผู้ใช้'}</span></div></div>
          <button type="button" className="au-x" onClick={onClose} aria-label="ปิด"><IconClose size={18} /></button>
        </div>
        <dl className="au-dl">
          <dt>อีเมล</dt><dd>{u.email}</dd>
          <dt>บทบาท</dt><dd>{ROLE_TH[u.role] || 'ผู้ใช้'}</dd>
          <dt>วันสมัคร</dt><dd>{thDate(u.created_at)}</dd>
          <dt>ใช้งานล่าสุด</dt><dd>{u.last_active_at ? (relTime(u.last_active_at) === thDate(u.last_active_at) ? thDate(u.last_active_at) : `${relTime(u.last_active_at)} (${thDate(u.last_active_at)})`) : 'ยังไม่มีข้อมูล'}</dd>
          <dt>สถานะ</dt><dd><span className={`au-pill ${suspended ? 'suspended' : 'active'}`}>{suspended ? 'ถูกระงับ' : 'ใช้งานได้'}</span></dd>
          {suspended && u.suspended_reason && (<><dt>เหตุผลที่ระงับ</dt><dd>{u.suspended_reason}</dd></>)}
        </dl>
        <div className="au-note">ผู้ดูแลระบบไม่เห็นข้อมูลการเงินของผู้ใช้ และแก้ไขข้อมูลในบัญชีผู้ใช้แทนเจ้าของบัญชีไม่ได้</div>

        <div className="au-act">
          {locked ? (
            <div className="au-hint">{self ? 'ไม่สามารถระงับบัญชีของตัวเองได้' : 'บัญชีผู้ดูแลระบบต้องให้เจ้าของลดสิทธิ์ก่อน จึงจะระงับได้'}</div>
          ) : (
            <>
              <label htmlFor="au-reason">{suspended ? 'เปิดใช้งานบัญชีอีกครั้ง' : 'ระงับบัญชีนี้'}</label>
              <textarea id="au-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={suspended ? 'เหตุผล (ไม่บังคับ)' : 'เหตุผล เช่น ส่งสแปม ใช้งานผิดเงื่อนไข (จำเป็น)'} data-reason />
              <div className="au-hint">{len}/100 ตัวอักษร · {suspended ? 'ผู้ใช้จะเข้าสู่ระบบได้ตามปกติ' : 'ผู้ใช้จะถูกออกจากระบบทันทีและเข้าสู่ระบบไม่ได้จนกว่าจะเปิดใช้งาน'}</div>
              {err && <div className="au-err" role="alert">{err}</div>}
              <div className="au-btns">
                <button type="button" className={`au-btn ${suspended ? 'ok' : 'danger'}`} disabled={busy} onClick={submit} data-submit>{suspended ? 'เปิดใช้งาน' : 'ระงับบัญชี'}</button>
                <button type="button" className="au-btn light" onClick={onClose}>ยกเลิก</button>
              </div>
            </>
          )}
        </div>
        {!locked && !suspended && <TempPassword u={u} />}
      </div>
    </div>
  );
}

function UsersTab() {
  const { user: me } = useAuth();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(20);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [msg, setMsg] = useState('');
  const timer = useRef(null);

  // พิมพ์ค้นหาแล้วรอ 350 มิลลิวินาทีค่อยโหลด
  const onSearch = (v) => {
    setSearch(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { setQuery(v.trim()); setPage(1); }, 350);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const load = useCallback(() => {
    const params = { page, search: query };
    if (filter === 'suspended') params.status = 'suspended';
    if (filter === 'inactive') params.inactive = 30;
    api.adminUsers(params)
      .then((r) => { setRows(r.data || []); setTotal((r.pagination && r.pagination.total) || 0); setLimit((r.pagination && r.pagination.limit) || 20); setError(''); })
      .catch((e) => setError(e.message));
  }, [page, query, filter]);
  useEffect(() => { load(); }, [load]);

  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div data-users-tab>
      {msg && <div className="au-msg" role="status">{msg}</div>}
      {error && <div className="alert">{error}</div>}
      <div className="au-card">
        <div className="au-bar">
          <div className="au-search"><IconSearch size={16} /><input type="search" value={search} onChange={(e) => onSearch(e.target.value)} placeholder="ค้นหาชื่อ ชื่อผู้ใช้ หรืออีเมล" aria-label="ค้นหาผู้ใช้" data-user-search /></div>
          <div className="au-filter">
            <SoftSelect options={FILTER_OPTIONS} value={filter} onChange={(v) => { setFilter(v); setPage(1); }} ariaLabel="กรองตามสถานะ" data-user-filter />
          </div>
        </div>
        {rows === null ? <div className="au-empty">กำลังโหลด...</div> : rows.length === 0 ? <div className="au-empty">ไม่พบผู้ใช้ตามเงื่อนไขนี้</div> : (
          <table className="au-table">
            <thead><tr><th>ผู้ใช้</th><th>อีเมล</th><th>วันสมัคร</th><th>ใช้งานล่าสุด</th><th>สถานะ</th><th aria-hidden="true" /></tr></thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.user_id} onClick={() => { setMsg(''); setOpen(u); }} data-user-row={u.user_id}>
                  <td className="au-cell-user"><div className="au-u"><UserAvatar u={u} /><div className="au-name"><b>{u.full_name || '(ไม่มีชื่อ)'}{ROLE_TH[u.role] && <span className="au-role">{ROLE_TH[u.role]}</span>}</b><span>{u.username ? `@${u.username}` : 'ยังไม่ได้ตั้งชื่อผู้ใช้'}</span></div></div></td>
                  <td className="au-muted" data-k="อีเมล">{u.email}</td>
                  <td className="au-muted" data-k="สมัคร">{thDate(u.created_at)}</td>
                  <td className="au-muted" data-k="ใช้งานล่าสุด">{u.last_active_at ? relTime(u.last_active_at) : 'ยังไม่มีข้อมูล'}</td>
                  <td><span className={`au-pill ${u.status === 'suspended' ? 'suspended' : 'active'}`}>{u.status === 'suspended' ? 'ถูกระงับ' : 'ใช้งานได้'}</span></td>
                  <td className="au-chev"><IconChevronRight size={16} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows && rows.length > 0 && (
          <div className="au-foot">
            <span>แสดง {rows.length} จาก {total} บัญชี</span>
            {total > limit && (
              <div className="au-pager">
                <span>หน้า {page} / {pages}</span>
                <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>ก่อนหน้า</button>
                <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>ถัดไป</button>
              </div>
            )}
          </div>
        )}
      </div>
      {open && <UserDrawer u={open} me={me} onClose={() => setOpen(null)} onDone={(m) => { setOpen(null); setMsg(m); load(); }} />}
    </div>
  );
}

function RequestsTab({ onChanged }) {
  const [status, setStatus] = useState('pending');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [rejecting, setRejecting] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    api.adminUsernameRequests({ status })
      .then((r) => { setRows(r.data || []); setError(''); })
      .catch((e) => setError(e.message));
  }, [status]);
  useEffect(() => { load(); }, [load]);

  const act = async (r, approve) => {
    setBusy(r.request_id); setError('');
    try {
      const res = approve ? await api.adminApproveUsername(r.request_id) : await api.adminRejectUsername(r.request_id, note.trim());
      setMsg(res.message || 'บันทึกแล้ว');
      setRejecting(null); setNote('');
      load(); onChanged();
    } catch (e) { setError(e.message); } finally { setBusy(''); }
  };

  return (
    <div data-requests-tab>
      {msg && <div className="au-msg" role="status">{msg}</div>}
      {error && <div className="alert">{error}</div>}
      <div className="au-card">
        <div className="au-bar">
          <div className="au-chips">
            {REQ_STATUS.map((st) => <button key={st.key} type="button" className={`au-chip${status === st.key ? ' on' : ''}`} onClick={() => { setStatus(st.key); setMsg(''); }} data-req-status={st.key}>{st.label}</button>)}
          </div>
        </div>
        {rows === null ? <div className="au-empty">กำลังโหลด...</div> : rows.length === 0 ? <div className="au-empty">{status === 'pending' ? 'ไม่มีคำขอที่รออนุมัติ' : 'ยังไม่มีคำขอในสถานะนี้'}</div> : (
          <div className="au-rq">
            {rows.map((r) => (
              <div className="au-ri" key={r.request_id} data-request={r.request_id}>
                <div className="au-rt"><b>{r.user_name}<span className="au-muted" style={{ marginLeft: 8, fontWeight: 400 }}>{r.user_email}</span></b><span className="au-muted">{thDate(r.created_at)}</span></div>
                <div className="au-rn"><IconAt size={15} /><span className="from">@{r.from_username}</span>→<span className="to">@{r.to_username}</span></div>
                {r.reason && <div className="au-rr">เหตุผล: {r.reason}</div>}
                {r.status !== 'pending' && <div className="au-rr">{r.status === 'approved' ? 'อนุมัติแล้ว' : 'ปฏิเสธแล้ว'} {thDate(r.decided_at)}{r.decision_note ? ` · ${r.decision_note}` : ''}</div>}
                {r.status === 'pending' && (rejecting === r.request_id ? (
                  <div style={{ marginTop: 10 }}>
                    <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="เหตุผลที่ปฏิเสธ (ไม่บังคับ) ผู้ใช้จะเห็นข้อความนี้ในการแจ้งเตือน" data-reject-note />
                    <div className="au-btns">
                      <button type="button" className="au-btn danger" disabled={!!busy} onClick={() => act(r, false)} data-reject-yes>ยืนยันปฏิเสธ</button>
                      <button type="button" className="au-btn light" onClick={() => { setRejecting(null); setNote(''); }}>ยกเลิก</button>
                    </div>
                  </div>
                ) : (
                  <div className="au-btns">
                    <button type="button" className="au-btn ok" disabled={!!busy} onClick={() => act(r, true)} data-approve>อนุมัติ</button>
                    <button type="button" className="au-btn light" disabled={!!busy} onClick={() => { setRejecting(r.request_id); setNote(''); }} data-reject>ปฏิเสธ</button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function AdminUsers() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'requests' ? 'requests' : 'users';
  const ctx = useOutletContext() || {};
  const [pending, setPending] = useState(0);

  const refreshCount = useCallback(() => {
    api.adminUsernameRequests({ status: 'pending' }).then((r) => setPending((r.pagination && r.pagination.total) || 0)).catch(() => {});
    if (ctx.refreshBadge) ctx.refreshBadge();
  }, [ctx]);
  useEffect(() => { refreshCount(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div data-admin-users>
      <style>{css}</style>
      <AdminHead
        icon={IconUsers}
        title="ผู้ใช้"
        popId="au-info"
        info="ดูข้อมูลบัญชีของผู้ใช้ (ไม่มีข้อมูลการเงิน) ระงับหรือเปิดใช้งานบัญชีพร้อมเหตุผล และพิจารณาคำขอเปลี่ยนชื่อผู้ใช้ อีเมลแสดงแบบปิดบางส่วน"
        note="อีเมลแสดงแบบปิดบางส่วน"
      />
      <div className="au-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'users'} className={`au-tab${tab === 'users' ? ' on' : ''}`} onClick={() => setParams({})} data-tab="users"><IconUsers size={15} />ผู้ใช้ทั้งหมด</button>
        <button type="button" role="tab" aria-selected={tab === 'requests'} className={`au-tab${tab === 'requests' ? ' on' : ''}`} onClick={() => setParams({ tab: 'requests' })} data-tab="requests"><IconAt size={15} />คำขอเปลี่ยนชื่อผู้ใช้{pending > 0 && <span className="au-cnt">{pending}</span>}</button>
      </div>
      {tab === 'users' ? <UsersTab /> : <RequestsTab onChanged={refreshCount} />}
    </div>
  );
}

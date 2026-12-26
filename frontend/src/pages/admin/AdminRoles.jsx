import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { AdminHead } from './adminUi.jsx';
import { IconShield, IconPlus, IconClose } from '../../components/PlanIcons.jsx';
import { thDate, relTime, ROLE_TH } from '../../utils/adminFormat.js';

// บทบาท (เจ้าของเท่านั้น): รายชื่อเจ้าของ + แอดมิน, เพิ่มแอดมินด้วยอีเมล, ลดสิทธิ์ (ยืนยันด้วยรหัสผ่านเจ้าของทุกครั้ง)
// รวมผู้ดูแลไม่เกิน 5 คน (ตรวจที่ backend) ทุกการเปลี่ยนแปลงบันทึกในบันทึกกิจกรรม
const css = `
.ar-grid { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 16px; align-items: start; }
.ar-col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.ar-box { min-width: 0; padding: 18px 20px; background: var(--card); border: 1px solid var(--border); border-radius: 16px; box-shadow: var(--shadow); }
.ar-ct { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; font-size: 16px; font-weight: 700; }
.ar-ct .ar-ml { margin-left: auto; }
.ar-ct .btn { display: inline-flex; align-items: center; gap: 6px; }
.ar-ct small { font-size: 12.5px; font-weight: 400; color: #9a9184; }
.ar-ct svg { color: var(--primary-dark, #74896F); }
.ar-cap { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; font-size: 13px; color: #6b6358; }
.ar-dots { display: flex; gap: 5px; }
.ar-dots i { width: 22px; height: 8px; border-radius: 4px; background: #E7E1D7; }
.ar-dots i.on { background: #9DB397; }
.ar-r { display: grid; grid-template-columns: 38px minmax(0, 1fr) 90px 130px 96px; gap: 12px; align-items: center; padding: 12px 0; border-top: 1px solid #F1ECE3; font-size: 13.5px; }
.ar-r.head { padding: 4px 0; border-top: 0; font-size: 12px; color: #9a9184; }
.ar-av { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: #E5ECE1; color: #4F6A4A; font-weight: 700; }
.ar-n { min-width: 0; }
.ar-n b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ar-n span { display: block; font-size: 12px; color: #9a9184; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ar-m { font-size: 12.5px; color: #8a8275; }
.ar-pill { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
.ar-pill.owner { background: #EEEAF2; color: #76658A; }
.ar-pill.admin { background: #E8EDE4; color: #40563C; }
.ar-line { background: #fff; color: #3F3A34; border: 1px solid #E9E1D6; white-space: nowrap; }
.ar-h { display: flex; align-items: baseline; gap: 10px; padding: 9px 0; border-top: 1px solid #F1ECE3; font-size: 13px; }
.ar-h > span:first-child { min-width: 0; }
.ar-h .t { margin-left: auto; white-space: nowrap; font-size: 12px; color: #9a9184; }
.ar-h small { color: #8a8275; }
.ar-empty { padding: 18px 0 4px; text-align: center; font-size: 13px; color: var(--muted); }
.ar-msg { margin: 0 0 12px; padding: 10px 14px; border-radius: 10px; background: #F3F6F1; border: 1px solid #DCE5D7; color: #4F6449; font-size: 13.5px; }
.ar-ov { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(63, 58, 52, 0.38); }
.ar-mo { width: 100%; max-width: 460px; box-sizing: border-box; padding: 20px 22px; background: #FFFDFA; border-radius: 16px; box-shadow: 0 20px 50px rgba(0, 0, 0, 0.22); }
.ar-mh { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
.ar-mh h3 { margin: 0; font-size: 17px; }
.ar-x { border: 0; background: none; color: #9a9184; cursor: pointer; padding: 4px; display: grid; place-items: center; }
.ar-f { display: block; margin-bottom: 12px; }
.ar-f > span { display: block; margin-bottom: 5px; font-size: 13px; color: #6b6358; }
.ar-f input { width: 100%; box-sizing: border-box; padding: 9px 12px; border: 1px solid #D9CFC2; border-radius: 10px; background: #fff; font: inherit; font-size: 14px; box-shadow: none; }
.ar-f input.bad { border-color: #E3B7AE; }
.ar-hint { margin-top: 4px; font-size: 12px; color: #A79E93; }
.ar-err { margin-top: 4px; font-size: 12.5px; color: #A65A4F; }
.ar-note { margin-bottom: 14px; padding: 10px 12px; border-radius: 10px; background: #F5F3EE; color: #6b6358; font-size: 12.5px; line-height: 1.6; }
.ar-note.warn { background: #FBF5E6; color: #866A2C; }
.ar-act { display: flex; justify-content: flex-end; gap: 10px; }
.ar-danger { background: #C77D6B; }
.ar-danger:hover:not(:disabled) { background: #B86E5C; }
@media (max-width: 1024px) { .ar-grid { grid-template-columns: 1fr; } }
@media (max-width: 640px) {
  .ar-r { grid-template-columns: 38px minmax(0, 1fr) auto; row-gap: 4px; }
  .ar-r.head { display: none; }
  .ar-r .ar-role { grid-column: 2; grid-row: 2; }
  .ar-r .ar-last { grid-column: 2; grid-row: 3; }
  .ar-r .ar-do { grid-column: 3; grid-row: 1 / 3; }
}
`;

const MAX_FALLBACK = 5;
const initial = (u) => Array.from(String(u.full_name || u.username || '?').trim())[0] || '?';
const len = (s) => Array.from(s || '').length;

// ข้อความของการเปลี่ยนบทบาท 1 รายการ (จากบันทึกกิจกรรม)
function historyText(a) {
  const who = <b>{a.target_email || '-'}</b>;
  if (a.action === 'promote_admin') return <>เพิ่ม {who} เป็นแอดมิน{a.reason && <small> · {a.reason}</small>}</>;
  if (a.action === 'demote_admin') return <>ลดสิทธิ์ {who}{a.reason && <small> · {a.reason}</small>}</>;
  return null;
}

function RoleModal({ mode, target, onClose, onDone }) {
  const add = mode === 'add';
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [errs, setErrs] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const submit = async (e) => {
    e.preventDefault();
    const er = {};
    if (add && !email.trim()) er.email = 'กรุณากรอกอีเมลของบัญชีที่จะเพิ่ม';
    else if (add && !/^\S+@\S+\.\S+$/.test(email.trim())) er.email = 'รูปแบบอีเมลไม่ถูกต้อง';
    if (!add && !reason.trim()) er.reason = 'กรุณาระบุเหตุผล';
    if (len(reason.trim()) > 100) er.reason = 'เหตุผลต้องไม่เกิน 100 ตัวอักษร';
    if (!password) er.password = 'กรุณากรอกรหัสผ่านของคุณ';
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    setErr('');
    try {
      const r = add
        ? await api.adminAddAdmin({ email: email.trim(), reason: reason.trim(), password })
        : await api.adminRemoveAdmin(target.user_id, { reason: reason.trim(), password });
      onDone(r.message || (add ? 'เพิ่มผู้ดูแลระบบเรียบร้อยแล้ว' : 'ลดสิทธิ์เรียบร้อยแล้ว'));
    } catch (e2) {
      setBusy(false);
      setPassword('');
      if (/รหัสผ่าน/.test(e2.message)) setErrs({ password: e2.message });
      else if (add && /อีเมล|บัญชี/.test(e2.message)) setErrs({ email: e2.message });
      else setErr(e2.message);
    }
  };

  return (
    <div className="ar-ov" onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="ar-mo" role="dialog" aria-modal="true" aria-label={add ? 'เพิ่มผู้ดูแลระบบ' : 'ลดสิทธิ์ผู้ดูแลระบบ'} onSubmit={submit} noValidate data-ar-modal={mode}>
        <div className="ar-mh">
          <h3>{add ? 'เพิ่มผู้ดูแลระบบ' : `ลดสิทธิ์ ${target.full_name || target.email}${target.username ? ` (@${target.username})` : ''}`}</h3>
          <button type="button" className="ar-x" aria-label="ปิด" onClick={onClose} disabled={busy}><IconClose size={18} /></button>
        </div>
        {!add && <div className="ar-note warn">บัญชีนี้จะกลับเป็นผู้ใช้ทั่วไป ออกจากระบบทันที และเข้าเมนูจัดการระบบไม่ได้อีก ข้อมูลการเงินของเขาเองยังอยู่ครบ</div>}
        {add && (
          <label className="ar-f">
            <span>อีเมลของบัญชีที่จะเพิ่ม</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={errs.email ? 'bad' : ''} autoComplete="off" autoFocus data-ar-email />
            {errs.email ? <div className="ar-err" data-ar-err="email">{errs.email}</div> : <div className="ar-hint">ต้องเป็นบัญชีที่สมัครไว้แล้ว และไม่ได้ถูกระงับ</div>}
          </label>
        )}
        <label className="ar-f">
          <span>{add ? 'เหตุผล (ไม่บังคับ)' : 'เหตุผล'}</span>
          <input type="text" value={reason} maxLength={100} onChange={(e) => setReason(e.target.value)} className={errs.reason ? 'bad' : ''} placeholder={add ? 'เช่น ช่วยตอบคำร้องช่วงทดลองใช้' : 'เช่น จบช่วงทดลองใช้แล้ว'} autoFocus={!add} data-ar-reason />
          {errs.reason && <div className="ar-err" data-ar-err="reason">{errs.reason}</div>}
        </label>
        <label className="ar-f">
          <span>รหัสผ่านของคุณ (ยืนยันตัวตน)</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className={errs.password ? 'bad' : ''} autoComplete="current-password" data-ar-password />
          {errs.password && <div className="ar-err" data-ar-err="password">{errs.password}</div>}
        </label>
        {add && <div className="ar-note">แอดมินจะเห็นเมนูจัดการระบบ แต่ไม่เห็นข้อมูลการเงินของผู้ใช้ และเพิ่มหรือลดผู้ดูแลไม่ได้ เขาจะได้รับการแจ้งเตือน และต้องเข้าสู่ระบบใหม่ 1 ครั้ง</div>}
        {err && <div className="alert" data-ar-error>{err}</div>}
        <div className="ar-act">
          <button type="button" className="btn btn-sm ar-line" onClick={onClose} disabled={busy}>ยกเลิก</button>
          <button type="submit" className={`btn btn-sm${add ? '' : ' ar-danger'}`} disabled={busy} data-ar-submit>{busy ? 'กำลังบันทึก...' : add ? 'เพิ่มเป็นแอดมิน' : 'ลดสิทธิ์'}</button>
        </div>
      </form>
    </div>
  );
}

export default function AdminRoles() {
  const { user } = useAuth();
  const isOwner = !!user && user.role === 'owner';
  const [data, setData] = useState(null);
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [modal, setModal] = useState(null); // { mode: 'add' } | { mode: 'remove', target }

  const load = useCallback(() => {
    api.adminAdmins().then((r) => { setData(r); setError(''); }).catch((e) => setError(e.message));
    api.adminAudit({ group: 'staff', days: 'all', page: 1 }).then((r) => setHistory((r.data || []).slice(0, 5))).catch(() => setHistory([]));
  }, []);
  useEffect(() => { if (isOwner) load(); }, [isOwner, load]);

  if (!isOwner) {
    return (
      <div data-admin-roles>
        <style>{css}</style>
        <AdminHead icon={IconShield} title="บทบาท" popId="ar-info" info="จัดการผู้ดูแลระบบ" />
        <div className="ar-box"><div className="ar-empty" data-ar-owner-only>หน้านี้สำหรับเจ้าของระบบเท่านั้น</div></div>
      </div>
    );
  }

  const rows = (data && data.data) || [];
  const max = (data && data.max_admins) || MAX_FALLBACK;
  const count = data ? data.count ?? rows.length : 0;
  const full = count >= max;

  return (
    <div data-admin-roles>
      <style>{css}</style>
      <AdminHead
        icon={IconShield}
        title="บทบาท"
        popId="ar-info"
        info={`เพิ่มหรือลดสิทธิ์ผู้ดูแลระบบ (รวมเจ้าของไม่เกิน ${max} คน) ทุกครั้งต้องยืนยันด้วยรหัสผ่านของคุณ และถูกบันทึกในบันทึกกิจกรรม แอดมินมองไม่เห็นหน้านี้`}
        note="เห็นเฉพาะเจ้าของระบบ"
      />
      {error && <div className="alert">{error}</div>}
      {msg && <div className="ar-msg" role="status" data-ar-msg>{msg}</div>}
      <div className="ar-grid">
        <div className="ar-box" data-ar-list>
          <div className="ar-ct">
            ผู้ดูแลระบบ
            <button type="button" className="btn btn-sm ar-ml" onClick={() => { setMsg(''); setModal({ mode: 'add' }); }} disabled={!data || full} title={full ? `มีผู้ดูแลครบ ${max} คนแล้ว ต้องลดสิทธิ์คนใดคนหนึ่งก่อน` : ''} data-ar-add>
              <IconPlus size={15} />เพิ่มผู้ดูแล
            </button>
          </div>
          {data && (
            <div className="ar-cap" data-ar-cap>
              <span className="ar-dots" aria-hidden="true">{Array.from({ length: max }, (_, i) => <i key={i} className={i < count ? 'on' : ''} />)}</span>
              {count} จาก {max} คน (รวมเจ้าของ){full && ' · ครบแล้ว'}
            </div>
          )}
          {!data ? <div className="ar-empty">กำลังโหลด...</div> : (
            <>
              <div className="ar-r head"><span /><span>บัญชี</span><span>บทบาท</span><span>ใช้งานล่าสุด</span><span /></div>
              {rows.map((u) => {
                const me = u.role === 'owner';
                return (
                  <div className="ar-r" key={u.user_id} data-ar-row={u.role}>
                    <span className="ar-av">{initial(u)}</span>
                    <span className="ar-n">
                      <b>{u.full_name || '(ไม่มีชื่อ)'}{me && ' (คุณ)'}</b>
                      <span>{u.username ? `@${u.username} · ` : ''}{u.email}{u.status === 'suspended' ? ' · ถูกระงับ' : ''}</span>
                    </span>
                    <span className="ar-role"><span className={`ar-pill ${u.role}`}>{ROLE_TH[u.role] || u.role}</span></span>
                    <span className="ar-m ar-last">{u.last_active_at ? relTime(u.last_active_at) : 'ยังไม่มีข้อมูล'}</span>
                    <span className="ar-do">
                      {me ? <span className="ar-m">ลดสิทธิ์ไม่ได้</span> : (
                        <button type="button" className="btn btn-sm ar-line" onClick={() => { setMsg(''); setModal({ mode: 'remove', target: u }); }} data-ar-remove>ลดสิทธิ์</button>
                      )}
                    </span>
                  </div>
                );
              })}
            </>
          )}
        </div>

        <div className="ar-col">
          <div className="ar-box" data-ar-history>
            <div className="ar-ct">การเปลี่ยนบทบาทล่าสุด<small className="ar-ml"><Link to="/admin/activity?group=staff" style={{ color: 'inherit' }} data-ar-history-all>ดูทั้งหมด</Link></small></div>
            {history === null ? <div className="ar-empty">กำลังโหลด...</div> : history.length === 0 ? <div className="ar-empty">ยังไม่มีการเปลี่ยนบทบาท</div> : history.map((a) => (
              <div className="ar-h" key={a.audit_id}><span>{historyText(a)}</span><span className="t">{thDate(a.created_at)}</span></div>
            ))}
          </div>
        </div>
      </div>
      {modal && (
        <RoleModal
          mode={modal.mode}
          target={modal.target}
          onClose={() => setModal(null)}
          onDone={(m) => { setModal(null); setMsg(m); load(); }}
        />
      )}
    </div>
  );
}

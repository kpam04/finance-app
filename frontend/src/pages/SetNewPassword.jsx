import { useState } from 'react';
import { api, setToken } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';

// เข้าสู่ระบบด้วยรหัสผ่านชั่วคราวจากผู้ดูแล: ต้องตั้งรหัสผ่านใหม่ก่อนใช้งานทุกหน้า (ProtectedRoute แสดงหน้านี้แทน)
const css = `
.snp-page { display: flex; justify-content: center; padding: 48px 16px; }
.snp-card { width: min(440px, 100%); padding: 26px 24px; }
.snp-card h1 { margin: 0 0 6px; font-size: 24px; }
.snp-lead { margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #6b7280; }
.snp-field { display: block; margin-bottom: 12px; font-size: 14px; font-weight: 600; }
.snp-field input { display: block; width: 100%; margin-top: 6px; box-sizing: border-box; }
.snp-err { display: block; margin-top: 4px; font-size: 12px; font-weight: 400; color: #b91c1c; }
.snp-ok { display: block; margin-top: 4px; font-size: 12px; font-weight: 400; color: #8A8177; }
.snp-ok.on { color: #4F7A4A; }
.snp-btn { width: 100%; margin-top: 6px; }
.snp-out { margin-top: 14px; text-align: center; font-size: 13px; color: #9a9184; }
.snp-out button { padding: 0; border: 0; background: none; font: inherit; color: #6b6358; text-decoration: underline; cursor: pointer; }
`;

export default function SetNewPassword() {
  const { refreshProfile, logout } = useAuth();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const longEnough = Array.from(pw).length >= 8;

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!longEnough) next.new_password = 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 8 ตัวอักษร';
    if (pw2 !== pw) next.confirm_new_password = 'รหัสผ่านยืนยันไม่ตรงกัน';
    setErr(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const r = await api.setNewPassword({ new_password: pw, confirm_new_password: pw2 });
      setToken(r.data.token);
      await refreshProfile();
    } catch (e2) {
      setErr({ [(e2.data && e2.data.field) || 'form']: e2.message });
      setBusy(false);
    }
  };

  return (
    <div className="snp-page" data-set-new-password>
      <style>{css}</style>
      <form className="card snp-card" onSubmit={submit} noValidate>
        <h1>ตั้งรหัสผ่านใหม่</h1>
        <p className="snp-lead">คุณเข้าสู่ระบบด้วยรหัสผ่านชั่วคราวจากผู้ดูแล ตั้งรหัสผ่านใหม่ของคุณเองก่อนใช้งานต่อ</p>
        {err.form && <div className="alert">{err.form}</div>}
        <label className="snp-field">
          รหัสผ่านใหม่
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus data-new-pw />
          {err.new_password ? <small className="snp-err">{err.new_password}</small> : <small className={`snp-ok${longEnough ? ' on' : ''}`}>{longEnough ? '✓ ' : ''}อย่างน้อย 8 ตัวอักษร</small>}
        </label>
        <label className="snp-field">
          ยืนยันรหัสผ่านใหม่
          <input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" data-new-pw2 />
          {err.confirm_new_password && <small className="snp-err">{err.confirm_new_password}</small>}
        </label>
        <button type="submit" className="btn snp-btn" disabled={busy} data-submit>{busy ? 'กำลังบันทึก…' : 'บันทึกและเริ่มใช้งาน'}</button>
        <div className="snp-out">ยังไม่พร้อม? <button type="button" onClick={logout}>ออกจากระบบ</button></div>
      </form>
    </div>
  );
}

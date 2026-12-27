import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { CONTACT_EMAIL } from '../config.js';
import { useAuth } from '../context/AuthContext.jsx';
import SessionNotice from '../components/SessionNotice.jsx';
import { LoginAnnouncements } from '../components/Announcements.jsx';

// หน้าแรกหลังเข้าสู่ระบบ: ทุกบทบาทไปหน้าแดชบอร์ด (ยังไม่มีหน้าผู้ดูแลระบบ)
// เข้าสู่ระบบด้วยบัญชีเจ้าของ/แอดมิน -> หน้าจัดการระบบ / ผู้ใช้ทั่วไป -> แดชบอร์ด
const landingFor = (u) => (u && (u.role === 'admin' || u.role === 'owner') ? '/admin' : '/dashboard');

// แท็บที่ใช้ครั้งก่อน (จำไว้ในเบราว์เซอร์)
const MODE_KEY = 'finance_login_mode';
const readMode = () => {
  try { return localStorage.getItem(MODE_KEY) === 'email' ? 'email' : 'username'; } catch { return 'username'; }
};

const css = `
.lg-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 6px; }
.lg-head h1 { margin: 0; }
.lg-help { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border: 1px solid #E2DACB; border-radius: 999px; background: #fff; font: inherit; font-size: 13px; color: #5E7558; cursor: pointer; transition: background 0.2s, border-color 0.2s; }
.lg-help:hover, .lg-help[aria-expanded="true"] { background: #F3F6EF; border-color: #C9D5C2; }
.lg-help svg { flex-shrink: 0; }
.lg-helpbox { display: flex; gap: 10px; align-items: flex-start; margin: 4px 0 14px; padding: 10px 12px; border-radius: 12px; background: #F6F8F3; border: 1px solid #E1E8DB; font-size: 13px; line-height: 1.55; color: #4B4740; }
.lg-helpbox a { display: inline-block; color: #40563C; font-weight: 600; overflow-wrap: anywhere; }
.lg-helpbox small { display: block; color: #8A8177; font-size: 12px; }
.auth-card .lg-signup a { color: #40563C; font-weight: 600; }
.lg-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin: 4px 0 16px; padding: 4px; border-radius: 12px; background: #F1EDE4; }
.lg-tab { padding: 8px 0; border: none; border-radius: 9px; background: transparent; font: inherit; font-size: 14px; color: #6b6358; cursor: pointer; transition: background .15s, color .15s, box-shadow .15s; }
.lg-tab:hover { color: #3F3A34; }
.lg-tab.on { background: #fff; color: #40563C; font-weight: 600; box-shadow: 0 1px 3px rgba(60,48,36,.12); }
.lg-tab:focus-visible { outline: 2px solid #9AAB91; outline-offset: 1px; }
.lg-field input.bad { border-color: #D45C78 !important; box-shadow: 0 0 0 3px rgba(212,92,120,.12); }
.lg-err { display: flex; align-items: flex-start; gap: 5px; margin-top: 5px; font-size: 12.5px; line-height: 1.5; color: #B8304F; }
.lg-err svg { flex: none; margin-top: 2px; }
.lg-tip { display: block; margin-top: 2px; color: #8A8177; }
.lg-tip button { padding: 0; border: none; background: none; font: inherit; color: #5E7558; text-decoration: underline; cursor: pointer; }
`;

const ErrIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><path d="M12 7.5v5.5" /><path d="M12 16.5h.01" /></svg>
);

export default function Login() {
  const { user, login } = useAuth();
  const [mode, setMode] = useState(readMode); // 'username' | 'email'
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [helpOpen, setHelpOpen] = useState(false); // กล่อง "ติดต่อผู้ดูแล" (ลืมรหัสผ่าน / เข้าบัญชีไม่ได้)
  const [error, setError] = useState(''); // ข้อผิดพลาดรวม (เช่น ล็อกอินผิดหลายครั้ง, เชื่อมต่อไม่ได้)
  const [fieldErr, setFieldErr] = useState({}); // { identifier?: { msg, code }, password?: { msg } }
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={landingFor(user)} replace />;

  const isEmail = mode === 'email';
  const label = isEmail ? 'อีเมล' : 'ชื่อผู้ใช้';

  const switchMode = (m) => {
    if (m === mode) return;
    setMode(m);
    setIdentifier('');
    setFieldErr({});
    setError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    // ตรวจช่องว่างก่อนส่ง (ข้อความใต้ช่อง)
    const fe = {};
    if (!identifier.trim()) fe.identifier = { msg: `กรุณากรอก${label}` };
    if (!password) fe.password = { msg: 'กรุณากรอกรหัสผ่าน' };
    setFieldErr(fe);
    if (fe.identifier || fe.password) return;

    setBusy(true);
    try {
      await login(identifier.trim(), password, mode);
      try { localStorage.setItem(MODE_KEY, mode); } catch { /* ignore */ }
      // login() โหลดโปรไฟล์ไว้แล้ว: เมื่อ user ถูกตั้งค่า <Navigate> ด้านบนจะพาไปหน้าแรกเอง
    } catch (err) {
      const field = err.data && err.data.field;
      if (field === 'identifier' || field === 'password') setFieldErr({ [field]: { msg: err.message, code: err.code } });
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const idErr = fieldErr.identifier;
  const pwErr = fieldErr.password;

  return (
    <div className="auth-page">
      <style>{css}</style>
      <form className="card auth-card" onSubmit={submit} noValidate>
        <div className="lg-head">
          <h1>เข้าสู่ระบบ</h1>
          <button type="button" className="lg-help" aria-expanded={helpOpen} aria-controls="lg-helpbox" onClick={() => setHelpOpen((v) => !v)} data-contact-admin-btn>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 2.2-2.4 3.7" /><path d="M12 17.2h.01" /></svg>
            ติดต่อผู้ดูแล
          </button>
        </div>
        {helpOpen && (
          <div className="lg-helpbox" id="lg-helpbox" data-contact-admin>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5E7558" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ marginTop: 2, flexShrink: 0 }}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></svg>
            <div>ลืมรหัสผ่านหรือเข้าบัญชีไม่ได้ ส่งอีเมลถึงผู้ดูแลระบบที่<br /><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a><small>แจ้งชื่อผู้ใช้หรืออีเมลที่ใช้สมัครมาด้วย</small></div>
          </div>
        )}
        <LoginAnnouncements />
        <SessionNotice />
        {error && <div className="alert" data-login-error>{error}</div>}

        <div className="lg-tabs" role="tablist" aria-label="วิธีเข้าสู่ระบบ">
          <button type="button" role="tab" aria-selected={!isEmail} className={`lg-tab${!isEmail ? ' on' : ''}`} data-login-tab="username" onClick={() => switchMode('username')}>ชื่อผู้ใช้</button>
          <button type="button" role="tab" aria-selected={isEmail} className={`lg-tab${isEmail ? ' on' : ''}`} data-login-tab="email" onClick={() => switchMode('email')}>อีเมล</button>
        </div>

        <label className="lg-field">
          {label}
          <input
            key={mode}
            type={isEmail ? 'email' : 'text'}
            value={identifier}
            onChange={(e) => { setIdentifier(e.target.value); if (idErr) setFieldErr((f) => ({ ...f, identifier: undefined })); }}
            autoComplete={isEmail ? 'email' : 'username'}
            autoCapitalize="none"
            spellCheck={false}
            placeholder={isEmail ? 'name@example.com' : ''}
            className={idErr ? 'bad' : ''}
            aria-invalid={!!idErr}
            data-login-id
          />
          {idErr && (
            <span className="lg-err" role="alert" data-field-error="identifier">
              <ErrIcon />
              <span>
                {idErr.msg}
                {idErr.code === 'ACCOUNT_NOT_FOUND' && !isEmail && (
                  <span className="lg-tip">ถ้ายังไม่ได้ตั้งชื่อผู้ใช้ <button type="button" onClick={() => switchMode('email')}>ลองเข้าด้วยอีเมล</button></span>
                )}
              </span>
            </span>
          )}
        </label>

        <label className="lg-field">
          รหัสผ่าน
          <input
            type="password"
            value={password}
            onChange={(e) => { setPassword(e.target.value); if (pwErr) setFieldErr((f) => ({ ...f, password: undefined })); }}
            autoComplete="current-password"
            className={pwErr ? 'bad' : ''}
            aria-invalid={!!pwErr}
          />
          {pwErr && (
            <span className="lg-err" role="alert" data-field-error="password"><ErrIcon /><span>{pwErr.msg}</span></span>
          )}
        </label>

        <button className="btn" disabled={busy}>
          {busy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
        </button>
        <p className="muted lg-signup">
          ยังไม่มีบัญชี? <Link to="/register">สมัครสมาชิก</Link>
        </p>
      </form>
    </div>
  );
}

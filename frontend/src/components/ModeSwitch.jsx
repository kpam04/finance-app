import { NavLink } from 'react-router-dom';
import { IconWallet, IconGear } from './PlanIcons.jsx';

// ปุ่มสลับโหมด "การเงินของฉัน / จัดการระบบ" บนแถบด้านบน (แสดงเฉพาะบัญชีเจ้าของ/แอดมิน ทั้งสองฝั่ง)
// ไม่เปลี่ยนบทบาท แค่พาไปอีกโหมด ข้อมูลการเงินของแอดมินเป็นของแอดมินเอง / มือถือย่อเหลือไอคอน
const css = `
.ms { display: inline-flex; flex-shrink: 0; padding: 3px; border: 1px solid var(--border, #E9E1D6); border-radius: 999px; background: #F1EDE5; }
.ms a { display: inline-flex; align-items: center; gap: 5px; padding: 5px 12px; border-radius: 999px; color: var(--muted, #8A8177); font-size: 12.5px; text-decoration: none; white-space: nowrap; transition: background .15s, color .15s; }
.ms a:hover { color: var(--primary-dark, #74896F); }
.ms a.on { background: #fff; color: #40563C; font-weight: 700; box-shadow: 0 1px 3px rgba(100, 82, 60, 0.12); }
@media (max-width: 900px) {
  .ms a { padding: 6px 8px; }
  .ms a span { display: none; }
}
/* จอมือถือ: แถบบนแคบ ซ่อนปุ่มสลับ ใช้รายการในเมนูโปรไฟล์แทน (ms-menu) */
.ms-menu { display: none !important; }
@media (max-width: 600px) {
  .ms { display: none; }
  .ms-menu { display: flex !important; }
}
`;

// รายการสลับโหมดในเมนูโปรไฟล์ (แสดงเฉพาะจอมือถือ) to = ปลายทาง, label = ข้อความ
export function ModeMenuItem({ to, label, icon: Icon, onClick }) {
  return (
    <NavLink to={to} className="profile-dropdown-item ms-menu" onClick={onClick} data-mode-menu>
      <style>{css}</style>
      <span><Icon size={16} /></span>
      {label}
    </NavLink>
  );
}

export default function ModeSwitch({ mode }) {
  return (
    <div className="ms" role="group" aria-label="สลับโหมด" data-mode-switch>
      <style>{css}</style>
      <NavLink to="/dashboard" className={mode === 'user' ? 'on' : ''} aria-current={mode === 'user' ? 'page' : undefined} title="การเงินของฉัน" data-mode="user">
        <IconWallet size={14} /><span>การเงินของฉัน</span>
      </NavLink>
      <NavLink to="/admin" className={mode === 'admin' ? 'on' : ''} aria-current={mode === 'admin' ? 'page' : undefined} title="จัดการระบบ" data-mode="admin">
        <IconGear size={14} /><span>จัดการระบบ</span>
      </NavLink>
    </div>
  );
}

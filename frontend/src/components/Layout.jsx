
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import NotificationBell from './NotificationBell.jsx';
import Avatar from './Avatar.jsx';
import { IconWallet, IconUser, IconLogout, IconChevronDown, IconGear, IconChat } from './PlanIcons.jsx';
import { rememberPage } from '../utils/supportFormat.js';
import ModeSwitch, { ModeMenuItem } from './ModeSwitch.jsx';
import PolicyGate from './PolicyGate.jsx';
import { AnnouncementCenter } from './Announcements.jsx';
import ChatAssistant from './ChatAssistant.jsx';
import WelcomeGuide from './WelcomeGuide.jsx';
import { api } from '../api.js';

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // จำหน้าล่าสุดไว้แนบเป็นข้อมูลประกอบเมื่อผู้ใช้แจ้งปัญหาในหน้าติดต่อเรา
  useEffect(() => { rememberPage(location.pathname); }, [location.pathname]);

  // แนะนำการใช้งาน: ขึ้นเองครั้งแรก (ผู้ใช้ทั่วไปที่ยังไม่เคยดู หลังยอมรับนโยบาย) / เปิดใหม่จากเมนู › วิธีใช้งาน
  const [guide, setGuide] = useState(false);
  const [guideDone, setGuideDone] = useState(false);
  const needGuide = !!user && user.policy_ok !== false && !user.guide_seen && !guideDone && (user.role || 'user') === 'user';
  useEffect(() => { if (needGuide) setGuide(true); }, [needGuide]);
  const closeGuide = () => {
    setGuide(false);
    if (!guideDone && user && !user.guide_seen) { setGuideDone(true); api.guideSeen().catch(() => {}); }
  };

  // ออกจากระบบและกลับไปหน้า Login
  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // ชื่อที่ใช้แสดงบน Header
  const name =
    (user && (user.display_name || user.full_name || user.email)) || '';


  return (
    <div className="app">
      {/* นโยบายเปลี่ยนเวอร์ชัน: ต้องกดยอมรับก่อนใช้งานต่อ (ผู้ใช้เดิม) */}
      {user && user.policy_ok === false && <PolicyGate onLogout={handleLogout} />}
      {/* ประกาศจากผู้ดูแล: ป๊อปอัพตอนเปิดแอป (ประกาศที่ยังไม่เห็น) + เปิดจากกระดิ่ง */}
      {guide && <WelcomeGuide name={user && (user.nickname || user.first_name)} onClose={closeGuide} />}
      <AnnouncementCenter ready={!!user && user.policy_ok !== false && !needGuide && !guide} />
      <ChatAssistant user={user} />

      {/* ================= HEADER ================= */}
      <header className="topbar">

        {/* ชื่อแอป */}
        <div className="brand">
          <IconWallet size={22} style={{ color: 'var(--primary-dark, #74896F)', marginRight: 6, verticalAlign: '-0.25em' }} />Finance App
        </div>

        {/* เมนูหลัก */}
        <nav className="main-nav">
          <NavLink to="/dashboard">แดชบอร์ด</NavLink>
          <NavLink to="/transactions">รายการ</NavLink>
          <NavLink to="/budgets">งบประมาณ</NavLink>
          <NavLink to="/plan">วางแผน</NavLink>
          <NavLink to="/recurring">รายการประจำ</NavLink>
        </nav>

        {/* กระดิ่งและเมนูโปรไฟล์ */}
        <div className="user-box">

          {/* สลับโหมด การเงินของฉัน / จัดการระบบ (เฉพาะเจ้าของ/แอดมิน) */}
          {user && (user.role === 'admin' || user.role === 'owner') && <ModeSwitch mode="user" />}

          {/* Notification */}
          <div className="notification-wrapper">
            <NotificationBell />
          </div>

          {/* Profile Dropdown */}
          <details className="profile-menu">

            <summary className="profile-trigger">

              <Avatar src={user && user.avatar} name={name} size={30} />

              <span className="profile-name">
                {name}
              </span>

              <span className="profile-arrow">
                <IconChevronDown size={16} />
              </span>

            </summary>

            {/* เมนูภายในโปรไฟล์ */}
            <div className="profile-dropdown">

              <div className="profile-dropdown-header">

                <Avatar src={user && user.avatar} name={name} size={32} />

                <div className="profile-dropdown-info">
                  <strong>{name}</strong>
                  <span>{user && user.username ? `@${user.username}` : 'บัญชีผู้ใช้งาน'}</span>
                </div>

              </div>

              <div className="profile-dropdown-divider" />

              <NavLink
                to="/profile"
                className="profile-dropdown-item"
                onClick={(e) => {
                  e.currentTarget.closest('details').open = false;
                }}
              >
                <span><IconUser size={16} /></span>
                โปรไฟล์ของฉัน
              </NavLink>

              <button
                type="button"
                className="profile-dropdown-item"
                data-nav-guide
                onClick={(e) => { e.currentTarget.closest('details').open = false; setGuide(true); }}
              >
                <span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 2.2-2.4 3.7" /><path d="M12 17.2h.01" /></svg></span>
                วิธีใช้งาน
              </button>

              {/* ติดต่อเรา: เฉพาะผู้ใช้ทั่วไป (เจ้าของ/แอดมินเป็นผู้รับคำร้อง) */}
              {!(user && (user.role === 'admin' || user.role === 'owner')) && (
              <NavLink
                to="/contact"
                className="profile-dropdown-item"
                data-nav-contact
                onClick={(e) => {
                  e.currentTarget.closest('details').open = false;
                }}
              >
                <span><IconChat size={16} /></span>
                ติดต่อเรา
              </NavLink>
              )}

              {/* จอมือถือ: สลับไปหน้าจัดการระบบจากเมนูนี้ (จอใหญ่ใช้ปุ่มสลับบนแถบด้านบน) */}
              {user && (user.role === 'admin' || user.role === 'owner') && (
                <ModeMenuItem to="/admin" label="จัดการระบบ" icon={IconGear} onClick={(e) => { e.currentTarget.closest('details').open = false; }} />
              )}


              <button
                type="button"
                className="profile-dropdown-item logout-item"
                onClick={handleLogout}
              >
                <span><IconLogout size={16} /></span>
                ออกจากระบบ
              </button>

            </div>

          </details>

        </div>

      </header>

      {/* ================= MAIN CONTENT ================= */}
      <main className="content">
        <Outlet />
      </main>

    </div>
  );
}

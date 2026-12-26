
import { useEffect } from 'react';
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

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // จำหน้าล่าสุดไว้แนบเป็นข้อมูลประกอบเมื่อผู้ใช้แจ้งปัญหาในหน้าติดต่อเรา
  useEffect(() => { rememberPage(location.pathname); }, [location.pathname]);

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
      <AnnouncementCenter ready={!!user && user.policy_ok !== false} />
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

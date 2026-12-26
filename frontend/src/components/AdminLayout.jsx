import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api.js';
import NotificationBell from './NotificationBell.jsx';
import Avatar from './Avatar.jsx';
import PolicyGate from './PolicyGate.jsx';
import ModeSwitch, { ModeMenuItem } from './ModeSwitch.jsx';
import { AnnouncementCenter, IconMegaphone } from './Announcements.jsx';
import { IconWallet, IconUser, IconLogout, IconChevronDown, IconHome, IconUsers, IconInbox, IconActivity, IconShield, IconChart } from './PlanIcons.jsx';

// โครงหน้า "จัดการระบบ": แถบบนแบบเดียวกับฝั่งผู้ใช้ (ธีมเดียวกัน) + ปุ่มสลับโหมด "การเงินของฉัน / จัดการระบบ"
// เมนูที่ยังไม่ได้ทำ (คำร้อง หมวดส่วนกลาง ประกาศ สถิติ บันทึกกิจกรรม บทบาท) จะเพิ่มทีละรอบ
const css = `
.adm-nav a { gap: 6px; }
/* เมนูโหมดจัดการมีหลายปุ่ม: ลดช่องไฟบนจอคอมให้พอดีแถบ */
@media (min-width: 1025px) { .topbar nav.adm-nav { gap: 2px; padding-left: 14px; } .topbar nav.adm-nav a { padding: 10px 11px; } }
/* จอคอมขนาดกลาง: ซ่อนไอคอนในเมนู เหลือแต่ชื่อ เพื่อให้ทุกปุ่มอยู่ในแถบโดยไม่ต้องเลื่อน */
@media (min-width: 1025px) and (max-width: 1439px) { .topbar nav.adm-nav a > svg { display: none; } }
.adm-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 6px; border-radius: 999px; background: #D9A48C; color: #fff; font-size: 11px; font-weight: 700; line-height: 1; }
`;

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [pending, setPending] = useState(0);
  const [openTickets, setOpenTickets] = useState(0);

  // ป้ายตัวเลข: คำขอเปลี่ยนชื่อผู้ใช้ที่รออนุมัติ (เมนู "ผู้ใช้") / คำร้องที่ยังไม่จัดการ (เมนู "คำร้อง")
  const refreshBadge = useCallback(() => {
    api.adminOverview().then((r) => {
      setPending((r.data && r.data.pending_username_requests) || 0);
      setOpenTickets((r.data && r.data.open_tickets) || 0);
    }).catch(() => {});
  }, []);
  useEffect(() => { refreshBadge(); }, [refreshBadge, location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };
  const closeMenu = (e) => { e.currentTarget.closest('details').open = false; };
  const name = (user && (user.display_name || user.full_name || user.email)) || '';
  const roleLabel = user && user.role === 'owner' ? 'เจ้าของระบบ' : 'ผู้ดูแลระบบ';

  return (
    <div className="app" data-admin-layout>
      <style>{css}</style>
      {user && user.policy_ok === false && <PolicyGate onLogout={handleLogout} />}
      {/* โหมดจัดการระบบ: ไม่เปิดป๊อปอัพเอง แต่เปิดประกาศจากกระดิ่งได้ */}
      <AnnouncementCenter auto={false} />

      <header className="topbar">
        <div className="brand">
          <IconWallet size={22} style={{ color: 'var(--primary-dark, #74896F)', marginRight: 6, verticalAlign: '-0.25em' }} />Finance App
        </div>

        <nav className="main-nav adm-nav">
          <NavLink to="/admin" end><IconHome size={15} />ภาพรวม</NavLink>
          <NavLink to="/admin/users" data-nav-users>
            <IconUsers size={15} />ผู้ใช้{pending > 0 && <span className="adm-badge" data-pending-badge>{pending}</span>}
          </NavLink>
          <NavLink to="/admin/tickets" data-nav-tickets>
            <IconInbox size={15} />คำร้อง{openTickets > 0 && <span className="adm-badge" data-tickets-badge>{openTickets}</span>}
          </NavLink>
          <NavLink to="/admin/announcements" data-nav-announcements><IconMegaphone size={15} />ประกาศ</NavLink>
          <NavLink to="/admin/activity" data-nav-activity><IconActivity size={15} />กิจกรรม</NavLink>
          <NavLink to="/admin/stats" data-nav-stats><IconChart size={15} />สถิติ</NavLink>
          {user && user.role === 'owner' && <NavLink to="/admin/roles" data-nav-roles><IconShield size={15} />บทบาท</NavLink>}
        </nav>

        <div className="user-box">
          <ModeSwitch mode="admin" />
          <div className="notification-wrapper">
            <NotificationBell />
          </div>
          <details className="profile-menu">
            <summary className="profile-trigger">
              <Avatar src={user && user.avatar} name={name} size={30} />
              <span className="profile-name">{name}</span>
              <span className="profile-arrow"><IconChevronDown size={16} /></span>
            </summary>
            <div className="profile-dropdown">
              <div className="profile-dropdown-header">
                <Avatar src={user && user.avatar} name={name} size={32} />
                <div className="profile-dropdown-info">
                  <strong>{name}</strong>
                  <span>{user && user.username ? `@${user.username} · ${roleLabel}` : roleLabel}</span>
                </div>
              </div>
              <div className="profile-dropdown-divider" />
              <ModeMenuItem to="/dashboard" label="การเงินของฉัน" icon={IconWallet} onClick={closeMenu} />
              <NavLink to="/admin/profile" className="profile-dropdown-item" onClick={closeMenu} data-admin-profile>
                <span><IconUser size={16} /></span>
                โปรไฟล์ของฉัน
              </NavLink>
              <button type="button" className="profile-dropdown-item logout-item" onClick={handleLogout}>
                <span><IconLogout size={16} /></span>
                ออกจากระบบ
              </button>
            </div>
          </details>
        </div>
      </header>

      <main className="content">
        <Outlet context={{ refreshBadge }} />
      </main>
    </div>
  );
}

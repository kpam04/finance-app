
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';

// Layout และระบบตรวจสอบสิทธิ์
import Layout from './components/Layout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';

// หน้าสำหรับผู้ใช้งาน
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Transactions from './pages/Transactions.jsx';
import ImportTransactions from './pages/ImportTransactions.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Budgets from './pages/Budgets.jsx';
import Plan from './pages/Plan.jsx';
import Recurring from './pages/Recurring.jsx';
import Profile from './pages/Profile.jsx';
import Contact from './pages/Contact.jsx';
import ContactTicket from './pages/ContactTicket.jsx';

// หน้าจัดการระบบ (เจ้าของ/แอดมิน)
import AdminRoute, { isAdminRole } from './components/AdminRoute.jsx';
import AdminLayout from './components/AdminLayout.jsx';
import AdminOverview from './pages/admin/AdminOverview.jsx';
import AdminUsers from './pages/admin/AdminUsers.jsx';
import AdminAnnouncements from './pages/admin/AdminAnnouncements.jsx';
import AdminActivity from './pages/admin/AdminActivity.jsx';
import AdminRoles from './pages/admin/AdminRoles.jsx';
import AdminStats from './pages/admin/AdminStats.jsx';
import AdminTickets from './pages/admin/AdminTickets.jsx';
import AdminTicket from './pages/admin/AdminTicket.jsx';

// หน้าแรก / ลิงก์ที่ไม่มีอยู่: เจ้าของ/แอดมินไปหน้าจัดการระบบ คนอื่นไปแดชบอร์ด (ยังไม่เข้าสู่ระบบ -> แดชบอร์ดจะพาไปหน้าเข้าสู่ระบบเอง)
// ลิงก์ตรงฝั่งการเงิน เช่น /dashboard /transactions ยังเข้าได้ตามปกติ
// ติดต่อเรา: เจ้าของ/แอดมินเป็นผู้รับคำร้อง จึงไม่มีหน้านี้ (พาไปหน้าคำร้องฝั่งแอดมินแทน)
function UserOnly({ children }) {
  const { user } = useAuth();
  return isAdminRole(user) ? <Navigate to="/admin/tickets" replace /> : children;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <div className="center-msg">กำลังโหลด...</div>;
  return <Navigate to={isAdminRole(user) ? '/admin' : '/dashboard'} replace />;
}

export default function App() {
  return (
    <Routes>

      {/* หน้าสำหรับผู้ที่ยังไม่ได้เข้าสู่ระบบ */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      {/* หน้าสำหรับผู้ใช้งานที่เข้าสู่ระบบแล้ว */}
      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/transactions" element={<Transactions />} />
        <Route path="/transactions/import" element={<ImportTransactions />} />
        {/* หน้าหมวดหมู่เดิมถูกยกเลิก: จัดการหมวดที่โปรไฟล์ > หมวดหมู่ของฉัน (ลิงก์เก่าพาไปที่นั่น) */}
        <Route path="/categories" element={<Navigate to="/profile" replace />} />
        <Route path="/budgets" element={<Budgets />} />
        <Route path="/plan" element={<Plan />} />
        <Route path="/recurring" element={<Recurring />} />
        <Route path="/profile" element={<Profile />} />
        {/* ติดต่อเรา: ส่งเรื่องถึงผู้ดูแลระบบ + คุยต่อในเรื่องเดิม */}
        <Route path="/contact" element={<UserOnly><Contact /></UserOnly>} />
        <Route path="/contact/:id" element={<UserOnly><ContactTicket /></UserOnly>} />

      </Route>

      {/* หน้าจัดการระบบ: เฉพาะเจ้าของ/แอดมิน (ผู้ใช้ทั่วไปเข้าลิงก์ตรงจะถูกพากลับแดชบอร์ด) */}
      <Route
        element={
          <AdminRoute>
            <AdminLayout />
          </AdminRoute>
        }
      >
        <Route path="/admin" element={<AdminOverview />} />
        <Route path="/admin/users" element={<AdminUsers />} />
        <Route path="/admin/tickets" element={<AdminTickets />} />
        <Route path="/admin/tickets/:id" element={<AdminTicket />} />
        <Route path="/admin/announcements" element={<AdminAnnouncements />} />
        <Route path="/admin/activity" element={<AdminActivity />} />
        <Route path="/admin/roles" element={<AdminRoles />} />
        <Route path="/admin/stats" element={<AdminStats />} />
        {/* โปรไฟล์ของฉันในโหมดจัดการระบบ: หน้าเดียวกับฝั่งการเงิน แค่อยู่ในกรอบแอดมิน (ไม่ต้องสลับโหมด) */}
        <Route path="/admin/profile" element={<Profile />} />
      </Route>

      {/* หน้าแรกหรือไม่พบเส้นทาง: แอดมินไปหน้าจัดการระบบ คนอื่นไปแดชบอร์ด */}
      <Route path="*" element={<HomeRedirect />} />

    </Routes>
  );
}

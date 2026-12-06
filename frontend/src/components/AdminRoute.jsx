import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

// หน้าจัดการระบบ: ต้องเข้าสู่ระบบ และเป็นเจ้าของหรือแอดมินเท่านั้น
// (หลังบ้านตรวจสิทธิ์ทุก API ซ้ำอีกชั้นด้วย requireRole ส่วนนี้แค่กันไม่ให้ผู้ใช้ทั่วไปเห็นหน้า)
export const isAdminRole = (u) => !!u && (u.role === 'admin' || u.role === 'owner');

export default function AdminRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="center-msg">กำลังโหลด...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!isAdminRole(user)) return <Navigate to="/dashboard" replace />;
  return children;
}

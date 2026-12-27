import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import SetNewPassword from '../pages/SetNewPassword.jsx';

export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="center-msg">กำลังโหลด...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.must_change_password) return <SetNewPassword />; // เข้าด้วยรหัสชั่วคราวจากผู้ดูแล: ตั้งรหัสใหม่ก่อนทุกหน้า
  return children;
}

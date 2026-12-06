// รูปแบบข้อความที่ใช้ในหน้าจัดการระบบ (วันที่ พ.ศ. เวลาที่ผ่านมา ชื่อกิจกรรม)
export const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

// 2026-12-05T.. -> 5 ธ.ค. 2569
export function thDate(v) {
  if (!v) return '-';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' });
}

// เวลาที่ผ่านมาแบบสั้น: เมื่อสักครู่ / 10 นาทีที่แล้ว / 3 ชม.ที่แล้ว / เมื่อวาน / 4 วันที่แล้ว / วันที่เต็ม (เกิน 30 วัน)
export function relTime(v, now = Date.now()) {
  if (!v) return '-';
  const t = new Date(v).getTime();
  if (Number.isNaN(t)) return '-';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'เมื่อสักครู่';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} นาทีที่แล้ว`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} ชม.ที่แล้ว`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'เมื่อวาน';
  if (d <= 30) return `${d} วันที่แล้ว`;
  return thDate(v);
}

// '2026-11' -> { short: 'พ.ย.', year: 2569 }
export function monthLabel(key) {
  const [y, m] = String(key).split('-').map(Number);
  return { short: TH_MONTHS[(m || 1) - 1], year: (y || 0) + 543 };
}

// กิจกรรมล่าสุด: ชื่อ สี และรายละเอียด (ไม่มีข้อมูลการเงิน)
export const ACTIVITY = {
  signup: { label: 'สมัครสมาชิกใหม่', tone: 'green' },
  suspend: { label: 'ระงับบัญชี', tone: 'red' },
  unsuspend: { label: 'เปิดใช้งานบัญชี', tone: 'green' },
  force_logout: { label: 'บังคับออกจากระบบ', tone: 'gray' },
  delete_user: { label: 'ลบบัญชีผู้ใช้', tone: 'red' },
  username_approve: { label: 'อนุมัติเปลี่ยนชื่อผู้ใช้', tone: 'gold' },
  username_reject: { label: 'ปฏิเสธคำขอเปลี่ยนชื่อผู้ใช้', tone: 'gold' },
  promote_admin: { label: 'เพิ่มผู้ดูแลระบบ', tone: 'purple' },
  demote_admin: { label: 'ยกเลิกสิทธิ์ผู้ดูแลระบบ', tone: 'purple' },
  owner_created: { label: 'ตั้งเจ้าของระบบ', tone: 'purple' },
  owner_password_reset: { label: 'รีเซ็ตรหัสผ่านเจ้าของระบบ', tone: 'purple' },
  owner_email_change: { label: 'เปลี่ยนอีเมลเจ้าของระบบ', tone: 'purple' },
  ticket_status: { label: 'เปลี่ยนสถานะคำร้อง', tone: 'gray' },
  ticket_category: { label: 'แก้หมวดปัญหาของคำร้อง', tone: 'gray' },
};

export function activityText(a) {
  const meta = ACTIVITY[a.kind] || { label: a.kind, tone: 'gray' };
  let detail = '';
  if (a.kind === 'signup') detail = a.username ? `@${a.username}` : 'ยังไม่ได้ตั้งชื่อผู้ใช้';
  else {
    const parts = [];
    if (a.target_email) parts.push(a.target_email);
    if (a.actor_email) parts.push(`โดย ${a.actor_email}`);
    if (a.reason) parts.push(String(a.kind).startsWith('username_') && /->/.test(a.reason) ? a.reason.replace('->', '→') : `เหตุผล: ${a.reason}`);
    detail = parts.join(' · ');
  }
  return { ...meta, detail };
}

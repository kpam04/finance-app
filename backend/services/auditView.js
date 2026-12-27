const mongoose = require('mongoose');

// หน้าบันทึกกิจกรรม: หมวด ชื่อการกระทำ (ไทย) และตัวกรองที่ใช้ร่วมกันระหว่างหน้ารายการกับไฟล์ CSV
const GROUPS = {
  users: ['suspend', 'unsuspend', 'force_logout', 'delete_user', 'temp_password'],
  staff: ['promote_admin', 'demote_admin'],
  username: ['username_approve', 'username_reject'],
  ticket: ['ticket_status', 'ticket_category'],
  announcement: ['announcement_create', 'announcement_update', 'announcement_publish', 'announcement_unpublish', 'announcement_delete'],
  owner: ['owner_created', 'owner_password_reset', 'owner_email_change'],
  login: ['login_ok', 'login_fail'],
};
// หมวดที่แอดมินไม่เห็น (เห็นเฉพาะเจ้าของ): การเปลี่ยนบทบาท และเรื่องของบัญชีเจ้าของ
const OWNER_ONLY_GROUPS = ['staff', 'owner'];
const hiddenGroupsFor = (role) => (role === 'owner' ? [] : OWNER_ONLY_GROUPS);

const LABEL_TH = {
  suspend: 'ระงับบัญชี',
  unsuspend: 'เปิดใช้งานบัญชี',
  force_logout: 'บังคับออกจากระบบ',
  temp_password: 'ตั้งรหัสผ่านชั่วคราว',
  delete_user: 'ลบบัญชีผู้ใช้',
  promote_admin: 'เพิ่มผู้ดูแลระบบ',
  demote_admin: 'ยกเลิกสิทธิ์ผู้ดูแลระบบ',
  username_approve: 'อนุมัติเปลี่ยนชื่อผู้ใช้',
  username_reject: 'ปฏิเสธคำขอเปลี่ยนชื่อผู้ใช้',
  ticket_status: 'เปลี่ยนสถานะคำร้อง',
  ticket_category: 'แก้หมวดปัญหาของคำร้อง',
  announcement_create: 'สร้างประกาศ',
  announcement_update: 'แก้ไขประกาศ',
  announcement_publish: 'เผยแพร่ประกาศ',
  announcement_unpublish: 'ยกเลิกเผยแพร่ประกาศ',
  announcement_delete: 'ลบประกาศ',
  owner_created: 'ตั้งเจ้าของระบบ',
  owner_password_reset: 'รีเซ็ตรหัสผ่านเจ้าของระบบ',
  owner_email_change: 'เปลี่ยนอีเมลเจ้าของระบบ',
  login_ok: 'เข้าสู่ระบบ',
  login_fail: 'เข้าสู่ระบบไม่สำเร็จ',
};

const ROLE_TH = { owner: 'เจ้าของ', admin: 'แอดมิน', script: 'สคริปต์ในเครื่อง' };
const DAYS = [7, 30, 90, 365];
const DAY_MS = 24 * 3600 * 1000;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * แปลง query เป็นตัวกรอง MongoDB
 * group = หมวด (ไม่ส่ง = ทั้งหมด) / actor = รหัสผู้ดูแล หรือ 'script' / days = 7|30|90|365 (ไม่ส่งหรือ all = ทั้งหมด)
 * q = ค้นหาในอีเมล (ปิดบางส่วน) และรายละเอียด ไม่เกิน 50 ตัวอักษร
 * hidden = หมวดที่ผู้ดูไม่มีสิทธิ์เห็น (ตัดออกทุกกรณี ส่งมาในชื่อหมวดก็ถือว่าไม่ถูกต้อง)
 * คืน { base (ไม่รวมหมวด ใช้นับจำนวนต่อหมวด), filter (รวมหมวด) } หรือ { error }
 */
function buildAuditFilter(query = {}, now = Date.now(), hidden = []) {
  const base = {};
  const hiddenActions = hidden.flatMap((g) => GROUPS[g] || []);
  if (hiddenActions.length) base.action = { $nin: hiddenActions };
  const actor = String(query.actor || '');
  if (actor === 'script') base.actor = null;
  else if (actor) {
    if (!mongoose.isValidObjectId(actor)) return { error: 'ผู้ทำไม่ถูกต้อง' };
    base.actor = new mongoose.Types.ObjectId(actor);
  }
  const days = String(query.days || 'all');
  if (days !== 'all') {
    const n = Number(days);
    if (!DAYS.includes(n)) return { error: 'ช่วงเวลาไม่ถูกต้อง' };
    base.createdAt = { $gte: new Date(now - n * DAY_MS) };
  }
  const q = String(query.q || '').trim().slice(0, 50);
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    base.$or = [{ reason: rx }, { targetEmailMasked: rx }, { actorEmailMasked: rx }];
  }
  const group = String(query.group || '');
  if (group && (!GROUPS[group] || hidden.includes(group))) return { error: 'หมวดไม่ถูกต้อง' };
  const filter = group ? { ...base, action: { $in: GROUPS[group] } } : base;
  return { base, filter };
}

// รายละเอียดแบบข้อความเดียว (ใช้ใน CSV) เช่น ex***@gmail.com · กำลังดำเนินการ → แก้แล้ว
function detailText(r) {
  const parts = [];
  if (r.targetEmailMasked) parts.push(r.targetEmailMasked);
  const reason = String(r.reason || '');
  if (reason) {
    if (String(r.action).startsWith('announcement_')) parts.push(`"${reason}"`);
    else if (String(r.action).startsWith('login_')) parts.push(reason);
    else if (/->/.test(reason) && (String(r.action).startsWith('username_') || String(r.action).startsWith('ticket_'))) parts.push(reason.replace('->', '→'));
    else parts.push(`เหตุผล: ${reason}`);
  }
  return parts.join(' · ');
}

const roleOf = (r) => (r.actor ? r.actorRole || '' : 'script');

module.exports = { GROUPS, LABEL_TH, ROLE_TH, OWNER_ONLY_GROUPS, hiddenGroupsFor, buildAuditFilter, detailText, roleOf };

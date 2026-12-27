const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const JobRun = require('../models/JobRun');
const Notification = require('../models/Notification');
const UsernameRequest = require('../models/UsernameRequest');
const Ticket = require('../models/Ticket');
const TicketMessage = require('../models/TicketMessage');
const support = require('../services/support');
const { activeList, stateOf, isoOf } = require('../services/announcements');
const Announcement = require('../models/Announcement');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const { recordAudit, maskEmail } = require('../services/audit');
const { deleteUserData } = require('../services/accountDeletion');
const v = require('../utils/userValidation');
const crypto = require('crypto');

const router = express.Router();
router.use(auth, requireRole('admin', 'owner'));
// Express 5 ไม่ใส่ {} ให้ req.body เมื่อไม่มีข้อมูลส่งมา กันโค้ดด้านล่างพังเมื่อเรียกโดยไม่มี body
router.use((req, res, next) => {
  if (req.body === undefined) req.body = {};
  next();
});

const MAX_ADMINS = 5; // รวมเจ้าของ
const PAGE_SIZE = 20;
const TH_OFFSET_MS = 7 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pageOf = (q) => Math.max(1, parseInt(q.page, 10) || 1);

// เหตุผลของการกระทำ: ไม่เกิน 100 ตัวอักษร (required = บังคับกรอก)
function cleanReason(value, required) {
  const s = v.cleanText(value);
  if (!s) return required ? { error: 'กรุณาระบุเหตุผล (ไม่เกิน 100 ตัวอักษร)' } : { value: '' };
  if (Array.from(s).length > 100) return { error: 'เหตุผลต้องไม่เกิน 100 ตัวอักษร' };
  return { value: s };
}

// ข้อมูลผู้ใช้ที่ admin เห็นได้ (เฉพาะข้อมูลบัญชีพื้นฐาน ไม่มีข้อมูลการเงินหรือโปรไฟล์อื่น)
const userRow = (u) => ({
  user_id: u._id,
  first_name: u.firstName || '',
  last_name: u.lastName || '',
  full_name: u.fullName || [u.firstName, u.lastName].filter(Boolean).join(' '),
  email: maskEmail(u.email), // แสดงแบบปิดบางส่วนเสมอ (แอดมินไม่จำเป็นต้องเห็นอีเมลเต็ม)
  username: u.username || null,
  created_at: u.createdAt,
  last_active_at: u.lastActiveAt || null,
  status: u.status || 'active',
  role: u.role || 'user',
  suspended_reason: u.suspendedReason || '',
});
const USER_FIELDS = 'firstName lastName fullName email username createdAt lastActiveAt status role suspendedReason';

async function loadTarget(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    fail(res, 400, 'รหัสผู้ใช้ไม่ถูกต้อง');
    return null;
  }
  const target = await User.findById(req.params.id).lean();
  if (!target) {
    fail(res, 404, 'ไม่พบบัญชีผู้ใช้');
    return null;
  }
  return target;
}

// กฎป้องกันของการกระทำต่อบัญชีผู้ใช้: ไม่ทำกับตัวเอง และไม่ทำกับ admin/เจ้าของโดยตรง (ต้องให้เจ้าของลดสิทธิ์ก่อน)
function blocked(req, res, target) {
  if (String(target._id) === req.userId) {
    fail(res, 400, 'ไม่สามารถดำเนินการกับบัญชีของตัวเองในหน้านี้ได้');
    return true;
  }
  if ((target.role || 'user') !== 'user') {
    fail(res, 400, 'บัญชีผู้ดูแลระบบต้องให้เจ้าของลดสิทธิ์ก่อนจึงจะดำเนินการนี้ได้');
    return true;
  }
  return false;
}

const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    fail(res, 500, 'เกิดข้อผิดพลาดของระบบ: ' + e.message);
  }
};

// ---------- ภาพรวม ----------
// ตัวเลขรวมทั้งระบบ ไม่มีข้อมูลการเงินของผู้ใช้
//  signups_monthly = ผู้สมัครรายเดือนย้อนหลัง 12 เดือน (นับตามเวลาไทย) / recent = กิจกรรมล่าสุด (สมัครสมาชิก + การกระทำของผู้ดูแล)
//  แอดมินไม่เห็นการเปลี่ยนบทบาท (เพิ่ม/ลดผู้ดูแล) ในกิจกรรมล่าสุด เห็นเฉพาะเจ้าของ
const ROLE_ACTIONS = ['promote_admin', 'demote_admin', 'owner_created', 'owner_password_reset', 'owner_email_change'];
const LOGIN_ACTIONS = ['login_ok', 'login_fail'];
const thMonthKey = (d) => new Date(new Date(d).getTime() + TH_OFFSET_MS).toISOString().slice(0, 7);

router.get('/overview', wrap(async (req, res) => {
  const now = Date.now();
  const thisMonth = thMonthKey(now);
  const [y, m] = thisMonth.split('-').map(Number);
  const months = [];
  for (let i = 11; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    months.push(d.toISOString().slice(0, 7));
  }
  const since = new Date(`${months[0]}-01T00:00:00.000+07:00`);
  const recentUsers = await User.find({ createdAt: { $gte: since } }).select('createdAt').lean();
  const counts = Object.fromEntries(months.map((k) => [k, 0]));
  recentUsers.forEach((u) => {
    const k = thMonthKey(u.createdAt);
    if (k in counts) counts[k] += 1;
  });

  const isOwner = req.userRole === 'owner';
  // การเข้าสู่ระบบไม่แสดงในกิจกรรมล่าสุด (ดูได้ในหน้าบันทึกกิจกรรม) / แอดมินไม่เห็นเรื่องบทบาท
  const auditQ = { action: { $nin: isOwner ? LOGIN_ACTIONS : [...ROLE_ACTIONS, ...LOGIN_ACTIONS] } };
  await support.housekeep();
  const [total, suspended, active7, pendingNames, newest, audits, openTickets] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ status: 'suspended' }),
    User.countDocuments({ lastActiveAt: { $gte: new Date(now - 7 * DAY_MS) } }),
    UsernameRequest.countDocuments({ status: 'pending' }),
    User.find({}).select('username createdAt').sort({ createdAt: -1 }).limit(8).lean(),
    AuditLog.find(auditQ).sort({ createdAt: -1 }).limit(8).lean(),
    Ticket.countDocuments({ status: { $in: support.OPEN_STATUSES } }),
  ]);
  // ประกาศที่เผยแพร่อยู่ (แสดงอยู่ตอนนี้ + รอเริ่ม)
  const [activeAnns, scheduledAnns] = await Promise.all([
    activeList(),
    Announcement.find({ status: 'published', startAt: { $gt: new Date() } }).sort({ startAt: 1 }).limit(5).lean(),
  ]);
  const annRow = (a) => ({ announcement_id: a._id, title: a.title, level: a.level, state: stateOf(a), start_date: isoOf(a.startAt), end_date: a.endAt ? isoOf(a.endAt) : '', show_on_login: !!a.showOnLogin });
  const recent = [
    ...newest.map((u) => ({ kind: 'signup', username: u.username || null, at: u.createdAt })),
    ...audits.map((a) => ({ kind: a.action, actor_email: a.actorEmailMasked || '', target_email: a.targetEmailMasked || '', reason: a.reason || '', at: a.createdAt })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 8);

  const lastMonth = months[10];
  res.json({
    success: true,
    data: {
      total_users: total,
      suspended_users: suspended,
      active_7d: active7,
      new_this_month: counts[thisMonth] || 0,
      new_last_month: counts[lastMonth] || 0,
      pending_username_requests: pendingNames,
      open_tickets: openTickets, // คำร้องที่ยังไม่จัดการ (รอตรวจสอบ + กำลังดำเนินการ)
      signups_monthly: months.map((k) => ({ month: k, count: counts[k] })),
      announcements: [...activeAnns, ...scheduledAnns].slice(0, 6).map(annRow),
      recent,
    },
  });
}));

// ---------- รายชื่อผู้ใช้ ----------
router.get('/users', wrap(async (req, res) => {
  const page = pageOf(req.query);
  const q = {};
  const search = v.cleanText(req.query.search || '').slice(0, 100);
  if (search) {
    const rx = escapeRegex(search);
    q.$or = [{ fullName: { $regex: rx, $options: 'i' } }, { email: { $regex: rx, $options: 'i' } }, { username: { $regex: rx, $options: 'i' } }];
  }
  if (['active', 'suspended'].includes(req.query.status)) q.status = req.query.status;
  if (['user', 'admin', 'owner'].includes(req.query.role)) q.role = req.query.role;
  // ไม่ได้ใช้งานนาน: ไม่มีการใช้งานเลยในกี่วันล่าสุด (ค่าเริ่มต้น 30 วัน)
  if (req.query.inactive) {
    const days = Math.min(365, Math.max(1, parseInt(req.query.inactive, 10) || 30));
    q.$and = [{ $or: [{ lastActiveAt: null }, { lastActiveAt: { $lt: new Date(Date.now() - days * DAY_MS) } }] }];
  }

  const [total, rows] = await Promise.all([
    User.countDocuments(q),
    User.find(q).select(USER_FIELDS).sort({ createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
  ]);
  res.json({ success: true, data: rows.map(userRow), pagination: { page, limit: PAGE_SIZE, total } });
}));

// ---------- ระงับ / เปิดใช้ / บังคับออกจากระบบ / ลบบัญชี ----------
router.post('/users/:id/suspend', wrap(async (req, res) => {
  const target = await loadTarget(req, res);
  if (!target || blocked(req, res, target)) return;
  const reason = cleanReason(req.body.reason, true);
  if (reason.error) return fail(res, 400, reason.error);
  if (target.status === 'suspended') return fail(res, 400, 'บัญชีนี้ถูกระงับอยู่แล้ว');

  await recordAudit({ actor: req.authUser, action: 'suspend', target, reason: reason.value });
  await User.updateOne(
    { _id: target._id },
    { $set: { status: 'suspended', suspendedReason: reason.value, suspendedAt: new Date() }, $inc: { tokenVersion: 1 } }
  );
  res.json({ success: true, message: 'ระงับบัญชีเรียบร้อยแล้ว' });
}));

router.post('/users/:id/unsuspend', wrap(async (req, res) => {
  const target = await loadTarget(req, res);
  if (!target || blocked(req, res, target)) return;
  const reason = cleanReason(req.body.reason, false);
  if (reason.error) return fail(res, 400, reason.error);
  if (target.status !== 'suspended') return fail(res, 400, 'บัญชีนี้ไม่ได้ถูกระงับ');

  await recordAudit({ actor: req.authUser, action: 'unsuspend', target, reason: reason.value });
  await User.updateOne({ _id: target._id }, { $set: { status: 'active', suspendedReason: '', suspendedAt: null } });
  res.json({ success: true, message: 'เปิดใช้งานบัญชีเรียบร้อยแล้ว' });
}));

router.post('/users/:id/force-logout', wrap(async (req, res) => {
  const target = await loadTarget(req, res);
  if (!target || blocked(req, res, target)) return;
  const reason = cleanReason(req.body.reason, false);
  if (reason.error) return fail(res, 400, reason.error);

  await recordAudit({ actor: req.authUser, action: 'force_logout', target, reason: reason.value });
  await User.updateOne({ _id: target._id }, { $inc: { tokenVersion: 1 } });
  res.json({ success: true, message: 'บังคับออกจากระบบเรียบร้อยแล้ว ผู้ใช้ต้องล็อกอินใหม่' });
}));

// ---------- ตั้งรหัสผ่านชั่วคราว (ผู้ใช้ลืมรหัสผ่านแล้วติดต่อมา) ----------
//  ต้องติ๊กยืนยันว่าตรวจอีเมลผู้ติดต่อแล้ว + เหตุผล + รหัสผ่านของผู้ดูแลเอง / ใช้กับบัญชีผู้ใช้ทั่วไปเท่านั้น
//  รหัสเดิมใช้ไม่ได้ทันที, ออกจากระบบทุกเครื่อง, รหัสชั่วคราวใช้ได้ 24 ชั่วโมง, แสดงให้ผู้ดูแลครั้งเดียว (ไม่เก็บตัวรหัสในบันทึก)
const TEMP_PW_HOURS = 24;
const TEMP_PW_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'; // ตัดตัวที่สับสนง่าย (0 O 1 l I)
function makeTempPassword() {
  const pick = (n) => Array.from({ length: n }, () => TEMP_PW_CHARS[crypto.randomInt(TEMP_PW_CHARS.length)]).join('');
  return `${pick(3)}-${pick(4)}-${pick(3)}`;
}
router.post('/users/:id/temp-password', wrap(async (req, res) => {
  const target = await loadTarget(req, res);
  if (!target || blocked(req, res, target)) return;
  if (req.body.email_checked !== true) return fail(res, 400, 'กรุณาตรวจว่าอีเมลที่ติดต่อมาตรงกับอีเมลที่ใช้สมัครก่อน');
  const reason = cleanReason(req.body.reason, true);
  if (reason.error) return fail(res, 400, reason.error);
  const me = await User.findById(req.userId).select('passwordHash').lean();
  const pw = typeof req.body.password === 'string' ? req.body.password : '';
  if (!me || !pw || !(await bcrypt.compare(pw, me.passwordHash))) return fail(res, 400, 'รหัสผ่านของคุณไม่ถูกต้อง', { field: 'password' });

  const temp = makeTempPassword();
  const expires = new Date(Date.now() + TEMP_PW_HOURS * 3600 * 1000);
  await recordAudit({ actor: req.authUser, action: 'temp_password', target, reason: reason.value });
  await User.updateOne(
    { _id: target._id },
    { $set: { passwordHash: await bcrypt.hash(temp, 10), mustChangePassword: true, tempPasswordExpiresAt: expires }, $inc: { tokenVersion: 1 } }
  );
  await Notification.create({ user: target._id, kind: 'account', message: 'ผู้ดูแลระบบตั้งรหัสผ่านชั่วคราวให้บัญชีของคุณตามที่มีการติดต่อมา ถ้าคุณไม่ได้ติดต่อผู้ดูแล กรุณาแจ้งผ่านหน้าติดต่อเรา' }).catch(() => {});
  res.json({ success: true, message: 'สร้างรหัสผ่านชั่วคราวแล้ว', data: { temp_password: temp, expires_at: expires, username: target.username || null, email: target.email } });
}));

router.delete('/users/:id', wrap(async (req, res) => {
  const target = await loadTarget(req, res);
  if (!target || blocked(req, res, target)) return;
  const reason = cleanReason(req.body && req.body.reason, true);
  if (reason.error) return fail(res, 400, reason.error);
  const confirm = v.cleanText(req.body && req.body.confirm_email).toLowerCase();
  if (!confirm || confirm !== String(target.email).toLowerCase()) {
    return fail(res, 400, 'อีเมลที่พิมพ์ยืนยันไม่ตรงกับบัญชีนี้');
  }

  await recordAudit({ actor: req.authUser, action: 'delete_user', target, reason: reason.value });
  await deleteUserData(target._id);
  res.json({ success: true, message: 'ลบบัญชีและข้อมูลทั้งหมดของผู้ใช้เรียบร้อยแล้ว' });
}));

// ---------- จัดการผู้ดูแล (เจ้าของเท่านั้น) ----------
const ownerOnly = requireRole('owner');

router.get('/admins', ownerOnly, wrap(async (req, res) => {
  const rows = await User.find({ role: { $in: ['admin', 'owner'] } }).select(USER_FIELDS).sort({ createdAt: 1 }).lean();
  res.json({ success: true, data: rows.map(userRow), max_admins: MAX_ADMINS, count: rows.length });
}));

// ยืนยันตัวตนเจ้าของด้วยรหัสผ่านทุกครั้งที่เพิ่ม/ลดสิทธิ์
async function ownerPasswordOk(req, password) {
  const owner = await User.findById(req.userId).select('passwordHash').lean();
  return !!owner && typeof password === 'string' && password.length > 0 && (await bcrypt.compare(password, owner.passwordHash));
}

router.post('/admins', ownerOnly, wrap(async (req, res) => {
  if (!(await ownerPasswordOk(req, req.body.password))) return fail(res, 400, 'รหัสผ่านของเจ้าของไม่ถูกต้อง');
  const reason = cleanReason(req.body.reason, false);
  if (reason.error) return fail(res, 400, reason.error);

  const email = v.cleanText(req.body.email).toLowerCase();
  if (!email) return fail(res, 400, 'กรุณาระบุอีเมลของบัญชีที่จะเพิ่มเป็นผู้ดูแล');
  const count = await User.countDocuments({ role: { $in: ['admin', 'owner'] } });
  if (count >= MAX_ADMINS) return fail(res, 400, `มีผู้ดูแลครบ ${MAX_ADMINS} คนแล้ว (รวมเจ้าของ) ต้องลดสิทธิ์คนใดคนหนึ่งก่อน`);

  const target = await User.findOne({ email }).lean();
  if (!target) return fail(res, 404, 'ไม่พบบัญชีที่ใช้อีเมลนี้ ผู้ที่จะเป็นผู้ดูแลต้องสมัครสมาชิกก่อน');
  if ((target.role || 'user') !== 'user') return fail(res, 400, 'บัญชีนี้เป็นผู้ดูแลอยู่แล้ว');
  if (target.status === 'suspended') return fail(res, 400, 'บัญชีนี้ถูกระงับอยู่ ต้องเปิดใช้งานก่อน');

  await recordAudit({ actor: req.authUser, action: 'promote_admin', target, reason: reason.value });
  // เพิ่ม tokenVersion เพื่อให้ล็อกอินใหม่ และได้ token อายุสั้นของผู้ดูแล
  await User.updateOne({ _id: target._id }, { $set: { role: 'admin' }, $inc: { tokenVersion: 1 } });
  await Notification.create({
    user: target._id,
    message: 'คุณได้รับสิทธิ์ผู้ดูแลระบบ กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่เพื่อใช้เมนู "ผู้ดูแลระบบ"',
  });
  res.status(201).json({ success: true, message: 'เพิ่มผู้ดูแลระบบเรียบร้อยแล้ว' });
}));

router.delete('/admins/:id', ownerOnly, wrap(async (req, res) => {
  if (!(await ownerPasswordOk(req, req.body && req.body.password))) return fail(res, 400, 'รหัสผ่านของเจ้าของไม่ถูกต้อง');
  const reason = cleanReason(req.body && req.body.reason, true);
  if (reason.error) return fail(res, 400, reason.error);

  const target = await loadTarget(req, res);
  if (!target) return;
  if (String(target._id) === req.userId || target.role === 'owner') return fail(res, 400, 'ไม่สามารถลดสิทธิ์เจ้าของระบบได้');
  if (target.role !== 'admin') return fail(res, 400, 'บัญชีนี้ไม่ใช่ผู้ดูแลระบบ');

  await recordAudit({ actor: req.authUser, action: 'demote_admin', target, reason: reason.value });
  await User.updateOne({ _id: target._id }, { $set: { role: 'user' }, $inc: { tokenVersion: 1 } });
  await Notification.create({ user: target._id, message: 'สิทธิ์ผู้ดูแลระบบของคุณถูกยกเลิกแล้ว' });
  res.json({ success: true, message: 'ลดสิทธิ์ผู้ดูแลระบบเรียบร้อยแล้ว' });
}));

// ---------- บันทึกการกระทำ / สถานะงาน ----------
// ---------- คำขอเปลี่ยนชื่อผู้ใช้ ----------
// แอดมินเห็นเฉพาะชื่อผู้ใช้เดิม/ใหม่ เหตุผล และอีเมลแบบปิดบางส่วน (ไม่มีข้อมูลการเงิน)
router.get('/username-requests', wrap(async (req, res) => {
  const status = ['pending', 'approved', 'rejected', 'cancelled'].includes(req.query.status) ? req.query.status : 'pending';
  const page = pageOf(req.query);
  const q = { status };
  const [total, rows] = await Promise.all([
    UsernameRequest.countDocuments(q),
    UsernameRequest.find(q).sort({ createdAt: status === 'pending' ? 1 : -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).populate('user', 'email firstName lastName').lean(),
  ]);
  res.json({
    success: true,
    data: rows.map((r) => ({
      request_id: r._id,
      user_id: r.user ? r.user._id : null,
      user_name: r.user ? [r.user.firstName, r.user.lastName].filter(Boolean).join(' ') : '(ลบบัญชีแล้ว)',
      user_email: r.user ? maskEmail(r.user.email) : '',
      from_username: r.fromUsername,
      to_username: r.toUsername,
      reason: r.reason,
      status: r.status,
      decision_note: r.decisionNote || '',
      created_at: r.createdAt,
      decided_at: r.decidedAt || null,
    })),
    pagination: { page, limit: PAGE_SIZE, total },
  });
}));

async function loadPendingRequest(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) { fail(res, 400, 'รหัสคำขอไม่ถูกต้อง'); return null; }
  const r = await UsernameRequest.findById(req.params.id);
  if (!r) { fail(res, 404, 'ไม่พบคำขอ'); return null; }
  if (r.status !== 'pending') { fail(res, 409, 'คำขอนี้ถูกพิจารณาหรือยกเลิกไปแล้ว'); return null; }
  return r;
}

// อนุมัติ = เปลี่ยนชื่อผู้ใช้ให้ทันที (ตรวจซ้ำอีกครั้งว่าชื่อยังว่าง)
router.post('/username-requests/:id/approve', wrap(async (req, res) => {
  const r = await loadPendingRequest(req, res);
  if (!r) return;
  const target = await User.findById(r.user).lean();
  if (!target) return fail(res, 404, 'ไม่พบบัญชีผู้ใช้');
  if (await User.exists({ username: r.toUsername, _id: { $ne: target._id } })) {
    return fail(res, 409, `ชื่อ "${r.toUsername}" ถูกใช้งานไปแล้ว กรุณาปฏิเสธคำขอนี้และแจ้งให้ผู้ใช้เลือกชื่อใหม่`);
  }
  await recordAudit({ actor: req.authUser, action: 'username_approve', target, reason: `${r.fromUsername} -> ${r.toUsername}` });
  try {
    await User.updateOne({ _id: target._id }, { $set: { username: r.toUsername } });
  } catch (e) {
    if (e.code === 11000) return fail(res, 409, `ชื่อ "${r.toUsername}" ถูกใช้งานไปแล้ว`);
    throw e;
  }
  await UsernameRequest.updateOne({ _id: r._id }, { $set: { status: 'approved', decidedBy: req.authUser._id, decidedAt: new Date() } });
  await Notification.create({ user: target._id, kind: 'account', message: `คำขอเปลี่ยนชื่อผู้ใช้ได้รับอนุมัติแล้ว ชื่อผู้ใช้ใหม่ของคุณคือ "${r.toUsername}" ใช้ชื่อนี้เข้าสู่ระบบครั้งต่อไป` });
  res.json({ success: true, message: 'อนุมัติและเปลี่ยนชื่อผู้ใช้เรียบร้อยแล้ว' });
}));

router.post('/username-requests/:id/reject', wrap(async (req, res) => {
  const note = cleanReason(req.body.reason, false);
  if (note.error) return fail(res, 400, note.error);
  const r = await loadPendingRequest(req, res);
  if (!r) return;
  const target = await User.findById(r.user).lean();
  await recordAudit({ actor: req.authUser, action: 'username_reject', target, reason: note.value || `${r.fromUsername} -> ${r.toUsername}` });
  await UsernameRequest.updateOne({ _id: r._id }, { $set: { status: 'rejected', decidedBy: req.authUser._id, decidedAt: new Date(), decisionNote: note.value } });
  if (target) {
    await Notification.create({ user: target._id, kind: 'account', message: `คำขอเปลี่ยนชื่อผู้ใช้เป็น "${r.toUsername}" ไม่ได้รับอนุมัติ${note.value ? ` (${note.value})` : ''} ยื่นใหม่ได้หลัง ${UsernameRequest.REAPPLY_DAYS} วัน` });
  }
  res.json({ success: true, message: 'ปฏิเสธคำขอเรียบร้อยแล้ว' });
}));

// บันทึกกิจกรรมเต็ม (กรอง/ค้นหา/ดาวน์โหลด) ย้ายไปที่ routes/adminAudit.js

router.get('/jobs', wrap(async (req, res) => {
  const rows = await JobRun.find({ job: 'recurring' }).sort({ startedAt: -1 }).limit(10).lean();
  res.json({
    success: true,
    data: rows.map((r) => ({
      run_id: r._id,
      trigger: r.trigger,
      started_at: r.startedAt,
      finished_at: r.finishedAt,
      rules: r.rules,
      created: r.created,
      errors: r.problems || [],
      ok: r.ok !== false,
    })),
  });
}));

// ---------- คำร้อง (ติดต่อเรา) ----------
// แอดมินเห็นเฉพาะข้อความในเรื่อง ชื่อ และอีเมลแบบปิดบางส่วน ไม่มีข้อมูลการเงินของผู้ใช้
const TICKET_FILTERS = { open: { $in: ['pending', 'in_progress', 'resolved'] }, pending: 'pending', in_progress: 'in_progress', resolved: 'resolved', closed: 'closed' };
const ticketRow = (t) => ({
  ticket_id: t._id,
  type: t.type,
  subject: t.subject,
  status: t.status,
  category: t.category || null,
  ai_category: t.aiCategory || null,
  category_by: t.categoryBy || '',
  user_name: t.user ? [t.user.firstName, t.user.lastName].filter(Boolean).join(' ') : '(ลบบัญชีแล้ว)',
  user_email: t.user ? maskEmail(t.user.email) : '',
  created_at: t.createdAt,
  updated_at: t.updatedAt,
  // ผู้ใช้ส่งข้อความที่แอดมินยังไม่ได้เปิดดู
  unread: !!(t.lastUserMsgAt && (!t.adminSeenAt || t.lastUserMsgAt > t.adminSeenAt)),
});

router.get('/tickets', wrap(async (req, res) => {
  await support.housekeep();
  const key = TICKET_FILTERS[req.query.status] ? req.query.status : 'open';
  const q = { status: TICKET_FILTERS[key] };
  if (req.query.category === 'none') q.category = null;
  else if (support.CATEGORY_TH[req.query.category]) q.category = req.query.category;
  const page = pageOf(req.query);
  const [total, rows, counts] = await Promise.all([
    Ticket.countDocuments(q),
    Ticket.find(q).sort({ updatedAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).populate('user', 'email firstName lastName').lean(),
    Ticket.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  const c = Object.fromEntries(counts.map((x) => [x._id, x.n]));
  res.json({
    success: true,
    data: rows.map(ticketRow),
    counts: { open: (c.pending || 0) + (c.in_progress || 0) + (c.resolved || 0), pending: c.pending || 0, in_progress: c.in_progress || 0, resolved: c.resolved || 0, closed: c.closed || 0 },
    pagination: { page, limit: PAGE_SIZE, total },
  });
}));

async function loadTicket(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) { fail(res, 404, 'ไม่พบคำร้อง'); return null; }
  const t = await Ticket.findById(req.params.id).populate('user', 'email firstName lastName');
  if (!t) { fail(res, 404, 'ไม่พบคำร้อง'); return null; }
  return t;
}

router.get('/tickets/:id', wrap(async (req, res) => {
  await support.housekeep();
  const t = await loadTicket(req, res);
  if (!t) return;
  const msgs = await TicketMessage.find({ ticket: t._id }).sort({ createdAt: 1 }).lean();
  await Ticket.updateOne({ _id: t._id }, { $set: { adminSeenAt: new Date() } }, { timestamps: false });
  const firstReplyMin = t.firstReplyAt ? Math.round((t.firstReplyAt - t.createdAt) / 60000) : null;
  res.json({
    success: true,
    data: {
      ...ticketRow(t.toObject()),
      context: t.context || {},
      first_reply_minutes: firstReplyMin,
      resolved_at: t.resolvedAt,
      closed_at: t.closedAt,
      closed_by: t.closedBy || '',
      images_purged: !!t.imagesPurged,
      messages: msgs.map((m) => ({ message_id: m._id, author: m.author, body: m.body, images: m.images || [], event: m.event && m.event.to ? m.event : null, created_at: m.createdAt })),
    },
  });
}));

const notifyUser = (t, message) => Notification.create({ user: t.user._id || t.user, kind: 'support', link: `/contact/${t._id}`, message }).catch(() => {});

router.post('/tickets/:id/messages', wrap(async (req, res) => {
  const t = await loadTicket(req, res);
  if (!t) return;
  if (t.status === 'closed') return fail(res, 409, 'เรื่องนี้ปิดแล้ว');
  let body;
  let images;
  try {
    body = support.checkText(req.body.body, { field: 'body', label: 'ข้อความ', max: support.MAX_BODY });
    images = support.checkImages(req.body.images);
  } catch (e) {
    if (e instanceof support.SupportError) return fail(res, e.status, e.message, { field: e.field });
    throw e;
  }
  const now = new Date();
  await TicketMessage.create({ ticket: t._id, author: 'admin', authorUser: req.userId, body, images });
  const set = { lastAdminMsgAt: now, adminSeenAt: now };
  if (!t.firstReplyAt) set.firstReplyAt = now;
  // ตอบครั้งแรกขณะยังรอตรวจสอบ = เริ่มดำเนินการ
  if (t.status === 'pending') {
    set.status = 'in_progress';
    await TicketMessage.create({ ticket: t._id, author: 'system', event: { from: 'pending', to: 'in_progress' }, body: '' });
  }
  await Ticket.updateOne({ _id: t._id }, { $set: set });
  await notifyUser(t, `ผู้ดูแลตอบคำร้อง "${t.subject}" ของคุณแล้ว`);
  res.status(201).json({ success: true });
}));

router.put('/tickets/:id/status', wrap(async (req, res) => {
  const t = await loadTicket(req, res);
  if (!t) return;
  const to = req.body.status;
  if (!['pending', 'in_progress', 'resolved', 'closed'].includes(to)) return fail(res, 400, 'สถานะไม่ถูกต้อง');
  if (to === t.status) return res.json({ success: true });
  // ปิดแล้วเป็นสถานะสุดท้าย เปิดกลับไม่ได้ (ผู้ใช้ส่งเรื่องใหม่แทน) เก็บเวลาปิดไว้ใช้ในสถิติ
  if (t.status === 'closed') return fail(res, 409, 'เรื่องนี้ปิดแล้ว เปลี่ยนสถานะกลับไม่ได้');
  const now = new Date();
  const set = { status: to, lastAdminMsgAt: now, adminSeenAt: now };
  if (to === 'resolved') set.resolvedAt = now;
  if (to === 'closed') { set.closedAt = now; set.closedBy = 'admin'; }
  if (to !== 'resolved') set.resolvedAt = to === 'closed' ? t.resolvedAt : null;
  await Ticket.updateOne({ _id: t._id }, { $set: set });
  await TicketMessage.create({ ticket: t._id, author: 'system', authorUser: req.userId, event: { from: t.status, to }, body: '' });
  await recordAudit({ actor: req.authUser, action: 'ticket_status', target: t.user, ref: t._id, reason: `${support.STATUS_TH[t.status]} -> ${support.STATUS_TH[to]}` });
  const msg = to === 'resolved'
    ? `ผู้ดูแลแจ้งว่าแก้คำร้อง "${t.subject}" แล้ว ช่วยกดยืนยันหรือแจ้งถ้ายังพบปัญหา`
    : `คำร้อง "${t.subject}" เปลี่ยนสถานะเป็น "${support.STATUS_TH[to]}"`;
  await notifyUser(t, msg);
  res.json({ success: true, message: `เปลี่ยนสถานะเป็น "${support.STATUS_TH[to]}" แล้ว` });
}));

// แอดมินแก้ป้ายหมวดปัญหา: เก็บป้ายเดิมของ AI/กฎไว้ (aiCategory) เพื่อวัดความแม่นยำของการจำแนก
router.put('/tickets/:id/category', wrap(async (req, res) => {
  const t = await loadTicket(req, res);
  if (!t) return;
  const c = req.body.category;
  if (!support.CATEGORY_TH[c]) return fail(res, 400, 'หมวดปัญหาไม่ถูกต้อง');
  if (t.status === 'closed') return fail(res, 409, 'เรื่องนี้ปิดแล้ว แก้หมวดปัญหาไม่ได้');
  if (c === t.category) return res.json({ success: true });
  await Ticket.updateOne({ _id: t._id }, { $set: { category: c, categoryBy: 'admin' } }, { timestamps: false });
  await recordAudit({ actor: req.authUser, action: 'ticket_category', target: t.user, ref: t._id, reason: `${support.CATEGORY_TH[t.category] || 'ยังไม่ติดป้าย'} -> ${support.CATEGORY_TH[c]}` });
  res.json({ success: true });
}));

module.exports = router;

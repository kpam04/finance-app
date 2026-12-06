const express = require('express');
const { rateLimit } = require('express-rate-limit');
const auth = require('../middleware/auth');
const Ticket = require('../models/Ticket');
const TicketMessage = require('../models/TicketMessage');
const s = require('../services/support');

// ติดต่อเรา (ฝั่งผู้ใช้): ส่งเรื่อง ดูเรื่องของตัวเอง คุยต่อในเรื่องเดิม ยืนยันว่าแก้แล้ว / ยังพบปัญหา
// ผู้ใช้เห็นเฉพาะเรื่องของตัวเอง และไม่เห็นป้ายหมวดปัญหา (ใช้ภายในของผู้ดูแล)
const router = express.Router();
router.use(auth);
router.use((req, res, next) => { if (req.body === undefined) req.body = {}; next(); });

const fail = (res, status, message, field) => res.status(status).json({ success: false, message, ...(field ? { field } : {}) });
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (e) {
    if (e instanceof s.SupportError) return fail(res, e.status, e.message, e.field);
    console.error('[support]', e.message);
    return fail(res, 500, 'เกิดข้อผิดพลาดของระบบ');
  }
};

// กันส่งรัว ๆ (ต่อผู้ใช้ต่อนาที)
const perMinute = rateLimit({
  windowMs: 60 * 1000,
  limit: 6,
  skipFailedRequests: true, // ส่งไม่ผ่าน (กรอกไม่ครบ) ไม่นับ
  keyGenerator: (req) => String(req.userId),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => fail(res, 429, 'ส่งถี่เกินไป กรุณารอสักครู่แล้วลองใหม่'),
});

const rowOf = (t) => ({
  ticket_id: t._id,
  type: t.type,
  subject: t.subject,
  status: t.status,
  created_at: t.createdAt,
  updated_at: t.updatedAt,
  resolved_at: t.resolvedAt,
  closed_at: t.closedAt,
  // มีข้อความหรือการเปลี่ยนแปลงจากผู้ดูแลที่ผู้ใช้ยังไม่ได้เปิดดู
  unread: !!(t.lastAdminMsgAt && (!t.userSeenAt || t.lastAdminMsgAt > t.userSeenAt)),
  last_admin_at: t.lastAdminMsgAt,
});
const msgOf = (m) => ({ message_id: m._id, author: m.author, body: m.body, images: m.images || [], event: m.event && m.event.to ? m.event : null, created_at: m.createdAt });

async function openCount(userId) {
  return Ticket.countDocuments({ user: userId, status: { $in: s.OPEN_STATUSES } });
}

router.get('/', wrap(async (req, res) => {
  await s.housekeep({ user: req.userId });
  const rows = await Ticket.find({ user: req.userId }).sort({ updatedAt: -1 }).limit(100).lean();
  res.json({ success: true, data: rows.map(rowOf), open_count: rows.filter((t) => s.OPEN_STATUSES.includes(t.status)).length, max_open: s.MAX_OPEN });
}));

router.post('/', perMinute, wrap(async (req, res) => {
  const b = req.body;
  const type = ['problem', 'suggestion', 'other'].includes(b.type) ? b.type : null;
  if (!type) throw new s.SupportError(400, 'กรุณาเลือกประเภท', 'type');
  const subject = s.checkText(b.subject, { field: 'subject', label: 'หัวข้อ', max: s.MAX_SUBJECT });
  const body = s.checkText(b.body, { field: 'body', label: 'รายละเอียด', max: s.MAX_BODY });
  const images = s.checkImages(b.images);
  if ((await openCount(req.userId)) >= s.MAX_OPEN) {
    throw new s.SupportError(409, `มีเรื่องที่ยังไม่จบครบ ${s.MAX_OPEN} เรื่องแล้ว คุยต่อในเรื่องเดิมได้ หรือรอให้ผู้ดูแลตอบก่อน`);
  }
  const now = new Date();
  const t = await Ticket.create({ user: req.userId, type, subject, context: type === 'problem' ? s.cleanContext(b.context) : {}, lastUserMsgAt: now, userSeenAt: now });
  await TicketMessage.create({ ticket: t._id, author: 'user', authorUser: req.userId, body, images });
  // จำแนกหมวดปัญหาเบื้องหลัง (ผู้ใช้ไม่ต้องรอ ล้มเหลวก็ไม่กระทบ)
  setImmediate(() => s.classifyTicket(t._id).catch((e) => console.error('[support/classify]', e.message)));
  res.status(201).json({ success: true, message: 'ส่งเรื่องแล้ว ผู้ดูแลจะตอบกลับในเรื่องนี้ และแจ้งเตือนคุณที่กระดิ่ง', data: { ticket_id: t._id } });
}));

async function loadMine(req) {
  if (!s.isId(req.params.id)) throw new s.SupportError(404, 'ไม่พบเรื่องนี้');
  const t = await Ticket.findOne({ _id: req.params.id, user: req.userId });
  if (!t) throw new s.SupportError(404, 'ไม่พบเรื่องนี้');
  return t;
}

router.get('/:id', wrap(async (req, res) => {
  await s.housekeep({ user: req.userId });
  const t = await loadMine(req);
  const msgs = await TicketMessage.find({ ticket: t._id }).sort({ createdAt: 1 }).lean();
  await Ticket.updateOne({ _id: t._id }, { $set: { userSeenAt: new Date() } }, { timestamps: false });
  // ส่งติดกันได้อีกกี่ข้อความ (นับข้อความของผู้ใช้ท้ายสุดที่ยังไม่มีผู้ดูแลตอบ)
  let streak = 0;
  for (let i = msgs.length - 1; i >= 0 && msgs[i].author !== 'admin'; i -= 1) if (msgs[i].author === 'user') streak += 1;
  res.json({ success: true, data: { ...rowOf(t.toObject()), messages: msgs.map(msgOf), can_reply: t.status !== 'closed' && streak < s.MAX_USER_STREAK, streak, max_streak: s.MAX_USER_STREAK } });
}));

router.post('/:id/messages', perMinute, wrap(async (req, res) => {
  const t = await loadMine(req);
  if (t.status === 'closed') throw new s.SupportError(409, 'เรื่องนี้ปิดแล้ว ถ้ายังมีปัญหา ส่งเรื่องใหม่ได้ที่หน้าติดต่อเรา');
  const body = s.checkText(req.body.body, { field: 'body', label: 'ข้อความ', max: s.MAX_BODY });
  const images = s.checkImages(req.body.images);
  const last = await TicketMessage.find({ ticket: t._id, author: { $ne: 'system' } }).sort({ createdAt: -1 }).limit(s.MAX_USER_STREAK).lean();
  if (last.length >= s.MAX_USER_STREAK && last.every((m) => m.author === 'user')) {
    throw new s.SupportError(409, `ส่งติดกันได้ไม่เกิน ${s.MAX_USER_STREAK} ข้อความ รอผู้ดูแลตอบกลับก่อนนะ`);
  }
  const now = new Date();
  await TicketMessage.create({ ticket: t._id, author: 'user', authorUser: req.userId, body, images });
  await Ticket.updateOne({ _id: t._id }, { $set: { lastUserMsgAt: now, userSeenAt: now } });
  res.status(201).json({ success: true });
}));

// สถานะ "แก้แล้ว": ยืนยันว่าแก้แล้ว (ปิดเรื่อง) หรือ ยังพบปัญหา (กลับเป็นกำลังดำเนินการ)
router.post('/:id/confirm', wrap(async (req, res) => {
  const t = await loadMine(req);
  if (t.status !== 'resolved') throw new s.SupportError(409, 'เรื่องนี้ยังไม่อยู่ในสถานะแก้แล้ว');
  await Ticket.updateOne({ _id: t._id }, { $set: { status: 'closed', closedAt: new Date(), closedBy: 'user' } });
  await TicketMessage.create({ ticket: t._id, author: 'system', event: { from: 'resolved', to: 'closed' }, body: 'ผู้ใช้ยืนยันว่าแก้แล้ว' });
  res.json({ success: true, message: 'ขอบคุณที่ยืนยัน ปิดเรื่องนี้แล้ว' });
}));

router.post('/:id/reopen', wrap(async (req, res) => {
  const t = await loadMine(req);
  if (t.status !== 'resolved') throw new s.SupportError(409, 'เรื่องนี้ยังไม่อยู่ในสถานะแก้แล้ว');
  const body = req.body.body ? s.checkText(req.body.body, { field: 'body', label: 'ข้อความ', max: s.MAX_BODY }) : '';
  const now = new Date();
  await Ticket.updateOne({ _id: t._id }, { $set: { status: 'in_progress', resolvedAt: null, lastUserMsgAt: now, userSeenAt: now } });
  await TicketMessage.create({ ticket: t._id, author: 'system', event: { from: 'resolved', to: 'in_progress' }, body: 'ผู้ใช้แจ้งว่ายังพบปัญหา' });
  if (body) await TicketMessage.create({ ticket: t._id, author: 'user', authorUser: req.userId, body, images: s.checkImages(req.body.images) });
  res.json({ success: true, message: 'แจ้งผู้ดูแลแล้วว่ายังพบปัญหา' });
}));

module.exports = router;

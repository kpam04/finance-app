// จัดการประกาศ (เจ้าของ + แอดมิน): สร้าง / แก้ / เผยแพร่ / ยกเลิกเผยแพร่ / ลบ — ทุกการกระทำบันทึกลงบันทึกกิจกรรม
const express = require('express');
const mongoose = require('mongoose');
const Announcement = require('../models/Announcement');
const AnnouncementSeen = require('../models/AnnouncementSeen');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const { recordAudit } = require('../services/audit');
const { checkInput, stateOf, isoOf } = require('../services/announcements');

const router = express.Router();
router.use(auth, requireRole('admin', 'owner'));

const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (e) { console.error(e); fail(res, 500, 'เกิดข้อผิดพลาดของระบบ'); }
};
const audit = (req, action, a, extra = '') => recordAudit({ actor: req.authUser, action, target: { _id: a._id }, reason: `${a.title}${extra ? ` · ${extra}` : ''}` });

const dto = (a, seenCount = 0) => ({
  announcement_id: a._id,
  title: a.title,
  body: a.body,
  level: a.level,
  link_url: a.linkUrl || '',
  link_label: a.linkLabel || '',
  start_date: isoOf(a.startAt),
  end_date: a.endAt ? isoOf(a.endAt) : '',
  show_on_login: !!a.showOnLogin,
  status: a.status,
  state: stateOf(a),
  published_at: a.publishedAt,
  updated_at: a.updatedAt,
  seen_count: seenCount,
});

const FIELD_TH = { title: 'หัวข้อ', body: 'เนื้อหา', level: 'ระดับ', linkUrl: 'ลิงก์', linkLabel: 'ข้อความลิงก์', startAt: 'วันเริ่ม', endAt: 'วันสิ้นสุด', showOnLogin: 'หน้าเข้าสู่ระบบ' };
const same = (x, y) => (x instanceof Date || y instanceof Date ? String(x && new Date(x).getTime()) === String(y && new Date(y).getTime()) : x === y);

router.param('id', (req, res, next, id) => (mongoose.isValidObjectId(id) ? next() : fail(res, 404, 'ไม่พบประกาศ')));
const findOr404 = async (req, res) => {
  const a = await Announcement.findById(req.params.id);
  if (!a) fail(res, 404, 'ไม่พบประกาศ');
  return a;
};

router.get('/', wrap(async (req, res) => {
  const rows = await Announcement.find({}).sort({ updatedAt: -1 }).limit(200).lean();
  const counts = rows.length
    ? await AnnouncementSeen.aggregate([{ $match: { announcement: { $in: rows.map((r) => r._id) } } }, { $group: { _id: '$announcement', n: { $sum: 1 } } }])
    : [];
  const cm = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({ success: true, data: rows.map((r) => dto(r, cm.get(String(r._id)) || 0)) });
}));

// สร้าง: publish = true → เผยแพร่ทันที / ไม่ส่ง = บันทึกร่าง
router.post('/', wrap(async (req, res) => {
  const v = checkInput(req.body || {});
  if (v.error) return fail(res, 400, v.error, { field: v.field });
  const publish = req.body.publish === true;
  const a = new Announcement({ ...v.value, status: publish ? 'published' : 'draft', publishedAt: publish ? new Date() : null, createdBy: req.userId, updatedBy: req.userId });
  await audit(req, 'announcement_create', a, publish ? 'เผยแพร่ทันที' : 'บันทึกร่าง');
  await a.save();
  res.status(201).json({ success: true, message: publish ? 'เผยแพร่ประกาศแล้ว' : 'บันทึกร่างแล้ว', data: dto(a) });
}));

router.put('/:id', wrap(async (req, res) => {
  const a = await findOr404(req, res);
  if (!a) return undefined;
  const v = checkInput(req.body || {});
  if (v.error) return fail(res, 400, v.error, { field: v.field });
  const changed = Object.keys(v.value).filter((k) => !same(a[k] instanceof Date ? a[k] : a[k] === undefined ? null : a[k], v.value[k]));
  if (!changed.length) return res.json({ success: true, message: 'ไม่มีการเปลี่ยนแปลง', data: dto(a) });
  await audit(req, 'announcement_update', a, `แก้${changed.map((k) => FIELD_TH[k] || k).join(', ')}`);
  Object.assign(a, v.value, { updatedBy: req.userId });
  await a.save();
  res.json({ success: true, message: 'บันทึกการแก้ไขแล้ว', data: dto(a) });
}));

router.post('/:id/publish', wrap(async (req, res) => {
  const a = await findOr404(req, res);
  if (!a) return undefined;
  if (a.status === 'published') return fail(res, 409, 'ประกาศนี้เผยแพร่อยู่แล้ว');
  await audit(req, 'announcement_publish', a);
  a.status = 'published';
  a.publishedAt = new Date();
  a.updatedBy = req.userId;
  await a.save();
  res.json({ success: true, message: 'เผยแพร่ประกาศแล้ว', data: dto(a) });
}));

router.post('/:id/unpublish', wrap(async (req, res) => {
  const a = await findOr404(req, res);
  if (!a) return undefined;
  if (a.status !== 'published') return fail(res, 409, 'ประกาศนี้ไม่ได้เผยแพร่อยู่');
  await audit(req, 'announcement_unpublish', a);
  a.status = 'unpublished';
  a.updatedBy = req.userId;
  await a.save();
  res.json({ success: true, message: 'ยกเลิกเผยแพร่แล้ว', data: dto(a) });
}));

router.delete('/:id', wrap(async (req, res) => {
  const a = await findOr404(req, res);
  if (!a) return undefined;
  await audit(req, 'announcement_delete', a);
  await AnnouncementSeen.deleteMany({ announcement: a._id });
  await Announcement.deleteOne({ _id: a._id });
  res.json({ success: true, message: 'ลบประกาศแล้ว' });
}));

module.exports = router;

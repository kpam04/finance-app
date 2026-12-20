// ประกาศฝั่งผู้ใช้: ดูประกาศที่แสดงอยู่ + บันทึกว่าเห็นแล้ว / หน้าเข้าสู่ระบบ (ไม่ต้องเข้าสู่ระบบ)
const express = require('express');
const mongoose = require('mongoose');
const AnnouncementSeen = require('../models/AnnouncementSeen');
const auth = require('../middleware/auth');
const { activeList, publicDto } = require('../services/announcements');

const router = express.Router();
const fail = (res, status, message) => res.status(status).json({ success: false, message });

// หน้าเข้าสู่ระบบ: เฉพาะประกาศที่ติ๊ก "แสดงที่หน้าเข้าสู่ระบบ" (ไม่ต้องเข้าสู่ระบบ)
router.get('/login', async (req, res) => {
  try {
    const list = await activeList({ loginOnly: true });
    res.json({ success: true, data: list.slice(0, 3).map(publicDto) });
  } catch (e) {
    console.error(e); fail(res, 500, 'เกิดข้อผิดพลาดของระบบ');
  }
});

// ประกาศที่แสดงอยู่ + ผู้ใช้คนนี้เห็นแล้วหรือยัง (ป๊อปอัพแสดงเฉพาะที่ยังไม่เห็น / กระดิ่งแสดงทั้งหมด)
router.get('/', auth, async (req, res) => {
  try {
    const list = await activeList();
    const seen = list.length
      ? await AnnouncementSeen.find({ user: req.userId, announcement: { $in: list.map((a) => a._id) } }).select('announcement').lean()
      : [];
    const seenSet = new Set(seen.map((s) => String(s.announcement)));
    res.json({ success: true, data: list.map((a) => ({ ...publicDto(a), seen: seenSet.has(String(a._id)) })) });
  } catch (e) {
    console.error(e); fail(res, 500, 'เกิดข้อผิดพลาดของระบบ');
  }
});

// บันทึกว่าเห็นแล้ว { ids: [...] }
router.post('/seen', auth, async (req, res) => {
  try {
    const ids = Array.isArray(req.body && req.body.ids) ? req.body.ids.filter((id) => mongoose.isValidObjectId(id)).slice(0, 20) : [];
    if (!ids.length) return fail(res, 400, 'ไม่มีประกาศ');
    await AnnouncementSeen.bulkWrite(ids.map((id) => ({
      updateOne: { filter: { user: req.userId, announcement: id }, update: { $setOnInsert: { user: req.userId, announcement: id, seenAt: new Date() } }, upsert: true },
    })), { ordered: false });
    res.json({ success: true });
  } catch (e) {
    console.error(e); fail(res, 500, 'เกิดข้อผิดพลาดของระบบ');
  }
});

module.exports = router;

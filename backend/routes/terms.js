const express = require('express');
const mongoose = require('mongoose');
const auth = require('../middleware/auth');
const UserTerm = require('../models/UserTerm');
const Category = require('../models/Category');
const { listTerms, MAX_TERMS } = require('../services/terms');

// คำที่ระบบจำได้ (หน้าโปรไฟล์): ดู / ลบ — ผู้ใช้เห็นเฉพาะของตัวเอง
const router = express.Router();
router.use(auth);

router.get('/', async (req, res) => {
  try {
    const rows = await listTerms(req.userId);
    const cats = await Category.find({ _id: { $in: rows.map((r) => r.category) } }).select('name color').lean();
    const cm = new Map(cats.map((c) => [String(c._id), c]));
    res.json({
      success: true,
      max: MAX_TERMS,
      data: rows.filter((r) => cm.has(String(r.category))).map((r) => ({ term_id: r._id, term: r.term, type: r.type, category_id: r.category, category_name: cm.get(String(r.category)).name, color: cm.get(String(r.category)).color || '', count: r.count, updated_at: r.updatedAt })),
    });
  } catch (e) {
    console.error('[terms/get]', e.message);
    res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดของระบบ' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: 'ไม่พบคำนี้' });
    const r = await UserTerm.deleteOne({ _id: req.params.id, user: req.userId });
    if (!r.deletedCount) return res.status(404).json({ success: false, message: 'ไม่พบคำนี้' });
    res.json({ success: true, message: 'ลบคำนี้แล้ว' });
  } catch (e) {
    console.error('[terms/delete]', e.message);
    res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดของระบบ' });
  }
});

module.exports = router;

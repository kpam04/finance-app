const mongoose = require('mongoose');

// คำที่ผู้ใช้ใช้เรียกหมวด (เรียนรู้จากตอนที่ผู้ใช้แก้หมวดเอง) เช่น "ค่าวิน" → เดินทาง
// แยกรายคน ไม่แชร์ข้ามผู้ใช้ / ผู้ใช้ดูและลบเองได้ที่หน้าโปรไฟล์ / ลบทั้งหมดเมื่อลบบัญชี
const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  term: { type: String, required: true, maxlength: 40 },
  category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
  type: { type: String, enum: ['income', 'expense'], required: true },
  count: { type: Number, default: 1 }, // แก้เป็นหมวดนี้กี่ครั้ง
}, { timestamps: true });

schema.index({ user: 1, term: 1 }, { unique: true });

module.exports = mongoose.model('UserTerm', schema);

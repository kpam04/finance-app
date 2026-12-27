const mongoose = require('mongoose');

// ทุกครั้งที่ระบบเลือกหมวดให้จาก "คำที่ระบบจำได้" แล้วผู้ใช้กดบันทึกในการ์ดยืนยัน
//  kept = ใช้หมวดที่ระบบเลือก / false = ผู้ใช้เปลี่ยนเป็นหมวดอื่น — ใช้ทำสถิติความแม่นในหน้าสถิติแอดมิน (ไม่เก็บตัวคำ ไม่มีข้อมูลการเงิน) ลบเองเมื่อครบ 1 ปี
const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  kept: { type: Boolean, required: true },
  createdAt: { type: Date, default: Date.now },
});
schema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 365 });
schema.index({ user: 1 });

module.exports = mongoose.model('TermUse', schema);

const mongoose = require('mongoose');

// แบบประโยคที่ผู้ใช้สอนผู้ช่วยแชต (รอบ 3): ระบบไม่เข้าใจ → ผู้ใช้กดเลือกความหมาย → จำ "แบบประโยค → ประเภทคำถาม"
// แบบประโยค = ข้อความที่ตัดช่วงเวลา ชื่อหมวด ชื่อของ ตัวเลข และคำลงท้ายออกแล้ว (เช่น "เปย์ไปเท่าไหร่เดือนนี้" → "เปย์?")
// แยกรายคน ไม่แชร์ข้ามผู้ใช้ ไม่ส่งออกนอกระบบ / ผู้ใช้ดูและลบเองได้ที่หน้าโปรไฟล์ / ลบทั้งหมดเมื่อลบบัญชี
const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  pattern: { type: String, required: true, maxlength: 80 },
  example: { type: String, default: '', maxlength: 120 }, // ประโยคที่ใช้สอน (แสดงในหน้าโปรไฟล์)
  intent: { type: String, required: true },
  uses: { type: Number, default: 0 }, // ใช้ตอบไปแล้วกี่ครั้ง (ไม่นับครั้งที่สอน)
  lastUsedAt: { type: Date, default: Date.now },
}, { timestamps: true });

schema.index({ user: 1, pattern: 1 }, { unique: true });

module.exports = mongoose.model('ChatPhrase', schema);

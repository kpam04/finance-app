const mongoose = require('mongoose');

// ประวัติแชตกับผู้ช่วยการเงิน: เก็บ 30 วันแล้วลบเอง ข้อความผู้ใช้ผ่านตัวปิดเลขบัญชี/เบอร์/เลขบัตรก่อนเก็บ
// แอดมินไม่มีหน้าหรือ API ที่อ่านคอลเลกชันนี้ ลบทั้งหมดเมื่อผู้ใช้ล้างประวัติหรือลบบัญชี
const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  role: { type: String, enum: ['user', 'bot'], required: true },
  text: { type: String, default: '', maxlength: 600 },
  answer: { type: mongoose.Schema.Types.Mixed, default: null }, // คำตอบแบบมีโครงสร้าง (ตัวเลข แถบงบ อันดับ) ให้หน้าเว็บวาด
  intent: { type: String, default: '' },
  source: { type: String, enum: ['', 'rules', 'taught', 'ml', 'ai', 'none'], default: '' }, // ใครเข้าใจคำถาม: กฎ / ผู้ใช้เคยสอน / โมเดล ML / AI / ตอบไม่ได้
  rating: { type: Number, default: 0 }, // 1 ชอบ / -1 ไม่ชอบ / 0 ยังไม่ให้
  event: { type: mongoose.Schema.Types.ObjectId, default: null }, // AiEvent ของคำตอบนี้ (ใช้ส่งคะแนนไปสถิติ)
  ctx: { type: mongoose.Schema.Types.Mixed, default: null }, // สิ่งที่เข้าใจจากคำถามนี้ (ใช้กับคำถามต่อเนื่อง ไม่ส่งออกนอกระบบ)
  createdAt: { type: Date, default: Date.now },
});

schema.index({ user: 1, createdAt: -1 });
schema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30, name: 'chat_ttl_30d' });

module.exports = mongoose.model('ChatMessage', schema);

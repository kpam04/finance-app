const mongoose = require('mongoose');

// ข้อความในคำร้อง: author = user | admin | system (system = เหตุการณ์เปลี่ยนสถานะ คั่นในบทสนทนา)
// images = รูปที่แนบ (data URL ย่อแล้ว ไม่เกิน 3 รูป) ลบอัตโนมัติเมื่อเรื่องปิดครบ 30 วัน
const schema = new mongoose.Schema({
  ticket: { type: mongoose.Schema.Types.ObjectId, ref: 'Ticket', required: true, index: true },
  author: { type: String, enum: ['user', 'admin', 'system'], required: true },
  authorUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  body: { type: String, default: '', maxlength: 1000 },
  images: { type: [String], default: [] },
  event: { from: { type: String, default: '' }, to: { type: String, default: '' } },
}, { timestamps: true });

schema.index({ ticket: 1, createdAt: 1 });

module.exports = mongoose.model('TicketMessage', schema);

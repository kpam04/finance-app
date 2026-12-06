const mongoose = require('mongoose');

// คำร้องจากหน้า "ติดต่อเรา" (1 เรื่อง) ข้อความในเรื่องเก็บแยกใน TicketMessage
//  status: pending รอตรวจสอบ -> in_progress กำลังดำเนินการ -> resolved แก้แล้ว รอผู้ใช้ยืนยัน -> closed ปิด
//  category: หมวดปัญหา (1 เรื่อง = 1 ป้าย) aiCategory = ป้ายแรกที่ AI/กฎให้ (เก็บไว้วัดความแม่นเมื่อแอดมินแก้)
const TYPES = ['problem', 'suggestion', 'other'];
const STATUSES = ['pending', 'in_progress', 'resolved', 'closed'];
const CATEGORIES = ['ai_misread', 'bug', 'ux', 'feature', 'other'];

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: TYPES, required: true },
  subject: { type: String, required: true, maxlength: 100 },
  status: { type: String, enum: STATUSES, default: 'pending', index: true },
  category: { type: String, enum: [...CATEGORIES, null], default: null },
  aiCategory: { type: String, enum: [...CATEGORIES, null], default: null },
  categoryBy: { type: String, enum: ['', 'ai', 'rules', 'admin'], default: '' },
  context: { // ข้อมูลประกอบอัตโนมัติ (เฉพาะแจ้งปัญหา) ไม่มีข้อมูลการเงิน
    page: { type: String, default: '' },
    device: { type: String, default: '' },
    browser: { type: String, default: '' },
  },
  firstReplyAt: { type: Date, default: null },
  resolvedAt: { type: Date, default: null },
  closedAt: { type: Date, default: null },
  closedBy: { type: String, enum: ['', 'user', 'auto', 'admin'], default: '' },
  lastUserMsgAt: { type: Date, default: null },
  lastAdminMsgAt: { type: Date, default: null },
  userSeenAt: { type: Date, default: null },
  adminSeenAt: { type: Date, default: null },
  imagesPurged: { type: Boolean, default: false },
}, { timestamps: true });

schema.index({ status: 1, updatedAt: -1 });

module.exports = mongoose.model('Ticket', schema);
module.exports.TYPES = TYPES;
module.exports.STATUSES = STATUSES;
module.exports.CATEGORIES = CATEGORIES;

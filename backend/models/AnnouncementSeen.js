const mongoose = require('mongoose');

// ผู้ใช้เห็นประกาศแล้ว (ป๊อปอัพจะไม่ขึ้นซ้ำ แม้เปลี่ยนเครื่อง) ลบตามประกาศ/บัญชี
const schema = new mongoose.Schema({
  user:         { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  announcement: { type: mongoose.Schema.Types.ObjectId, ref: 'Announcement', required: true },
  seenAt:       { type: Date, default: Date.now },
});
schema.index({ user: 1, announcement: 1 }, { unique: true });
schema.index({ announcement: 1 });

module.exports = mongoose.model('AnnouncementSeen', schema);

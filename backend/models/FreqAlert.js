const mongoose = require('mongoose');

// ซื้อถี่ผิดปกติ (ระดับ ค): 1 แถว = แจ้งเตือน 1 ครั้งของหมวดหนึ่ง (ช่วง 7 วัน from..to ตามวันไทย)
//  ใช้กันแจ้งซ้ำ (หมวดละไม่เกิน 1 ครั้งใน 7 วัน), สรุปรายการผิดปกติของเดือนในหน้าวางแผน
//  และนับสถิติไว้ใช้ในรายงาน (เตือนกี่ครั้ง / ผู้ใช้กด "ปกติดี" กี่ครั้ง) — กด "ปกติดี" = ไม่เตือนหมวดนั้น 30 วัน
const schema = new mongoose.Schema({
  user:         { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  category:     { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
  from:         { type: String, required: true }, // YYYY-MM-DD
  to:           { type: String, required: true }, // YYYY-MM-DD (วันที่ตรวจพบ)
  count:        { type: Number, required: true }, // จำนวนครั้งใน 7 วัน
  base:         { type: Number, required: true }, // ค่าเฉลี่ยต่อสัปดาห์ของ 8 สัปดาห์ก่อนหน้า
  total:        { type: Number, default: 0 },     // ยอดรวมใน 7 วัน
  dismissed_at: { type: Date, default: null },
}, { timestamps: true });

schema.index({ user: 1, category: 1, createdAt: -1 });
schema.index({ user: 1, to: 1 });

module.exports = mongoose.model('FreqAlert', schema);

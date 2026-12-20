const mongoose = require('mongoose');

// ประกาศจากผู้ดูแลระบบถึงผู้ใช้ทุกคน (แสดงเป็นป๊อปอัพในระบบ + กล่องที่หน้าเข้าสู่ระบบถ้าเลือกไว้)
//  status: draft = ร่าง / published = เผยแพร่ / unpublished = ยกเลิกเผยแพร่
//  ช่วงแสดงผล: startAt ถึง endAt (ไม่มี endAt = แสดงจนกว่าจะยกเลิก) ช่วงวันที่คิดตามเวลาไทย
const schema = new mongoose.Schema({
  title:       { type: String, required: true, maxlength: 80 },
  body:        { type: String, required: true, maxlength: 500 },
  level:       { type: String, enum: ['info', 'important'], default: 'info' },
  linkUrl:     { type: String, default: '' },   // ลิงก์ 1 ลิงก์ (ไม่บังคับ): หน้าในแอป "/transactions" หรือ https://...
  linkLabel:   { type: String, default: '' },
  startAt:     { type: Date, required: true },
  endAt:       { type: Date, default: null },
  showOnLogin: { type: Boolean, default: false },
  status:      { type: String, enum: ['draft', 'published', 'unpublished'], default: 'draft' },
  publishedAt: { type: Date, default: null },
  createdBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  updatedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

schema.index({ status: 1, startAt: 1, endAt: 1 });

module.exports = mongoose.model('Announcement', schema);

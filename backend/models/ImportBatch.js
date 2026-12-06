const mongoose = require('mongoose');

// การนำเข้ารายการ 1 ครั้ง (จากไฟล์ / ข้อมูลที่วาง / ลิงก์ Google Sheets)
// ใช้ยกเลิกทั้งชุดได้ภายใน 24 ชั่วโมง และเก็บตัวเลขไว้ดูความแม่นยำของการเดาคอลัมน์/จัดหมวด (ไม่มีข้อมูลการเงิน)
const schema = new mongoose.Schema({
  user:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  source: { type: String, enum: ['file', 'paste', 'sheet'], default: 'file' },
  mode:   { type: String, enum: ['rows', 'monthly'], default: 'rows' }, // monthly = ตารางสรุปรายเดือน (1 ช่อง = ยอดรวมทั้งเดือน)
  count:         { type: Number, default: 0 },
  income_count:  { type: Number, default: 0 },
  expense_count: { type: Number, default: 0 },
  stats: {
    rows_total:       { type: Number, default: 0 }, // รายการที่อ่านได้จากไฟล์ทั้งหมด
    mapping_changed:  { type: Boolean, default: false }, // ผู้ใช้เปลี่ยนคอลัมน์ที่ระบบเดา
    auto_categorized: { type: Number, default: 0 }, // รายการที่ระบบจัดหมวดได้เอง (ไม่ใช่หมวดสำรอง)
    category_edited:  { type: Number, default: 0 }, // รายการที่ผู้ใช้เปลี่ยนหมวด
    dup_skipped:      { type: Number, default: 0 },
    error_skipped:    { type: Number, default: 0 },
  },
  undone_at: { type: Date, default: null },
}, { timestamps: true });

schema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('ImportBatch', schema);
module.exports.UNDO_MS = 24 * 60 * 60 * 1000;

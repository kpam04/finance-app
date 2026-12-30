const mongoose = require('mongoose');

// บันทึกการเรียก AI แต่ละครั้งแบบ "ไม่เก็บเนื้อหา" (ไม่มีข้อความ/รูป/ยอดเงิน) เพื่อใช้วัดผลในรายงาน:
// อัตราสำเร็จ ความหน่วง และอัตราที่ผู้ใช้ต้องแก้ไขรายการที่ AI สกัดได้ (แยกตามฟิลด์)
const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  kind: { type: String, enum: ['parse-text', 'parse-receipt', 'plan-advice', 'rules-text', 'ticket-classify', 'chat', 'chat-rules', 'chat-ml'], default: 'parse-text' }, // rules-text = ใช้การแยกแบบกฎแทน AI / chat = ผู้ช่วยแชตเรียก AI / chat-rules = แชตที่กฎเข้าใจเอง / chat-ml = โมเดล ML ในเซิร์ฟเวอร์จำแนกคำถาม
  inputSource: { type: String, enum: ['typed', 'voice', 'image', 'plan', 'chat'], default: 'typed' },
  intent: { type: String, default: '' }, // เฉพาะแชต: ประเภทคำถาม (budget, spend, compare, …) ไม่เก็บข้อความ
  model: { type: String, default: '' },
  ok: { type: Boolean, default: true },
  errorCode: { type: String, default: '' },
  errorDetail: { type: String, default: '' }, // สาเหตุละเอียดตอนล้มเหลว: timeout | network | http_<status> | bad_json
  latencyMs: { type: Number, default: 0 },
  ocrMs: { type: Number, default: 0 }, // เฉพาะอ่านใบเสร็จ: เวลาส่วนที่โมเดล OCR อ่านรูป (latencyMs = รวมทั้งหมด)
  docType: { type: String, default: '' }, // receipt | bill | other
  // เฉพาะคำแนะนำจาก AI: ตัวเลขในข้อความที่ตรวจ/ผ่าน (วัดความตรงของ AI กับที่ระบบคำนวณ) จำนวนข้อที่ถูกตัดทิ้ง และคะแนนชอบ/ไม่ชอบ
  numbersChecked: { type: Number, default: 0 },
  numbersOk: { type: Number, default: 0 },
  itemsDropped: { type: Number, default: 0 },
  ratedUp: { type: Number, default: 0 },
  ratedDown: { type: Number, default: 0 },
  engine: { type: String, default: '' }, // ตัวอ่านใบเสร็จที่ได้ผลจริง: typhoon | gemini
  fallbackUsed: { type: Boolean, default: false }, // ต้องสลับไปตัวสำรองหรือไม่
  attemptsLog: [{ _id: false, engine: String, ok: Boolean, ms: Number, code: String }], // ความพยายามแต่ละตัว (ไม่มีเนื้อหา) ใช้วัดความน่าเชื่อถือของบริการ
  totalMismatch: { type: Boolean, default: false }, // ยอดรวมไม่ตรงกับผลรวมรายการสินค้า
  redactions: { type: Number, default: 0 },
  itemsReturned: { type: Number, default: 0 },
  // ผลที่ผู้ใช้ตัดสินใจกับรายการที่ AI สกัด (นับต่อรายการ)
  confirmed: { type: Number, default: 0 },
  skipped: { type: Number, default: 0 },
  cancelled: { type: Number, default: 0 },
  editedAmount: { type: Number, default: 0 },
  editedCategory: { type: Number, default: 0 },
  editedDate: { type: Number, default: 0 },
  editedType: { type: Number, default: 0 },
  editedNote: { type: Number, default: 0 },
  // ผลเทียบ "กฎ vs AI" (ผู้ใช้กดปุ่ม "ให้ AI ช่วยตรวจ" ในหน้ายืนยัน): เทียบกี่ครั้ง ฟิลด์ไหนที่ AI เห็นต่างจากฟอร์ม ผู้ใช้เลือกฝั่งไหน และเวลารวมที่ผู้ใช้รอ
  compared: { type: Number, default: 0 },
  diffAmount: { type: Number, default: 0 },
  diffCategory: { type: Number, default: 0 },
  diffDate: { type: Number, default: 0 },
  diffType: { type: Number, default: 0 },
  diffNote: { type: Number, default: 0 },
  adopted: { type: Number, default: 0 },
  kept: { type: Number, default: 0 },
  clientMsTotal: { type: Number, default: 0 },
  // กรณีผู้ใช้เก็บผลของกฎไว้ แล้วกดยืนยัน: แก้ฟิลด์ไหนจากที่กฎอ่านได้ (ใช้วัดความแม่นของกฎเทียบกับ AI)
  rulesConfirmed: { type: Number, default: 0 },
  rulesEditedAmount: { type: Number, default: 0 },
  rulesEditedCategory: { type: Number, default: 0 },
  rulesEditedDate: { type: Number, default: 0 },
  rulesEditedType: { type: Number, default: 0 },
  rulesEditedNote: { type: Number, default: 0 },
  // ---- เพิ่มรอบ ai-stats (services/aiStats.js) ----
  clientRef: { type: String, default: '' }, // รหัสสุ่มจากหน้าเว็บต่อคำขอ (ใช้จับคู่กรณีหน้าเว็บรอเกินเวลาแล้วใช้กฎแทน)
  timeoutRef: { type: String, default: '' }, // เฉพาะ rules-text ที่เกิดเพราะรอ AI เกินเวลาหรือผู้ใช้ยกเลิกการรอ: clientRef ของคำขอ AI นั้น
  fallbackReason: { type: String, default: '' }, // เฉพาะ rules-text: consent_off | quota | rate | busy | timeout | cancel | empty | policy | unavailable | error
  confirmMsTotal: { type: Number, default: 0 }, // เวลารวมที่ผู้ใช้อยู่ในการ์ดยืนยันก่อนกดยืนยัน (มิลลิวินาที)
  quickConfirms: { type: Number, default: 0 },
  confirmedUnedited: { type: Number, default: 0 }, // ยืนยันโดยไม่แก้ช่องใดเลย // กดยืนยันเร็วกว่า 2 วินาที (อาจไม่ได้ตรวจ)
  editedCategoryCustom: { type: Number, default: 0 }, // แก้หมวดไปเป็นหมวดที่ผู้ใช้สร้างเอง (มักเป็นความชอบ ไม่ใช่ความผิด)
  lateEdits: { type: Number, default: 0 }, // รายการถูกแก้ในหน้ารายการภายใน 7 วันหลังบันทึก
  lateEditedAmount: { type: Number, default: 0 },
  lateEditedCategory: { type: Number, default: 0 },
  lateEditedDate: { type: Number, default: 0 },
  lateEditedNote: { type: Number, default: 0 },
  // เฉพาะอ่านใบเสร็จ: ผลตรวจไขว้ระหว่างกฎ (ข้อความ OCR) กับ LLM
  ruleTotalFound: { type: Boolean, default: false }, // กฎหายอดในข้อความ OCR เจอ
  totalChecked: { type: Boolean, default: false }, // ยอดของ LLM ตรงกับกฎ
  totalConflict: { type: Boolean, default: false }, // ไม่ตรง ระบบใช้ยอดของกฎแทน
  amountFromRules: { type: Boolean, default: false }, // LLM ไม่ให้ยอด ใช้ยอดของกฎ
  dateConflict: { type: Boolean, default: false }, // วันที่ของ LLM ไม่ตรงกับที่พบในข้อความ OCR
  dateFromRules: { type: Boolean, default: false }, // ระบบใช้วันที่ของกฎ
}, { timestamps: true });

schema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 365 }); // เก็บ 1 ปี

module.exports = mongoose.model('AiEvent', schema);

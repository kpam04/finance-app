// จำคำศัพท์ของผู้ใช้: เมื่อผู้ใช้แก้หมวดเอง เก็บคำสั้น ๆ จากบันทึกช่วยจำคู่กับหมวด แล้วใช้เลือกหมวดให้ครั้งต่อไป
// (ช่องเพิ่มรายการ + ผู้ช่วยการเงิน) — ไม่ใช่การฝึกโมเดล เป็นการจับคู่คำแบบรายคน
const UserTerm = require('../models/UserTerm');

const MAX_TERMS = 200;
const STOP = new Set(['ค่า', 'ซื้อ', 'จ่าย', 'รายการ', 'ของ', 'อื่นๆ', 'อื่น ๆ', 'เงิน', 'โอน', 'ปรับยอดให้ตรงกับเงินจริง']);

// คำจากบันทึกช่วยจำ: ตัดตัวเลข/สกุลเงิน/เครื่องหมาย เหลือ 2–20 ตัวอักษร ไม่เกิน 3 คำ ไม่งั้นไม่จำ
function extractTerm(note) {
  let s = String(note || '').toLowerCase();
  s = s.replace(/\d[\d,.]*\s*(บาท|บ\.|฿|thb|baht)?/g, ' ').replace(/(บาท|฿)/g, ' ');
  s = s.replace(/[()[\]{}"'“”.,:;!?/\\|+*=_~#@%^&-]/g, ' ').replace(/\s+/g, ' ').trim();
  const len = Array.from(s).length;
  if (len < 2 || len > 20) return null;
  if (s.split(' ').length > 3) return null;
  if (STOP.has(s)) return null;
  return s;
}

async function learnTerm(userId, note, categoryId, type) {
  if (!['income', 'expense'].includes(type) || !categoryId) return null;
  const term = extractTerm(note);
  if (!term) return null;
  try {
    const exists = await UserTerm.exists({ user: userId, term });
    if (!exists) {
      const n = await UserTerm.countDocuments({ user: userId });
      if (n >= MAX_TERMS) { // เต็มแล้ว: ลบคำที่ไม่ได้ใช้นานที่สุดออก 1 คำ
        const old = await UserTerm.findOne({ user: userId }).sort({ updatedAt: 1 }).select('_id').lean();
        if (old) await UserTerm.deleteOne({ _id: old._id });
      }
    }
    await UserTerm.updateOne({ user: userId, term }, { $set: { category: categoryId, type }, $inc: { count: 1 } }, { upsert: true });
    return term;
  } catch (e) {
    if (e && e.code !== 11000) console.error('[terms]', e.message);
    return null;
  }
}

const listTerms = (userId) => UserTerm.find({ user: userId }).sort({ updatedAt: -1 }).limit(MAX_TERMS).lean();

// หาคำที่ผู้ใช้จำไว้ในข้อความ (คำยาวสุดก่อน) คืน { term, category, type } หรือ null
function matchTerm(text, terms = [], type = null) {
  const t = String(text || '').toLowerCase();
  const hit = terms.filter((x) => (!type || x.type === type) && t.includes(x.term)).sort((a, b) => b.term.length - a.term.length)[0];
  return hit ? { term: hit.term, category: String(hit.category), type: hit.type } : null;
}

module.exports = { extractTerm, learnTerm, listTerms, matchTerm, MAX_TERMS };

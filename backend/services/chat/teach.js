// ให้ผู้ใช้ช่วยสอนแชต (รอบ 3) — ไม่ใช้ AI: จับคู่ "แบบประโยค" ที่ผู้ใช้เคยเลือกความหมายไว้
const ChatPhrase = require('../../models/ChatPhrase');
const { clean, findPeriod, findCategoryInfo, PERIOD_WORDS, KW_END } = require('./understand');

const MAX_PHRASES = 50;
const SIMILAR = 0.75; // ความคล้ายขั้นต่ำ (Dice ของตัวอักษรคู่) ถ้าไม่ตรงกันทุกตัว
// ประเภทที่สอนได้ (ระบบคำนวณคำตอบได้อยู่แล้ว)
const TEACH = [
  ['spend', 'ยอดใช้จ่าย'], ['count', 'นับครั้ง'], ['average', 'ค่าเฉลี่ย'], ['budget', 'งบคงเหลือ'],
  ['balance', 'เงินคงเหลือ'], ['health', 'วิเคราะห์ภาพรวม'], ['risk', 'ความเสี่ยง'],
];
const LABEL = Object.fromEntries(TEACH);
// ชื่อไทยของทุกประเภท (ใช้บอกว่าโมเดล ML เดาว่าหมายถึงอะไร)
const INTENT_TH = { ...LABEL, income: 'รายรับ', compare: 'เทียบกับช่วงก่อน', rank: 'หมวดที่ใช้มากสุด', top_items: 'รายการแพงสุด', buy: 'ซื้อได้ไหม', installment_new: 'ผ่อนได้ไหม', installments: 'รายการผ่อนที่มีอยู่', why: 'ทำไมใช้เยอะ', reduce: 'ควรลดอะไร', help: 'ผู้ช่วยทำอะไรได้' };
const CHOICES = [...TEACH.map(([intent, label]) => ({ intent, label })), { intent: 'none', label: 'ไม่ใช่ทั้งหมด' }];

const QWORD = /เท่า(?:ไหร่|ไร|ใด)|กี่บาท|กี่ตังค์|ยังไง|อย่างไร|ไหม|มั้ย|หรือเปล่า|ป่าว/g;
const FILL = /(?:ไป|แล้ว|ทั้งหมด|รวม|ของ|ฉัน|เรา|ผม|หนู|หน่อย|ครับ|ค่ะ|คะ|นะ|จ้า|จ้ะ|ที|ด้วย|บ้าง)/g;

// ตัดส่วนที่เปลี่ยนได้ออก เหลือ "แบบประโยค"
function patternOf(text, cats = [], terms = []) {
  let t = clean(text);
  t = t.replace(PERIOD_WORDS, ' ');
  const ci = findCategoryInfo(t, cats, terms);
  if (ci) t = t.split((ci.term || ci.name).toLowerCase()).join(' ');
  // ชื่อของที่ตามหลังคำกริยา (ค่าชานม / กินกาแฟ) — ไม่ใช้คำแรกของประโยค เพราะมักเป็นคำที่ผู้ใช้สอน (เช่น "เปย์")
  t = t.replace(/\d[\d,.]*/g, ' ').replace(QWORD, ' ? '); // คำถามก่อน จะได้ไม่ถูกตัดไปพร้อมชื่อของ
  t = t.replace(new RegExp(`(?:ค่า|ซื้อ|กิน|ดื่ม|สั่ง|เติม)[ก-๙a-z0-9]{2,20}?${KW_END}`, 'g'), ' ').replace(/(?:ค่า|ซื้อ)(?=\s|\?|$)/g, ' ');
  t = t.replace(FILL, ' ').replace(/\s+/g, '').replace(/\?+/g, '?');
  return Array.from(t).slice(0, 80).join('');
}

const bigrams = (s) => { const a = Array.from(s); const out = []; for (let i = 0; i < a.length - 1; i += 1) out.push(a[i] + a[i + 1]); return out; };
function dice(a, b) {
  if (a === b) return 1;
  const x = bigrams(a); const y = bigrams(b);
  if (!x.length || !y.length) return 0;
  const m = new Map(); x.forEach((g) => m.set(g, (m.get(g) || 0) + 1));
  let hit = 0; y.forEach((g) => { const n = m.get(g) || 0; if (n) { hit += 1; m.set(g, n - 1); } });
  return (2 * hit) / (x.length + y.length);
}

// ประโยคใหม่ตรงกับแบบที่เคยสอนไหม (แบบประโยคต้องมีเนื้อหาอย่างน้อย 2 ตัวอักษร ไม่งั้นกว้างเกินไป)
async function findPhrase(userId, text, cats, terms) {
  const p = patternOf(text, cats, terms);
  if (Array.from(p.replace(/\?/g, '')).length < 2) return null;
  const rows = await ChatPhrase.find({ user: userId }).select('pattern intent example').lean();
  let best = null; let score = 0;
  for (const r of rows) { const s = dice(p, r.pattern); if (s > score) { score = s; best = r; } }
  return best && score >= SIMILAR ? { ...best, score } : null;
}

// สร้างคำสั่งจากประเภทที่เลือก + ช่วงเวลา/หมวด/ของในประโยค
function specFromIntent(intent, text, cats, terms, now = Date.now()) {
  const t = clean(text);
  const ci = findCategoryInfo(t, cats, terms);
  // ของที่ถาม: เฉพาะที่ตามหลังคำกริยา (ค่าชานม / กินกาแฟ) — ไม่ใช้คำแรกของประโยค เพราะมักเป็นคำที่ผู้ใช้สอน (เช่น "เปย์")
  const vm = ci ? null : new RegExp(`(?:ค่า|ซื้อ|กิน|ดื่ม|สั่ง|เติม)([ก-๙a-z0-9]{2,20}?)${KW_END}`).exec(t.replace(QWORD, ' ? '));
  const item = vm && !/^(ใช้จ่าย|ใช้|จ่าย|ทั้งหมด|รวม|อะไร|ไหน)$/.test(vm[1]) ? vm[1] : null;
  const spec = { intent, category: ci ? ci.name : null, period: findPeriod(t, now) || 'this_month' };
  if (item && ['spend', 'count', 'average'].includes(intent)) spec.keyword = item;
  if (intent === 'compare') spec.period = { last_month: 'this_month', last_week: 'this_week', yesterday: 'today' }[spec.period] || spec.period; // "เทียบเดือนที่แล้ว" = เดือนนี้เทียบเดือนก่อน
  if (intent === 'help') spec.help = /บันทึก|จด|เพิ่มรายการ|ลงรายการ/.test(t) ? 'record' : 'all';
  if (intent === 'average') {
    spec.per = /วันละ|ต่อวัน/.test(t) ? 'day' : /(สัปดาห์|อาทิตย์)ละ/.test(t) ? 'week' : /เดือนละ|ต่อเดือน/.test(t) ? 'month' : null;
    if (/รายรับ|รายได้|เงินเข้า/.test(t)) spec.flow = 'income';
  }
  return spec;
}

async function learn(userId, text, intent, cats, terms) {
  const pattern = patternOf(text, cats, terms);
  if (Array.from(pattern.replace(/\?/g, '')).length < 2) return null; // สั้นเกินไป จำแล้วจะไปจับคำถามอื่นผิด
  const doc = await ChatPhrase.findOneAndUpdate(
    { user: userId, pattern },
    { $set: { intent, example: Array.from(String(text)).slice(0, 120).join(''), lastUsedAt: new Date() } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  ).lean();
  const n = await ChatPhrase.countDocuments({ user: userId });
  if (n > MAX_PHRASES) {
    const old = await ChatPhrase.find({ user: userId }).sort({ lastUsedAt: 1 }).limit(n - MAX_PHRASES).select('_id').lean();
    await ChatPhrase.deleteMany({ _id: { $in: old.map((o) => o._id) } });
  }
  return doc;
}

module.exports = { TEACH, LABEL, INTENT_TH, CHOICES, MAX_PHRASES, patternOf, dice, findPhrase, specFromIntent, learn };

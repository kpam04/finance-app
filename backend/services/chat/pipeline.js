// ขั้นทำความเข้าใจคำถามแบบไม่ใช้ AI (ใช้ร่วมกันระหว่าง routes/chat.js และสคริปต์ชุดทดสอบ)
//  1) คำตอบของคำถามที่ระบบถามกลับ (เช่น ราคา) 2) กฎจับคำ 3) คำถามต่อเนื่อง — ไม่เข้าใจคืน null (ให้ AI ช่วยต่อ)
const { understandByRules, understandFollowUp, isFollowUp, clean } = require('./understand');
const { readPurchase } = require('./afford');
const { detectRecord } = require('./record');

function understandLocal(text, { cats = [], terms = [], ctx = null, now = Date.now() } = {}) {
  const rec = detectRecord(text); // คำสั่งบันทึกรายการ: ตอบเองทันที ไม่ส่งให้ AI
  if (rec) return rec;
  let spec = ctx && ctx.awaiting ? understandFollowUp(text, ctx, cats, now, terms, readPurchase) : null;
  if (!spec) spec = understandByRules(text, cats, now, terms);
  // "แล้วถ้าผ่อนล่ะ" / "ซื้อเงินสดได้ไหม" ต่อจากของชิ้นเดิม: ใช้ราคาเดิม
  if (spec && ['buy', 'installment_new'].includes(spec.intent) && ctx && ctx.purchase && ctx.purchase.price && isFollowUp(clean(text))) {
    const q = readPurchase(text);
    if (!q.price) spec = { ...spec, purchase: { ...ctx.purchase, months: q.months || (spec.intent === 'installment_new' ? ctx.purchase.months : null), total: spec.intent === 'buy' ? null : ctx.purchase.total } };
  }
  if (!spec) spec = understandFollowUp(text, ctx, cats, now, terms, readPurchase);
  if (spec && ['buy', 'installment_new'].includes(spec.intent) && !spec.purchase) spec = { ...spec, purchase: readPurchase(text) };
  return spec;
}

// ctx สำหรับคำถามถัดไป (จำไว้ 10 นาทีในข้อความตอบ)
const nextCtxOf = (spec) => (spec && !['record', 'period_unsupported', 'help', 'health', 'risk'].includes(spec.intent) ? { intent: spec.intent, category: spec.category || null, keyword: spec.keyword || null, period: spec.period || 'this_month', purchase: spec.purchase || null, awaiting: ['buy', 'installment_new'].includes(spec.intent) && !(spec.purchase && spec.purchase.price) ? 'price' : null } : null);

module.exports = { understandLocal, nextCtxOf };

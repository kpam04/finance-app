const express = require('express');
const mongoose = require('mongoose');
const { rateLimit } = require('express-rate-limit');
const auth = require('../middleware/auth');
const User = require('../models/User');
const Category = require('../models/Category');
const ChatMessage = require('../models/ChatMessage');
const AiEvent = require('../models/AiEvent');
const { logEvent } = require('../services/aiStats');
const { aiConfig, AiError, intEnv } = require('../services/ai/aiClient');
const { checkAndBump, chatDailyLimit, usedToday, globalAllow } = require('../services/ai/quota');
const { redactSensitive } = require('../services/ai/redact');
const { policyAccepted } = require('../utils/policy');
const { understandByAi, findKeyword, clean } = require('../services/chat/understand');
const { readPurchase } = require('../services/chat/afford');
const { understandLocal, nextCtxOf } = require('../services/chat/pipeline');
const { listTerms } = require('../services/terms');
const CTX_MS = 10 * 60 * 1000; // จำคำถามก่อนหน้าได้ 10 นาที
const { buildAnswer, suggestionsFor } = require('../services/chat/answer');
const ChatPhrase = require('../models/ChatPhrase');
const { CHOICES, LABEL, INTENT_TH, TEACH, MAX_PHRASES, findPhrase, specFromIntent, learn, patternOf } = require('../services/chat/teach');
const ml = require('../services/chat/ml');

// ผู้ช่วยการเงิน (แชต): กฎจับคำก่อน → ไม่เข้าใจจึงให้ AI แปลงคำถามเป็นคำสั่ง → ระบบคำนวณตัวเลขเองจากฐานข้อมูล
// ส่งออกไปภายนอกแค่คำถาม (ปิดข้อมูลแล้ว) + ชื่อหมวด ไม่ส่งตัวเลขหรือรายการ / โควตานับเฉพาะครั้งที่เรียก AI
const router = express.Router();
router.use(auth);
router.use((req, res, next) => { if (req.body === undefined) req.body = {}; next(); });

const fail = (res, status, message, code) => res.status(status).json({ success: false, message, ...(code ? { code } : {}) });
const MAX_LEN = 300;
const HISTORY = 40;
const perMinute = rateLimit({
  windowMs: 60 * 1000,
  limit: () => intEnv(process.env.CHAT_USER_PER_MIN, 12),
  keyGenerator: (req) => `chat:${req.userId}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => fail(res, 429, 'ถามถี่เกินไปค่ะ รอสักครู่แล้วลองใหม่นะคะ', 'CHAT_RATE'),
});

const loadCategories = (userId) => Category.find({ $or: [{ user: null }, { user: userId }], hidden: { $ne: true } }).select('name type').lean();
const dto = (m) => ({ message_id: m._id, role: m.role, text: m.text, answer: m.answer || null, intent: m.intent || '', source: m.source || '', rating: m.rating || 0, created_at: m.createdAt });
async function quotaLeft(userId) {
  const limit = chatDailyLimit();
  return { left: Math.max(0, limit - (await usedToday(userId, new Date(), 'chats'))), limit };
}

router.get('/', async (req, res) => {
  try {
    const [rows, cats, q] = await Promise.all([
      ChatMessage.find({ user: req.userId }).sort({ createdAt: -1, _id: -1 }).limit(HISTORY).lean(),
      loadCategories(req.userId),
      quotaLeft(req.userId),
    ]);
    res.json({ success: true, data: { messages: rows.reverse().map(dto), suggestions: await suggestionsFor(req.userId, cats), quota_left: q.left, quota_limit: q.limit } });
  } catch (e) {
    console.error('[chat/get]', e.message);
    fail(res, 500, 'เกิดข้อผิดพลาดของระบบ');
  }
});

// ให้ AI แปลงคำถามที่กฎไม่เข้าใจ (ใช้เมื่อผู้ใช้กด "ไม่ใช่ทั้งหมด" และเปิด AI ในแชตไว้)
async function aiUnderstand(userId, safe, cats) {
  const out = { spec: null, source: '', model: '', aiOk: null, errorCode: '', errorDetail: '', notice: '' };
  if (process.env.CHAT_AI_ENABLED === 'false') { out.notice = 'off'; return out; } // ปิด AI เฉพาะแชต (ใช้แค่กฎ)
  const cfg = aiConfig();
  const user = await User.findById(userId).select('policyVersion').lean();
  if (!cfg.configured || !policyAccepted(user)) { out.notice = 'unavailable'; return out; }
  const quota = await checkAndBump(userId, new Date(), { field: 'chats', limit: chatDailyLimit() });
  if (!quota.ok) { out.notice = 'quota'; out.errorCode = 'QUOTA'; return out; }
  if (!globalAllow()) { out.notice = 'busy'; out.errorCode = 'BUSY_LOCAL'; return out; }
  try {
    const r = await understandByAi(safe, cats, { timeoutMs: intEnv(process.env.CHAT_AI_TIMEOUT_MS, 15000) });
    out.spec = r.spec;
    // AI ไม่ได้ระบุหมวด แต่คำถามพูดถึงของบางอย่าง (เช่น "ซื้อกาแฟไปกี่บาท") ค้นจากบันทึกช่วยจำแทนการตอบยอดรวม
    if (out.spec && out.spec.intent === 'spend' && !out.spec.category) { const kw = findKeyword(clean(safe)); if (kw) out.spec.keyword = kw; }
    out.model = r.model; out.source = 'ai'; out.aiOk = true;
  } catch (e) {
    out.aiOk = false;
    out.errorCode = e instanceof AiError ? e.code : 'UNAVAILABLE';
    out.errorDetail = (e && e.detail) || '';
    out.notice = 'busy';
  }
  return out;
}
const failReply = (notice) => (notice === 'quota' ? { text: 'วันนี้ใช้ AI ครบแล้วค่ะ พรุ่งนี้ถามได้ใหม่นะคะ ระหว่างนี้ลองถามคำถามด้านล่างได้เลยค่ะ', answer: { kind: 'text', notice: 'quota' } }
  // แยกข้อความตามสาเหตุ (BUG-13): ไม่เข้าใจ (ปิด AI ในแชต) / ใช้ AI ไม่ได้ / AI ช้าหรือขัดข้อง
  : notice === 'off' ? { text: 'ขอบคุณค่ะ เรื่องนี้ผู้ช่วยยังตอบไม่ได้ ลองถามแบบด้านล่าง เช่น "งบอาหารเหลือเท่าไหร่" หรือ "เดือนนี้ใช้ค่าอาหารไปเท่าไหร่"', answer: { kind: 'text', notice: 'unknown' } }
    : notice === 'unavailable' ? { text: 'ขอบคุณค่ะ เรื่องนี้ผู้ช่วยยังตอบไม่ได้ และตอนนี้ยังใช้ AI ช่วยไม่ได้ ลองถามแบบด้านล่างได้เลย', answer: { kind: 'text', notice: 'busy' } }
      : { text: 'ระบบ AI ตอบช้าหรือขัดข้องชั่วคราวค่ะ ลองใหม่อีกครั้ง หรือถามแบบด้านล่างได้เลย', answer: { kind: 'text', notice: 'busy' } });
const askReply = () => ({ text: 'ยังไม่เข้าใจคำถามนี้ค่ะ หมายถึงเรื่องไหนคะ?', answer: { kind: 'text', choices: CHOICES, note: 'เลือกแล้วระบบจะตอบ และจำไว้ใช้ครั้งหน้า (เฉพาะบัญชีคุณ)' } });

router.post('/', perMinute, async (req, res) => {
  const started = Date.now();
  try {
    const raw = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    if (!raw) return fail(res, 400, 'กรุณาพิมพ์คำถาม');
    if (Array.from(raw).length > MAX_LEN) return fail(res, 400, `คำถามยาวได้ไม่เกิน ${MAX_LEN} ตัวอักษร`);
    const safe = redactSensitive(raw).text; // เก็บและส่งต่อเฉพาะข้อความที่ปิดข้อมูลแล้ว
    const [cats, terms, last] = await Promise.all([
      loadCategories(req.userId),
      listTerms(req.userId),
      ChatMessage.findOne({ user: req.userId, role: 'bot' }).sort({ createdAt: -1, _id: -1 }).select('ctx createdAt').lean(),
    ]);
    const ctx = last && last.ctx && Date.now() - new Date(last.createdAt).getTime() < CTX_MS ? last.ctx : null;

    let spec = understandLocal(safe, { cats, terms, ctx });
    let source = spec ? 'rules' : '';
    let model = '';
    let aiOk = null;
    let errorCode = '';
    let errorDetail = '';
    let notice = ''; // quota | busy

    // ผู้ใช้เคยสอนประโยคแบบนี้ไว้ (รอบ 3) — ไม่ใช้ AI
    let taught = null;
    if (!spec) {
      taught = await findPhrase(req.userId, safe, cats, terms);
      if (taught) {
        spec = specFromIntent(taught.intent, safe, cats, terms);
        source = 'taught';
        ChatPhrase.updateOne({ _id: taught._id }, { $inc: { uses: 1 }, $set: { lastUsedAt: new Date() } }).catch(() => {});
      }
    }
    // โมเดล ML จำแนกประเภทคำถาม (เทรนจากชุดข้อมูลที่เขียนเอง รันในเซิร์ฟเวอร์) — ตอบเมื่อมั่นใจ ≥ เกณฑ์
    let guess = null;
    if (!spec) {
      guess = ml.classify(safe);
      if (guess) { spec = specFromIntent(guess.intent, safe, cats, terms); source = 'ml'; }
    }
    // ยังไม่เข้าใจ: ถามกลับให้เลือกความหมายก่อน (ไม่ส่งให้ AI ทันที) — "ไม่ใช่ทั้งหมด" ค่อยให้ AI ช่วย ถ้าเปิดไว้
    if (!spec) notice = 'ask';

    // ข้อมูลการซื้อ (ราคา งวด ชื่อของ) ใช้ทั้งคำตอบและจำไว้ถามต่อ (กรณี AI เข้าใจคำถาม)
    if (spec && ['buy', 'installment_new'].includes(spec.intent) && !spec.purchase) spec = { ...spec, purchase: readPurchase(safe) };
    let reply;
    if (spec) reply = await buildAnswer(req.userId, { ...spec, text: safe }, cats);
    else reply = notice === 'ask' ? askReply() : failReply(notice);
    if (guess && reply.answer) reply.answer.taught = { kind: 'ml', text: `ระบบเดาว่าหมายถึง: ${INTENT_TH[guess.intent] || guess.intent} (มั่นใจ ${Math.round(guess.p * 100)}%)`, undo: true };
    if (taught && reply.answer) reply.answer.taught = { text: `เข้าใจจากที่คุณเคยสอน: "${Array.from(taught.example || '').slice(0, 30).join('')}" = ${LABEL[taught.intent] || taught.intent}`, undo: true };
    if (spec && spec.term && reply && reply.answer) reply.answer.note = [`"${spec.term}" → ${spec.category} (คำที่คุณเคยแก้ไว้)`, reply.answer.note].filter(Boolean).join(' · ');
    let nextCtx = nextCtxOf(spec);
    if (notice === 'ask') nextCtx = { teach: safe }; // ข้อความที่รอให้ผู้ใช้เลือกความหมาย (เก็บฝั่งเซิร์ฟเวอร์ ไม่รับจากหน้าเว็บ)
    if (taught) nextCtx = { ...(nextCtx || {}), taught_text: safe };
    if (guess) nextCtx = { ...(nextCtx || {}), guess_text: safe };

    // สถิติ (ไม่เก็บเนื้อหา): ใครเข้าใจคำถาม ประเภทคำถาม สำเร็จไหม เวลาที่ใช้
    let event = null;
    if (source === 'ai' || aiOk === false || errorCode) {
      event = await logEvent({ user: req.userId, kind: 'chat', inputSource: 'chat', model, ok: aiOk === true, errorCode, errorDetail, latencyMs: Date.now() - started, intent: spec ? spec.intent : '' });
    } else if (source === 'ml') {
      event = await logEvent({ user: req.userId, kind: 'chat-ml', inputSource: 'chat', model: 'ml', ok: true, latencyMs: Date.now() - started, intent: spec.intent });
    } else if (source === 'rules' || source === 'taught') {
      event = await logEvent({ user: req.userId, kind: 'chat-rules', inputSource: 'chat', ok: true, latencyMs: Date.now() - started, intent: spec.intent });
    }

    const [um, bm] = await ChatMessage.create([
      { user: req.userId, role: 'user', text: Array.from(safe).slice(0, MAX_LEN).join(''), createdAt: new Date(started) },
      { user: req.userId, role: 'bot', text: reply.text, answer: reply.answer, intent: spec ? spec.intent : '', source: source || 'none', event: event ? event._id : null, ctx: nextCtx, createdAt: new Date(Math.max(Date.now(), started + 1)) },
    ]);
    const q = await quotaLeft(req.userId);
    res.json({ success: true, data: { user_message: dto(um), message: dto(bm), suggestions: await suggestionsFor(req.userId, cats), quota_left: q.left, quota_limit: q.limit } });
  } catch (e) {
    console.error('[chat/post]', e.message);
    fail(res, 500, 'เกิดข้อผิดพลาดของระบบ');
  }
});

// ผู้ใช้เลือกความหมายของคำถามที่ระบบไม่เข้าใจ (รอบ 3): ตอบ + จำแบบประโยคไว้ / "ไม่ใช่ทั้งหมด" = ให้ AI ช่วย (ถ้าเปิด) หรือบอกว่ายังตอบไม่ได้
router.post('/:id/teach', perMinute, async (req, res) => {
  const started = Date.now();
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 404, 'ไม่พบข้อความ');
    const intent = String(req.body.intent || '');
    if (intent !== 'none' && !LABEL[intent]) return fail(res, 400, 'ความหมายไม่ถูกต้อง');
    const m = await ChatMessage.findOne({ _id: req.params.id, user: req.userId, role: 'bot' });
    if (!m || !m.ctx || !m.ctx.teach) return fail(res, 404, 'ไม่พบคำถามที่รอเลือกความหมาย');
    if (m.answer && m.answer.chosen) return fail(res, 400, 'เลือกความหมายของคำถามนี้แล้ว');
    const safe = m.ctx.teach;
    const [cats, terms] = await Promise.all([loadCategories(req.userId), listTerms(req.userId)]);
    let reply; let spec = null; let source = 'none'; let event = null;
    if (intent === 'none') {
      const ai = await aiUnderstand(req.userId, safe, cats);
      spec = ai.spec && ai.spec.intent !== 'out_of_scope' ? ai.spec : null;
      if (ai.spec && ['buy', 'installment_new'].includes(ai.spec.intent) && !ai.spec.purchase) ai.spec.purchase = readPurchase(safe);
      reply = ai.spec ? await buildAnswer(req.userId, { ...ai.spec, text: safe }, cats) : failReply(ai.notice);
      if (ai.source === 'ai' || ai.aiOk === false || ai.errorCode) {
        source = ai.source === 'ai' ? 'ai' : 'none';
        event = await logEvent({ user: req.userId, kind: 'chat', inputSource: 'chat', model: ai.model, ok: ai.aiOk === true, errorCode: ai.errorCode, errorDetail: ai.errorDetail, latencyMs: Date.now() - started, intent: ai.spec ? ai.spec.intent : '' });
      }
    } else {
      spec = specFromIntent(intent, safe, cats, terms);
      reply = await buildAnswer(req.userId, { ...spec, text: safe }, cats);
      const saved = await learn(req.userId, safe, intent, cats, terms);
      if (reply.answer) reply.answer.taught = { text: saved ? `จำแล้ว: "${Array.from(safe).slice(0, 30).join('')}" = ${LABEL[intent]}` : 'ประโยคสั้นเกินไป ระบบจึงไม่จำไว้', undo: !!saved };
      source = 'taught';
      event = await logEvent({ user: req.userId, kind: 'chat-rules', inputSource: 'chat', ok: true, latencyMs: Date.now() - started, intent });
    }
    m.answer = { ...(m.answer || {}), chosen: intent };
    m.markModified('answer');
    await m.save();
    const bm = await ChatMessage.create({ user: req.userId, role: 'bot', text: reply.text, answer: reply.answer, intent: spec ? spec.intent : '', source, event: event ? event._id : null, ctx: { ...(nextCtxOf(spec) || {}), ...(source === 'taught' ? { taught_text: safe } : {}) } });
    const q = await quotaLeft(req.userId);
    res.json({ success: true, data: { message: dto(bm), chosen: { message_id: String(m._id), intent }, quota_left: q.left, quota_limit: q.limit } });
  } catch (e) {
    console.error('[chat/teach]', e.message);
    fail(res, 500, 'เกิดข้อผิดพลาดของระบบ');
  }
});

// "ไม่ใช่" ใต้คำตอบที่มาจากที่ผู้ใช้เคยสอน: เลิกจำแบบประโยคนั้น แล้วถามความหมายใหม่
router.post('/:id/unteach', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 404, 'ไม่พบข้อความ');
    const m = await ChatMessage.findOne({ _id: req.params.id, user: req.userId, role: 'bot' });
    const safe = m && m.ctx && (m.ctx.taught_text || m.ctx.guess_text);
    if (!safe || !(m.answer && m.answer.taught)) return fail(res, 404, 'ไม่พบคำตอบนี้');
    if (m.ctx.taught_text) {
      const [cats, terms] = await Promise.all([loadCategories(req.userId), listTerms(req.userId)]);
      await ChatPhrase.deleteOne({ user: req.userId, pattern: patternOf(safe, cats, terms) });
    } else if (m.event) {
      // ML เดาผิด: นับเป็น "ไม่ถูก" ในสถิติ (ใช้วัดความแม่นของโมเดลจากการใช้งานจริง)
      await AiEvent.updateOne({ _id: m.event, user: req.userId }, { $set: { ratedDown: 1, ratedUp: 0 } }).catch(() => {});
    }
    m.answer = { ...m.answer, taught: { ...m.answer.taught, undo: false, undone: true } };
    m.markModified('answer');
    await m.save();
    const r = askReply();
    r.answer.note = m.ctx.taught_text ? 'เลิกจำแบบเดิมแล้ว เลือกความหมายที่ถูกต้องได้เลย' : 'ขอบคุณค่ะ เลือกความหมายที่ถูกต้องได้เลย ระบบจะจำไว้';
    const bm = await ChatMessage.create({ user: req.userId, role: 'bot', text: r.text, answer: r.answer, source: 'none', ctx: { teach: safe } });
    res.json({ success: true, data: { message: dto(bm), undone: String(m._id) } });
  } catch (e) {
    console.error('[chat/unteach]', e.message);
    fail(res, 500, 'เกิดข้อผิดพลาดของระบบ');
  }
});

// คำถามที่ระบบจำได้ (หน้าโปรไฟล์)
router.get('/phrases', async (req, res) => {
  try {
    const rows = await ChatPhrase.find({ user: req.userId }).sort({ lastUsedAt: -1 }).lean();
    res.json({ success: true, max: MAX_PHRASES, choices: TEACH.map(([intent, label]) => ({ intent, label })), data: rows.map((r) => ({ phrase_id: r._id, example: r.example, pattern: r.pattern, intent: r.intent, label: LABEL[r.intent] || r.intent, uses: r.uses, updated_at: r.updatedAt })) });
  } catch (e) {
    console.error('[chat/phrases]', e.message);
    fail(res, 500, 'เกิดข้อผิดพลาดของระบบ');
  }
});
router.delete('/phrases/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 404, 'ไม่พบคำถามนี้');
    const r = await ChatPhrase.deleteOne({ _id: req.params.id, user: req.userId });
    if (!r.deletedCount) return fail(res, 404, 'ไม่พบคำถามนี้');
    res.json({ success: true, message: 'ลบแล้ว' });
  } catch (e) {
    console.error('[chat/phrases/delete]', e.message);
    fail(res, 500, 'เกิดข้อผิดพลาดของระบบ');
  }
});

// ให้คะแนนคำตอบ: 1 ชอบ / -1 ไม่ชอบ / 0 ยกเลิก
router.post('/:id/rate', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 404, 'ไม่พบข้อความ');
    const rating = Number(req.body.rating);
    if (![1, -1, 0].includes(rating)) return fail(res, 400, 'คะแนนไม่ถูกต้อง');
    const m = await ChatMessage.findOne({ _id: req.params.id, user: req.userId, role: 'bot' });
    if (!m) return fail(res, 404, 'ไม่พบข้อความ');
    m.rating = rating;
    await m.save();
    if (m.event) await AiEvent.updateOne({ _id: m.event, user: req.userId }, { $set: { ratedUp: rating === 1 ? 1 : 0, ratedDown: rating === -1 ? 1 : 0 } }).catch(() => {});
    res.json({ success: true });
  } catch (e) {
    console.error('[chat/rate]', e.message);
    fail(res, 500, 'เกิดข้อผิดพลาดของระบบ');
  }
});

router.delete('/', async (req, res) => {
  try {
    await ChatMessage.deleteMany({ user: req.userId });
    res.json({ success: true, message: 'ล้างประวัติแชตแล้ว' });
  } catch (e) {
    console.error('[chat/delete]', e.message);
    fail(res, 500, 'เกิดข้อผิดพลาดของระบบ');
  }
});

module.exports = router;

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

    const chatAiOn = process.env.CHAT_AI_ENABLED !== 'false'; // ปิด AI เฉพาะแชต (ใช้แค่กฎ) ได้ด้วย CHAT_AI_ENABLED=false
    if (!spec && !chatAiOn) notice = 'off';
    if (!spec && chatAiOn) {
      const cfg = aiConfig();
      const user = await User.findById(req.userId).select('policyVersion').lean();
      if (!cfg.configured || !policyAccepted(user)) {
        notice = 'unavailable';
      } else {
        const quota = await checkAndBump(req.userId, new Date(), { field: 'chats', limit: chatDailyLimit() });
        if (!quota.ok) {
          notice = 'quota';
          errorCode = 'QUOTA';
        } else if (!globalAllow()) {
          notice = 'busy';
          errorCode = 'BUSY_LOCAL';
        } else {
          try {
            const r = await understandByAi(safe, cats, { timeoutMs: intEnv(process.env.CHAT_AI_TIMEOUT_MS, 15000) });
            spec = r.spec;
            // AI ไม่ได้ระบุหมวด แต่คำถามพูดถึงของบางอย่าง (เช่น "ซื้อกาแฟไปกี่บาท") ค้นจากบันทึกช่วยจำแทนการตอบยอดรวม
            if (spec && spec.intent === 'spend' && !spec.category) { const kw = findKeyword(clean(safe)); if (kw) spec.keyword = kw; }
            model = r.model;
            source = 'ai';
            aiOk = true;
          } catch (e) {
            aiOk = false;
            errorCode = e instanceof AiError ? e.code : 'UNAVAILABLE';
            errorDetail = (e && e.detail) || '';
            notice = 'busy';
          }
        }
      }
    }

    // ข้อมูลการซื้อ (ราคา งวด ชื่อของ) ใช้ทั้งคำตอบและจำไว้ถามต่อ (กรณี AI เข้าใจคำถาม)
    if (spec && ['buy', 'installment_new'].includes(spec.intent) && !spec.purchase) spec = { ...spec, purchase: readPurchase(safe) };
    let reply;
    if (spec) reply = await buildAnswer(req.userId, { ...spec, text: safe }, cats);
    else if (notice === 'quota') reply = { text: 'วันนี้ใช้ AI ครบแล้วค่ะ พรุ่งนี้ถามได้ใหม่นะคะ ระหว่างนี้ลองถามคำถามด้านล่างได้เลยค่ะ', answer: { kind: 'text', notice: 'quota' } };
    // แยกข้อความตามสาเหตุ (BUG-13): ไม่เข้าใจ (ปิด AI ในแชต) / ใช้ AI ไม่ได้ / AI ช้าหรือขัดข้อง
    else if (notice === 'off') reply = { text: 'ยังไม่เข้าใจคำถามนี้ค่ะ ลองถามแบบด้านล่าง เช่น "งบอาหารเหลือเท่าไหร่" หรือ "เดือนนี้ใช้ค่าอาหารไปเท่าไหร่"', answer: { kind: 'text', notice: 'unknown' } };
    else if (notice === 'unavailable') reply = { text: 'ยังไม่เข้าใจคำถามนี้ และตอนนี้ยังใช้ AI ช่วยไม่ได้ค่ะ ลองถามแบบด้านล่างได้เลย (ผู้ช่วยตอบคำถามพื้นฐานได้โดยไม่ใช้ AI)', answer: { kind: 'text', notice: 'busy' } };
    else reply = { text: 'ระบบ AI ตอบช้าหรือขัดข้องชั่วคราวค่ะ ลองใหม่อีกครั้ง หรือถามแบบด้านล่างได้เลย', answer: { kind: 'text', notice: 'busy' } };
    if (spec && spec.term && reply && reply.answer) reply.answer.note = [`"${spec.term}" → ${spec.category} (คำที่คุณเคยแก้ไว้)`, reply.answer.note].filter(Boolean).join(' · ');
    const nextCtx = nextCtxOf(spec);

    // สถิติ (ไม่เก็บเนื้อหา): ใครเข้าใจคำถาม ประเภทคำถาม สำเร็จไหม เวลาที่ใช้
    let event = null;
    if (source === 'ai' || aiOk === false || errorCode) {
      event = await logEvent({ user: req.userId, kind: 'chat', inputSource: 'chat', model, ok: aiOk === true, errorCode, errorDetail, latencyMs: Date.now() - started, intent: spec ? spec.intent : '' });
    } else if (source === 'rules') {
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

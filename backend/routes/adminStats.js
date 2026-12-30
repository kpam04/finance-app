const express = require('express');
const AiEvent = require('../models/AiEvent');
const Ticket = require('../models/Ticket');
const UserTerm = require('../models/UserTerm');
const ChatPhrase = require('../models/ChatPhrase');
const TermUse = require('../models/TermUse');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const support = require('../services/support');
const { rangeOf, aiSummary, ticketSummary, responderOf, AI_TASKS, TH_OFFSET_MS } = require('../services/adminStats');

// หน้าสถิติ (เจ้าของ + แอดมิน): ตัวเลขรวมทั้งระบบ ไม่มีข้อมูลการเงิน ข้อความ หรือตัวตนของผู้ใช้
const router = express.Router();
router.use(auth, requireRole('admin', 'owner'));

const MAX_ROWS = 50000; // กันหน่วยความจำ (ข้อมูลเก็บ 1 ปี ปริมาณช่วงทดลองใช้ต่ำกว่านี้มาก)
const AI_FIELDS = 'user kind intent inputSource model engine ok errorCode errorDetail latencyMs fallbackUsed confirmed confirmedUnedited editedAmount editedCategory editedDate editedNote editedType ratedUp ratedDown createdAt';
const TICKET_FIELDS = 'user type status category aiCategory categoryBy context firstReplyAt resolvedAt closedAt createdAt';
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(e);
  res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดของระบบ' });
});
const bad = (res, message) => res.status(400).json({ success: false, message });
const inRange = (r) => (r.since ? { createdAt: { $gte: r.since } } : {});

const loadAi = (r) => AiEvent.find(inRange(r)).select(AI_FIELDS).sort({ createdAt: 1 }).limit(MAX_ROWS).lean();
const loadTickets = (r) => Ticket.find(inRange(r)).select(TICKET_FIELDS).sort({ createdAt: 1 }).limit(MAX_ROWS).lean();

// คำที่ระบบเรียนรู้จากการแก้หมวดของผู้ใช้ (ตัวเลขรวม ไม่มีตัวคำ/ตัวตน)
//  learned = คำที่จำอยู่ตอนนี้ทั้งระบบ / learned_new = จำใหม่ในช่วง / used, kept = ครั้งที่ระบบเลือกหมวดจากคำที่จำได้ และผู้ใช้ใช้หมวดนั้น
async function termStats(r) {
  const [learned, users, learnedNew, used, kept, phrases, phraseUsers, phraseUses] = await Promise.all([
    UserTerm.countDocuments({}),
    UserTerm.distinct('user').then((x) => x.length),
    UserTerm.countDocuments(inRange(r)),
    TermUse.countDocuments(inRange(r)),
    TermUse.countDocuments({ ...inRange(r), kept: true }),
    // คำถามที่ผู้ใช้สอนแชต (รอบ 3): นับจำนวนอย่างเดียว ไม่ส่งตัวข้อความ
    ChatPhrase.countDocuments({}),
    ChatPhrase.distinct('user').then((x) => x.length),
    ChatPhrase.aggregate([{ $group: { _id: null, n: { $sum: '$uses' } } }]).then((x) => (x[0] ? x[0].n : 0)),
  ]);
  return { learned, users, learned_new: learnedNew, used, kept, kept_pct: used ? Math.round((kept / used) * 1000) / 10 : null, phrases: { count: phrases, users: phraseUsers, uses: phraseUses } };
}

router.get('/ai', wrap(async (req, res) => {
  const r = rangeOf(req.query.range);
  if (r.error) return bad(res, r.error);
  const [events, tickets, terms] = await Promise.all([loadAi(r), loadTickets(r), termStats(r)]);
  res.json({ success: true, range: r.key, data: { ...aiSummary(events, tickets, { since: r.since }), terms } });
}));

router.get('/tickets', wrap(async (req, res) => {
  const r = rangeOf(req.query.range);
  if (r.error) return bad(res, r.error);
  const tickets = await loadTickets(r);
  res.json({ success: true, range: r.key, data: ticketSummary(tickets, { since: r.since }) });
}));

const csvCell = (v) => {
  let s = String(v === undefined || v === null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
};
const thIso = (d) => new Date(new Date(d).getTime() + TH_OFFSET_MS).toISOString();
const hours = (a, b) => (a && b ? ((new Date(b) - new Date(a)) / 3600000).toFixed(1) : '');
function sendCsv(res, name, thName, lines) {
  const day = thIso(Date.now()).slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}_${day}.csv"; filename*=UTF-8''${encodeURIComponent(`${thName}_${day}.csv`)}`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(`\uFEFF${lines.map((l) => l.map(csvCell).join(',')).join('\r\n')}\r\n`);
}

const TASK_TH = { 'parse-text': 'แปลงข้อความ', 'parse-receipt': 'อ่านใบเสร็จ', 'plan-advice': 'คำแนะนำหน้าวางแผน', 'ticket-classify': 'จำแนกคำร้อง', 'rules-text': 'แปลงข้อความด้วยกฎ', chat: 'ผู้ช่วยแชต (AI)', 'chat-rules': 'ผู้ช่วยแชต (กฎ)', 'chat-ml': 'ผู้ช่วยแชต (ML)' };
const SOURCE_TH = { typed: 'พิมพ์', voice: 'พูด', image: 'รูป', plan: 'หน้าวางแผน', chat: 'แชต' };
const RESP_TH = { typhoon: 'Typhoon', gemini: 'Gemini', rules: 'กฎ', ml: 'ML (ในระบบ)' };

// CSV แท็บ AI: 1 แถวต่อการเรียก 1 ครั้ง (ไม่มีรหัสหรือชื่อผู้ใช้ ไม่มีเนื้อหา)
router.get('/ai/export', wrap(async (req, res) => {
  const r = rangeOf(req.query.range);
  if (r.error) return bad(res, r.error);
  const events = (await loadAi(r)).filter((e) => [...AI_TASKS, 'rules-text', 'chat-rules', 'chat-ml'].includes(e.kind || 'parse-text'));
  const lines = [['วันที่', 'เวลา', 'งาน', 'ช่องทาง', 'ผู้ตอบ', 'สำเร็จ', 'รหัสข้อผิดพลาด', 'เวลาตอบ (วินาที)', 'ใช้ตัวสำรอง', 'ยืนยัน', 'ยืนยันโดยไม่แก้', 'แก้ยอด', 'แก้วันที่', 'แก้หมวด', 'แก้บันทึก', 'ชอบ', 'ไม่ชอบ']];
  for (const e of events) {
    const t = thIso(e.createdAt);
    lines.push([
      t.slice(0, 10), t.slice(11, 16), TASK_TH[e.kind || 'parse-text'] || e.kind, SOURCE_TH[e.inputSource] || e.inputSource || '',
      e.ok ? RESP_TH[responderOf(e)] : '', e.ok ? 'ใช่' : 'ไม่', e.errorDetail ? `${e.errorCode} (${e.errorDetail})` : e.errorCode || '', e.latencyMs ? (e.latencyMs / 1000).toFixed(2) : '',
      e.fallbackUsed ? 'ใช่' : '', e.confirmed || 0, e.confirmedUnedited || 0, e.editedAmount || 0, e.editedDate || 0, e.editedCategory || 0, e.editedNote || 0, e.ratedUp || 0, e.ratedDown || 0,
    ]);
  }
  sendCsv(res, 'ai_stats', 'สถิติAI', lines);
}));

// CSV แท็บคำร้อง: ไม่มีชื่อ อีเมล หัวข้อ หรือข้อความของผู้ใช้
router.get('/tickets/export', wrap(async (req, res) => {
  const r = rangeOf(req.query.range);
  if (r.error) return bad(res, r.error);
  const tickets = await loadTickets(r);
  const BY = { ai: 'AI จำแนก', rules: 'กฎคำสำคัญ', admin: 'แอดมินแก้', '': '' };
  const lines = [['วันที่ส่ง', 'ประเภท', 'หมวดปัญหา', 'ติดป้ายโดย', 'ป้ายเดิมของ AI', 'สถานะ', 'ตอบครั้งแรก (ชม.)', 'แก้เสร็จ (ชม.)', 'หน้า', 'อุปกรณ์']];
  for (const t of tickets) {
    lines.push([
      thIso(t.createdAt).slice(0, 10), support.TYPE_TH[t.type] || t.type, t.category ? support.CATEGORY_TH[t.category] : 'ยังไม่ติดป้าย',
      BY[t.categoryBy || ''] || '', t.aiCategory ? support.CATEGORY_TH[t.aiCategory] : '', support.STATUS_TH[t.status] || t.status,
      hours(t.createdAt, t.firstReplyAt), t.status === 'closed' ? hours(t.createdAt, t.resolvedAt || t.closedAt) : '',
      (t.context && t.context.page) || '', (t.context && t.context.device) || '',
    ]);
  }
  sendCsv(res, 'ticket_stats', 'สถิติคำร้อง', lines);
}));

module.exports = router;

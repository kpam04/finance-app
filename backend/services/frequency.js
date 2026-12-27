// ระดับ ค — ซื้อถี่ผิดปกติ (สถิติล้วน ไม่ใช้ AI เทียบกับข้อมูลของผู้ใช้คนนั้นเอง)
//  นับจำนวนรายจ่ายต่อหมวดใน 7 วันล่าสุด เทียบค่าเฉลี่ยต่อสัปดาห์ของ 8 สัปดาห์ก่อนหน้า
//  ผิดปกติเมื่อ ≥ 2 เท่าของปกติ และมากกว่าปกติอย่างน้อย 3 ครั้ง
//  ไม่ตรวจ: รายการที่สร้างจากรายการประจำ/งวดผ่อน, ยอดรวมทั้งเดือนที่นำเข้า, จ่ายจากเงินออม,
//           หมวดที่มีไม่ถึง 10 รายการใน 90 วัน (รวมหมวดที่จ่ายเป็นก้อน) และผู้ใช้ที่มีข้อมูลไม่ถึง 9 สัปดาห์
//  แจ้งกระดิ่งหมวดละไม่เกิน 1 ครั้งใน 7 วัน / กด "ปกติดี" = ไม่เตือนหมวดนั้น 30 วัน
const DAY = 86400000;
const WEEK_DAYS = 7;
const BASE_WEEKS = 8;
const RATIO = 2;
const MIN_EXTRA = 3;
const MIN_ROWS = 10;
const ROWS_WINDOW = 90;
const MUTE_DAYS = 30;
const REPEAT_DAYS = 7;

const isoAdd = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const isoOf = (d) => new Date(d).toISOString().slice(0, 10);
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;
const counted = (t) => t && t.amount > 0 && !t.recurring && !t.installment && !t.month_total && !t.goal && !(t.goal_used > 0);

// txns: รายจ่าย [{ date, amount, category, recurring?, installment?, month_total?, goal?, goal_used? }]
// คืนรายการหมวดที่ซื้อถี่ผิดปกติ เรียงจากผิดปกติมากไปน้อย
function frequencyHits({ txns = [], firstIso, todayIso, muted = new Set() }) {
  const baseFrom = isoAdd(todayIso, -(WEEK_DAYS * (BASE_WEEKS + 1) - 1)); // 62 วันก่อน
  if (!firstIso || firstIso > baseFrom) return [];
  const from = isoAdd(todayIso, -(WEEK_DAYS - 1));
  const rowsFrom = isoAdd(todayIso, -(ROWS_WINDOW - 1));
  const by = new Map();
  for (const t of txns) {
    if (!counted(t)) continue;
    const iso = isoOf(t.date);
    if (iso > todayIso || iso < rowsFrom) continue;
    const k = String(t.category);
    if (!by.has(k)) by.set(k, { rows: 0, cur: 0, total: 0, base: 0 });
    const s = by.get(k);
    s.rows += 1;
    if (iso >= from) { s.cur += 1; s.total += t.amount; } else if (iso >= baseFrom) s.base += 1;
  }
  const out = [];
  for (const [k, s] of by) {
    if (muted.has(k) || s.rows < MIN_ROWS || s.base === 0) continue;
    const avg = s.base / BASE_WEEKS;
    if (s.cur >= RATIO * avg && s.cur - avg >= MIN_EXTRA) out.push({ category_id: k, count: s.cur, base: round1(avg), total: round2(s.total), from, to: todayIso, ratio: s.cur / avg });
  }
  return out.sort((a, b) => b.ratio - a.ratio).map(({ ratio, ...r }) => r);
}

// "ปกติราว 4 ครั้งต่อสัปดาห์" / ค่าเฉลี่ยไม่ถึง 1 ครั้ง
const baseText = (b) => (b < 1 ? 'ปกติไม่ถึงสัปดาห์ละครั้ง' : `ปกติราว ${Math.round(b)} ครั้งต่อสัปดาห์`);

async function mutedFor(userId, now = Date.now()) {
  const FreqAlert = require('../models/FreqAlert');
  const rows = await FreqAlert.find({ user: userId, dismissed_at: { $gte: new Date(now - MUTE_DAYS * DAY) } }).select('category').lean();
  return new Set(rows.map((r) => String(r.category)));
}

async function hitsFor(userId, todayIso, now = Date.now()) {
  const Transaction = require('../models/Transaction');
  const since = new Date(Date.parse(`${isoAdd(todayIso, -(ROWS_WINDOW - 1))}T00:00:00Z`));
  const [txns, first, muted] = await Promise.all([
    Transaction.find({ user: userId, type: 'expense', date: { $gte: since } }).select('date amount category recurring installment month_total goal goal_used').lean(),
    Transaction.findOne({ user: userId }).sort({ date: 1 }).select('date').lean(),
    mutedFor(userId, now),
  ]);
  return frequencyHits({ txns, firstIso: first ? isoOf(first.date) : null, todayIso, muted });
}

const baht = (n) => `฿${Math.round(n).toLocaleString('th-TH')}`;

// ตรวจแล้วบันทึก + แจ้งกระดิ่ง (เฉพาะหมวดที่ไม่ได้แจ้งใน 7 วันที่ผ่านมา) — categoryId = ตรวจหมวดเดียว (หลังบันทึกรายจ่าย)
async function checkFrequency(userId, { todayIso, categoryId = null, now = Date.now() } = {}) {
  const FreqAlert = require('../models/FreqAlert');
  const Notification = require('../models/Notification');
  const Category = require('../models/Category');
  let hits = await hitsFor(userId, todayIso, now);
  if (categoryId) hits = hits.filter((h) => h.category_id === String(categoryId));
  const created = [];
  for (const h of hits) {
    const recent = await FreqAlert.exists({ user: userId, category: h.category_id, createdAt: { $gte: new Date(now - REPEAT_DAYS * DAY) } });
    if (recent) continue;
    const cat = await Category.findOne({ _id: h.category_id, $or: [{ user: null }, { user: userId }] }).select('name').lean();
    if (!cat) continue;
    const a = await FreqAlert.create({ user: userId, category: h.category_id, from: h.from, to: h.to, count: h.count, base: h.base, total: h.total });
    const message = `ช่วง 7 วันนี้ซื้อหมวด “${cat.name}” ${h.count} ครั้ง ${baseText(h.base)} (รวม ${baht(h.total)})`;
    try {
      await Notification.updateOne({ user: userId, key: `freq:${h.category_id}:${h.to}` }, { $setOnInsert: { user: userId, key: `freq:${h.category_id}:${h.to}`, kind: 'freq', message, isRead: false } }, { upsert: true });
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
    created.push(String(a._id));
  }
  return created;
}

// การแจ้งเตือนซื้อถี่ของเดือน (YYYY-MM) ล่าสุดต่อหมวด สำหรับการ์ดสรุปในหน้าวางแผน
async function alertsOfMonth(userId, monthKey, categories = []) {
  const FreqAlert = require('../models/FreqAlert');
  const rows = await FreqAlert.find({ user: userId, to: { $gte: `${monthKey}-01`, $lte: `${monthKey}-31` } }).sort({ createdAt: -1 }).lean();
  const info = new Map(categories.map((c) => [String(c._id), c]));
  const seen = new Set();
  const out = [];
  for (const r of rows) {
    const k = String(r.category);
    if (seen.has(k) || !info.has(k)) continue;
    seen.add(k);
    out.push({ alert_id: String(r._id), category_id: k, name: info.get(k).name, color: info.get(k).color || '#9ca3af', count: r.count, base: r.base, base_text: baseText(r.base), total: r.total, from: r.from, to: r.to, dismissed: !!r.dismissed_at });
  }
  return out;
}

// กด "ปกติดี": ไม่เตือนหมวดนั้น 30 วัน (เก็บแถวไว้นับสถิติ)
async function dismissAlert(userId, alertId) {
  const FreqAlert = require('../models/FreqAlert');
  const r = await FreqAlert.updateOne({ _id: alertId, user: userId, dismissed_at: null }, { $set: { dismissed_at: new Date() } });
  return r.matchedCount > 0 || !!(await FreqAlert.exists({ _id: alertId, user: userId }));
}

// สรุปสำหรับคำตอบแชต "ทำไมใช้เยอะ" (ไม่บันทึก ไม่แจ้งเตือน)
async function chatFrequency(userId, todayIso, categories = []) {
  const hits = await hitsFor(userId, todayIso);
  const info = new Map(categories.map((c) => [String(c._id), c]));
  return hits.filter((h) => info.has(h.category_id)).slice(0, 2).map((h) => ({ name: info.get(h.category_id).name, count: h.count, base: h.base, base_text: baseText(h.base) }));
}

module.exports = { frequencyHits, checkFrequency, alertsOfMonth, dismissAlert, chatFrequency, hitsFor, baseText, isoAdd, MUTE_DAYS };

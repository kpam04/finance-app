// การ์ด "รายการที่ต่างจากปกติ" ในหน้าวางแผน แท็บภาพรวม (รวมระดับ ก + ค ส่วนระดับ ข หน้าเว็บใช้ analysis.anomalies)
//  ก) รายการเดียวแพงกว่าปกติของเดือนที่ดู (เกณฑ์เดียวกับการ์ดยืนยันตอนบันทึก)
//  ค) ซื้อถี่กว่าปกติ: การแจ้งเตือนที่บันทึกไว้ของเดือนนั้น (เดือนปัจจุบันตรวจใหม่ก่อนทุกครั้ง)
const Transaction = require('../models/Transaction');
const Category = require('../models/Category');
const { statsFor } = require('./unusual');
const { checkFrequency, alertsOfMonth } = require('./frequency');

const MAX_ITEMS = 5;
const round2 = (n) => Math.round(n * 100) / 100;

async function expensiveOfMonth(userId, monthKey, todayIso, info) {
  const stats = await statsFor(userId, todayIso);
  if (!Object.keys(stats).length) return [];
  const [y, m] = monthKey.split('-').map(Number);
  const rows = await Transaction.find({
    user: userId, type: 'expense', goal: null, month_total: { $ne: true }, recurring: null, installment: null,
    date: { $gte: new Date(Date.UTC(y, m - 1, 1)), $lt: new Date(Date.UTC(y, m, 1)) },
  }).select('date amount category note unusual goal_used').lean();
  return rows
    .filter((t) => !(t.goal_used > 0) && stats[String(t.category)] && t.amount >= stats[String(t.category)].threshold && info.has(String(t.category)))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, MAX_ITEMS)
    .map((t) => {
      const c = info.get(String(t.category));
      return {
        transaction_id: String(t._id), date: new Date(t.date).toISOString().slice(0, 10), category_id: String(t.category),
        name: c.name, color: c.color || '#9ca3af', amount: round2(t.amount), median: stats[String(t.category)].median,
        note: Array.from(t.note || '').slice(0, 30).join(''), confirmed: t.unusual === 'warned',
      };
    });
}

async function unusualSummary(userId, { monthKey, isCurrent, todayIso }) {
  const cats = await Category.find({ $or: [{ user: null }, { user: userId }] }).select('name color').lean();
  const info = new Map(cats.map((c) => [String(c._id), c]));
  if (isCurrent) await checkFrequency(userId, { todayIso }).catch((e) => console.error('[freq]', e.message));
  const [expensive, frequent] = await Promise.all([
    expensiveOfMonth(userId, monthKey, todayIso, info),
    alertsOfMonth(userId, monthKey, cats),
  ]);
  return { expensive, frequent };
}

module.exports = { unusualSummary, expensiveOfMonth };

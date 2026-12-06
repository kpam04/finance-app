// ยอดรวมตามประเภท + เงินคงเหลือ (ใช้ร่วมกันระหว่างแดชบอร์ดและการปรับยอดคงเหลือ)
//  เงินคงเหลือ = รายรับ − รายจ่าย − (ออม − ถอน − จ่ายจากเงินออม) + ปรับยอด
//  ปรับยอด (type adjust) = กระทบยอดให้ตรงกับเงินจริง ไม่ใช่รายรับ-รายจ่าย adj_dir: in = เพิ่ม / out = ลด
const mongoose = require('mongoose');
const Transaction = require('../models/Transaction');

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const oid = (id) => (id instanceof mongoose.Types.ObjectId ? id : new mongoose.Types.ObjectId(String(id)));

// ยอดรวมของรายการในช่วง [start, end)
async function totalsFor(userId, start, end) {
  const rows = await Transaction.aggregate([
    { $match: { user: oid(userId), date: { $gte: start, $lt: end } } },
    {
      $group: {
        _id: '$type',
        total: { $sum: '$amount' },
        used: { $sum: { $ifNull: ['$goal_used', 0] } },
        signed: { $sum: { $cond: [{ $eq: ['$adj_dir', 'out'] }, { $multiply: ['$amount', -1] }, '$amount'] } },
      },
    },
  ]);
  const t = { income: 0, expense: 0, saving: 0, withdraw: 0, goal_used: 0, adjust: 0 };
  rows.forEach((r) => {
    if (r._id === 'adjust') t.adjust = r.signed;
    else if (r._id in t) t[r._id] = r.total;
    if (r._id === 'expense') t.goal_used = r.used || 0;
  });
  return t;
}

// ส่วนที่ย้ายไปอยู่ในเป้าหมายสุทธิ (หักจากเงินคงเหลือ)
const savingNet = (t) => t.saving - t.withdraw - t.goal_used;
// เงินที่เปลี่ยนไปในช่วงนั้น
const netOf = (t) => round2(t.income - t.expense - savingNet(t) + t.adjust);

// เงินคงเหลือจากทุกรายการก่อน end (end ไม่รวม)
async function balanceBefore(userId, end) {
  return netOf(await totalsFor(userId, new Date(0), end));
}

// วันนี้ / ต้นเดือนถัดไป ตามเวลาไทย (เงินคงเหลือของเดือนปัจจุบันบนแดชบอร์ดนับถึงสิ้นเดือน)
function thaiToday(now = Date.now()) {
  return new Date(now + 7 * 3600 * 1000).toISOString().slice(0, 10);
}
function nextMonthStart(now = Date.now()) {
  const d = new Date(now + 7 * 3600 * 1000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
}

module.exports = { totalsFor, savingNet, netOf, balanceBefore, thaiToday, nextMonthStart, round2 };

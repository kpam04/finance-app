// นำเข้ารายการจากไฟล์ CSV / Excel / ข้อมูลที่วาง / ลิงก์ Google Sheets
// หน้าเว็บอ่านไฟล์ เดาคอลัมน์ จัดหมวด และตรวจรายการซ้ำเอง เซิร์ฟเวอร์ทำแค่: ให้ข้อมูลประกอบ, ดึงชีต, บันทึกทั้งชุด, ยกเลิกทั้งชุด
const express = require('express');
const mongoose = require('mongoose');
const { rateLimit } = require('express-rate-limit');
const Transaction = require('../models/Transaction');
const Category = require('../models/Category');
const Budget = require('../models/Budget');
const ImportBatch = require('../models/ImportBatch');
const auth = require('../middleware/auth');
const checkBudgetAlert = require('../services/budgetAlert');
const { parseAmount, cleanNote } = require('../utils/inputRules');
const { fetchSheet, SheetError } = require('../services/sheetFetch');
const { bangkokToday } = require('../services/plan/dateUtil');

const MAX_ITEMS = 500;
const CONTEXT_MAX = 5000; // รายการเดิมที่ส่งไปตรวจซ้ำได้สูงสุด
const HISTORY_MAX = 1500; // รายละเอียดที่เคยบันทึก (ใช้จัดหมวดตามที่ผู้ใช้เคยเลือก)
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const router = express.Router();
router.use(auth);

const fail = (res, message, status = 400) => res.status(status).json({ success: false, message });
const isoDate = (s) => {
  if (typeof s !== 'string' || !ISO.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return null;
  const y = d.getUTCFullYear();
  return y >= 2000 && y <= 2100 ? d : null;
};
const undoUntil = (b) => new Date(b.createdAt.getTime() + ImportBatch.UNDO_MS);
const batchDto = (b) => ({ batch_id: b._id, count: b.count, created_at: b.createdAt, undo_until: undoUntil(b) });

// การนำเข้าล่าสุดที่ยังยกเลิกได้ (ภายใน 24 ชม.)
async function recentBatch(userId) {
  const b = await ImportBatch.findOne({ user: userId, undone_at: null, createdAt: { $gte: new Date(Date.now() - ImportBatch.UNDO_MS) } }).sort({ createdAt: -1 }).lean();
  return b ? batchDto(b) : null;
}

// จำนวนรายการเดิมต่อเดือน แยกรายการปกติ / ยอดรวมทั้งเดือนที่นำเข้า (ใช้เตือนนับซ้ำระหว่างแท็บรายวันกับแท็บสรุปรายเดือน)
async function monthStats(userId, keys) {
  if (!keys.length) return {};
  const sorted = [...keys].sort();
  const [y1, m1] = sorted[0].split('-').map(Number);
  const [y2, m2] = sorted[sorted.length - 1].split('-').map(Number);
  const rows = await Transaction.find({ user: userId, type: { $in: Transaction.CASH_TYPES }, date: { $gte: new Date(Date.UTC(y1, m1 - 1, 1)), $lt: new Date(Date.UTC(y2, m2, 1)) } })
    .select('date month_total').limit(50000).lean();
  const want = new Set(keys);
  const out = {};
  for (const t of rows) {
    const k = t.date.toISOString().slice(0, 7);
    if (!want.has(k)) continue;
    const o = out[k] || (out[k] = { count: 0, month_total: 0 });
    if (t.month_total) o.month_total += 1; else o.count += 1;
  }
  return out;
}

// ข้อมูลประกอบ: รายการเดิมในช่วงวันที่ของไฟล์ (ตรวจซ้ำ) + รายละเอียดที่เคยบันทึกพร้อมหมวด + การนำเข้าล่าสุด + จำนวนรายการต่อเดือน (months=2026-04,2026-05)
router.get('/context', async (req, res) => {
  try {
    const out = { existing: [], history: [], recent: await recentBatch(req.userId), months: {} };
    if (typeof req.query.months === 'string' && req.query.months) {
      const keys = [...new Set(req.query.months.split(','))];
      if (keys.length > 60 || !keys.every((k) => /^\d{4}-(0[1-9]|1[0-2])$/.test(k))) return fail(res, 'รูปแบบเดือนไม่ถูกต้อง');
      out.months = await monthStats(req.userId, keys);
    }
    const start = req.query.start ? isoDate(req.query.start) : null;
    const end = req.query.end ? isoDate(req.query.end) : null;
    if ((req.query.start && !start) || (req.query.end && !end)) return fail(res, 'รูปแบบวันที่ไม่ถูกต้อง');
    if (start && end) {
      const rows = await Transaction.find({ user: req.userId, type: { $in: Transaction.CASH_TYPES }, date: { $gte: start, $lte: end } })
        .populate('category', 'name').select('date type amount category').sort({ date: 1 }).limit(CONTEXT_MAX).lean();
      out.existing = rows.map((t) => ({ date: t.date.toISOString().slice(0, 10), type: t.type, amount: t.amount, category_name: (t.category && t.category.name) || '' }));
    }
    if (req.query.history === '1') {
      const rows = await Transaction.find({ user: req.userId, type: { $in: Transaction.CASH_TYPES }, note: { $nin: ['', null] }, category: { $ne: null } })
        .select('note type category').sort({ date: -1 }).limit(HISTORY_MAX).lean();
      const seen = new Set();
      for (const t of rows) {
        const k = `${t.type}|${t.note.trim().toLowerCase()}`;
        if (seen.has(k)) continue;
        seen.add(k);
        out.history.push({ note: t.note, type: t.type, category_id: t.category });
      }
    }
    res.json({ success: true, data: out });
  } catch (e) {
    console.error(e); fail(res, 'เกิดข้อผิดพลาดของระบบ', 500);
  }
});

// ดึงชีตจากลิงก์ (จำกัด 10 ครั้งต่อนาที)
const sheetLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => String(req.userId),
  handler: (req, res) => fail(res, 'ดึงชีตบ่อยเกินไป รอสักครู่แล้วลองใหม่', 429),
});
router.post('/sheet', sheetLimit, async (req, res) => {
  try {
    const data = await fetchSheet(req.body && req.body.url);
    res.json({ success: true, data });
  } catch (e) {
    if (e instanceof SheetError) return res.status(e.status).json({ success: false, code: e.code, message: e.message });
    console.error(e); fail(res, 'เกิดข้อผิดพลาดของระบบ', 500);
  }
});

// ปรับระดับแจ้งเตือนงบของหมวด/เดือนที่ได้รับผล: เดือนปัจจุบันแจ้งเตือนตามปกติ (1 ครั้งต่องบ) เดือนก่อน ๆ ปรับเงียบ ๆ
async function syncBudgets(userId, pairs) {
  const curKey = bangkokToday().slice(0, 7);
  for (const [cat, key] of pairs) {
    const [y, m] = key.split('-').map(Number);
    try {
      if (key === curKey) await checkBudgetAlert(userId, cat, new Date(Date.UTC(y, m - 1, 1)));
      else {
        const b = await Budget.findOne({ user: userId, category: cat, month: m, year: y });
        if (b) await checkBudgetAlert.syncBudget(b, { notify: false });
      }
    } catch (e) {
      console.error('[import budget]', e.message);
    }
  }
}
const budgetPairs = (rows) => [...new Set(rows.filter((t) => t.type === 'expense').map((t) => `${t.category}|${t.date.toISOString().slice(0, 7)}`))].map((s) => s.split('|'));

const count = (v) => (Number.isInteger(v) && v >= 0 && v <= 100000 ? v : 0);

// บันทึกทั้งชุด: ตรวจทุกรายการก่อน ถ้ามีรายการไหนไม่ผ่านจะไม่บันทึกเลย
router.post('/', async (req, res) => {
  try {
    const body = req.body || {};
    const items = body.items;
    if (!Array.isArray(items) || items.length === 0) return fail(res, 'ไม่มีรายการที่จะนำเข้า');
    if (items.length > MAX_ITEMS) return fail(res, `นำเข้าได้ครั้งละไม่เกิน ${MAX_ITEMS} รายการ`);
    const source = ['file', 'paste', 'sheet'].includes(body.source) ? body.source : 'file';
    const mode = body.mode === 'monthly' ? 'monthly' : 'rows';

    const ids = [...new Set(items.map((i) => i && i.category_id).filter((id) => mongoose.isValidObjectId(id)).map(String))];
    const cats = await Category.find({ _id: { $in: ids }, $or: [{ user: null }, { user: req.userId }] }).select('type').lean();
    const catType = new Map(cats.map((c) => [String(c._id), c.type]));

    const docs = [];
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i] || {};
      const where = `รายการที่ ${i + 1}: `;
      if (!['income', 'expense'].includes(it.type)) return fail(res, `${where}ประเภทไม่ถูกต้อง`);
      const date = isoDate(it.transaction_date);
      if (!date) return fail(res, `${where}วันที่ไม่ถูกต้อง`);
      const amt = parseAmount(typeof it.amount === 'number' ? it.amount : String(it.amount));
      if (amt.error) return fail(res, `${where}${amt.error}`);
      const note = cleanNote(it.note);
      if (note.error) return fail(res, `${where}${note.error}`);
      if (catType.get(String(it.category_id)) !== it.type) return fail(res, `${where}หมวดหมู่ไม่ถูกต้องหรือไม่ตรงกับประเภทรายการ`);
      docs.push({ user: req.userId, type: it.type, amount: amt.value, note: note.value, date, category: it.category_id, month_total: mode === 'monthly' });
    }

    const s = body.stats || {};
    const batch = await ImportBatch.create({
      user: req.userId, source, mode,
      count: docs.length,
      income_count: docs.filter((d) => d.type === 'income').length,
      expense_count: docs.filter((d) => d.type === 'expense').length,
      stats: {
        rows_total: count(s.rows_total), mapping_changed: s.mapping_changed === true,
        auto_categorized: count(s.auto_categorized), category_edited: count(s.category_edited),
        dup_skipped: count(s.dup_skipped), error_skipped: count(s.error_skipped),
      },
    });
    try {
      await Transaction.insertMany(docs.map((d) => ({ ...d, import_batch: batch._id })), { ordered: true });
    } catch (e) {
      await Transaction.deleteMany({ user: req.userId, import_batch: batch._id });
      await ImportBatch.deleteOne({ _id: batch._id });
      throw e;
    }
    await syncBudgets(req.userId, budgetPairs(docs));

    const sum = (t) => Math.round(docs.filter((d) => d.type === t).reduce((a, d) => a + d.amount, 0) * 100) / 100;
    res.status(201).json({
      success: true,
      message: `นำเข้า ${docs.length} รายการแล้ว`,
      data: { ...batchDto(batch), income_total: sum('income'), expense_total: sum('expense') },
    });
  } catch (e) {
    console.error(e); fail(res, 'เกิดข้อผิดพลาดของระบบ', 500);
  }
});

// ยกเลิกการนำเข้าทั้งชุด (ภายใน 24 ชม.) ลบเฉพาะรายการของชุดนั้น รวมรายการที่ผู้ใช้แก้ไปแล้ว
router.delete('/:batchId', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.batchId)) return fail(res, 'ไม่พบการนำเข้านี้', 404);
    const b = await ImportBatch.findOne({ _id: req.params.batchId, user: req.userId });
    if (!b) return fail(res, 'ไม่พบการนำเข้านี้', 404);
    if (b.undone_at) return fail(res, 'ยกเลิกการนำเข้านี้ไปแล้ว');
    if (Date.now() > undoUntil(b).getTime()) return fail(res, 'เลยเวลายกเลิกแล้ว (ยกเลิกได้ภายใน 24 ชั่วโมงหลังนำเข้า)');
    const rows = await Transaction.find({ user: req.userId, import_batch: b._id }).select('type category date').lean();
    const del = await Transaction.deleteMany({ user: req.userId, import_batch: b._id });
    b.undone_at = new Date();
    await b.save();
    await syncBudgets(req.userId, budgetPairs(rows));
    res.json({ success: true, message: `ยกเลิกการนำเข้าแล้ว ลบ ${del.deletedCount} รายการ`, data: { deleted: del.deletedCount } });
  } catch (e) {
    console.error(e); fail(res, 'เกิดข้อผิดพลาดของระบบ', 500);
  }
});

module.exports = router;

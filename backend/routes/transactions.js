const express = require('express');
const mongoose = require('mongoose');
const Transaction = require('../models/Transaction');
const Category = require('../models/Category');
const Goal = require('../models/Goal');
const goalSaving = require('../services/goalSaving');
const auth = require('../middleware/auth');
const checkBudgetAlert = require('../services/budgetAlert');
const { parseAmount, cleanNote, yearInRange } = require('../utils/inputRules');
const { syncFromTransaction } = require('./installments');
const { statsFor, checkCategorySpike } = require('../services/unusual');
const { checkFrequency } = require('../services/frequency');
const { bangkokToday } = require('../services/plan/dateUtil');
const aiStats = require('../services/aiStats');
const { learnTerm } = require('../services/terms');
const TermUse = require('../models/TermUse');
const { balanceBefore, nextMonthStart, thaiToday, round2 } = require('../services/balance');

const UNUSUAL_FLAGS = ['warned', 'corrected'];
// รายจ่ายของเดือนปัจจุบัน: ตรวจว่ายอดทั้งเดือนของหมวดสูงผิดปกติไหม (แจ้งกระดิ่ง) ไม่รอผล ไม่ให้กระทบการบันทึก
const spikeCheck = (userId, t) => {
  if (t.type !== 'expense' || t.goal_used > 0 || t.date.toISOString().slice(0, 7) !== bangkokToday().slice(0, 7)) return;
  checkCategorySpike(userId, t.category).catch((e) => console.error('[spike]', e.message));
  // ซื้อถี่ผิดปกติ (เฉพาะรายจ่ายที่จดเองใน 7 วันล่าสุด)
  const today = bangkokToday();
  const iso = t.date.toISOString().slice(0, 10);
  if (!t.recurring && !t.installment && !t.month_total && !t.goal && iso <= today && Date.parse(today) - Date.parse(iso) < 7 * 86400000) checkFrequency(userId, { todayIso: today, categoryId: t.category }).catch((e) => console.error('[freq]', e.message));
};

const router = express.Router();
router.use(auth);

const isSavingType = (type) => type === 'saving' || type === 'withdraw';

// goals: Map(goal_id -> goal) ใช้บอกสถานะเป้าของรายการออม/ถอน (active = แก้/ลบได้, done = สำเร็จแล้ว, deleted = ลบเป้าแล้ว)
const toDto = (t, goals) => {
  const base = {
    transaction_id: t._id,
    type: t.type,
    amount: t.amount,
    note: t.note,
    transaction_date: t.date.toISOString().slice(0, 10),
    category_id: t.category && t.category._id,
    category_name: t.category && t.category.name,
    category_color: t.category && t.category.color,
    category_icon: t.category && t.category.icon,
  };
  // ปรับยอดคงเหลือ: ไม่มีหมวด แก้ได้ (ทิศทาง/จำนวน/บันทึก) ลบเพื่อยกเลิกได้
  if (t.type === 'adjust') return { ...base, category_name: 'ปรับยอด', adj_dir: t.adj_dir || 'in' };
  if (!isSavingType(t.type)) {
    // รายจ่ายที่จ่ายจากเงินออมของเป้าที่สำเร็จแล้ว
    if (t.type === 'expense' && t.goal && t.goal_used > 0) {
      const g = goals ? goals.get(String(t.goal)) : null;
      return { ...base, goal_id: t.goal, goal_name: (g && g.name) || t.goal_name || '', goal_used: t.goal_used };
    }
    return base;
  }
  const g = goals && t.goal ? goals.get(String(t.goal)) : null;
  const goalState = !g ? 'deleted' : g.completed_at ? 'done' : 'active';
  return {
    ...base,
    category_name: 'การออม',
    goal_id: t.goal || null,
    goal_name: (g && g.name) || t.goal_name || '',
    goal_state: goalState,
    reason: t.reason || '',
    // คืนเงินที่เหลือ (ถอนจากเป้าที่สำเร็จแล้ว): แก้ไม่ได้ แต่ลบ (ยกเลิก) ได้
    editable: goalState === 'active' && !goalSaving.isReturn(t),
    deletable: goalState === 'active' || (goalSaving.isReturn(t) && goalState !== 'deleted'),
  };
};

async function goalMapFor(userId, rows) {
  const ids = [...new Set(rows.filter((t) => t.goal).map((t) => String(t.goal)))];
  if (!ids.length) return new Map();
  const goals = await Goal.find({ _id: { $in: ids }, user: userId }).select('name completed_at').lean();
  return new Map(goals.map((g) => [String(g._id), g]));
}

const parseDate = (s) => {
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
};

// หมวดต้องเป็นหมวดมาตรฐาน หรือของผู้ใช้คนนี้เท่านั้น (ถ้าระบุ type หมวดต้องเป็นประเภทเดียวกับรายการ)
const categoryAllowed = async (categoryId, userId, type) => {
  if (!mongoose.isValidObjectId(categoryId)) return false;
  const q = { _id: categoryId, $or: [{ user: null }, { user: userId }] };
  if (type) q.type = type;
  const c = await Category.findOne(q);
  return !!c;
};

// ตัวกรองรายการ (ใช้ร่วมกันระหว่างหน้ารายการและการส่งออก CSV) คืน { q } หรือ { error }
function buildFilter(req) {
  const q = { user: req.userId };
  if (req.query.start || req.query.end) {
    q.date = {};
    if (req.query.start) {
      const d = parseDate(req.query.start);
      if (!d) return { error: 'รูปแบบวันที่เริ่มต้นไม่ถูกต้อง' };
      q.date.$gte = d;
    }
    if (req.query.end) {
      const d = parseDate(req.query.end);
      if (!d) return { error: 'รูปแบบวันที่สิ้นสุดไม่ถูกต้อง' };
      q.date.$lte = d;
    }
  }
  if (['income', 'expense'].includes(req.query.type)) q.type = req.query.type;
  else if (req.query.type === 'saving') q.type = { $in: goalSaving.SAVING_TYPES }; // การออม = ออมเข้า + ถอนออก
  else if (req.query.type === 'adjust') q.type = 'adjust'; // ปรับยอดคงเหลือ
  if (q.type && q.type.$in) {
    if (req.query.goal_id && mongoose.isValidObjectId(req.query.goal_id)) q.goal = req.query.goal_id;
  } else if (req.query.category_id && mongoose.isValidObjectId(req.query.category_id)) {
    q.category = req.query.category_id;
  }
  return { q };
}

// ช่อง CSV: กันสูตรอันตรายตอนเปิดใน Excel (ขึ้นต้นด้วย = + - @ tab) และครอบด้วย "..." เมื่อมี , " หรือขึ้นบรรทัดใหม่
const csvCell = (v) => {
  let s = String(v === undefined || v === null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
};
const EXPORT_MAX = 10000;
const TYPE_TH = { income: 'รายรับ', expense: 'รายจ่าย', saving: 'ออม', withdraw: 'ถอน', adjust: 'ปรับยอด' };

// ดูรายการ (กรอง + แบ่งหน้า)
router.get('/', async (req, res) => {
  try {
    const { q, error } = buildFilter(req);
    if (error) return res.status(400).json({ success: false, message: error });

    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 20));
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);

    const [total, rows] = await Promise.all([
      Transaction.countDocuments(q),
      Transaction.find(q)
        .populate('category', 'name color icon')
        .sort({ date: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
    ]);

    const goals = await goalMapFor(req.userId, rows);
    const out = { success: true, data: rows.map((t) => toDto(t, goals)), pagination: { page, limit, total } };
    // กรอง "การออม": สรุปออมเข้า / ถอนออก / สุทธิ ตามช่วงที่กรอง
    if (q.type && q.type.$in) {
      const sums = await Transaction.aggregate([{ $match: { ...q, user: new mongoose.Types.ObjectId(String(req.userId)), ...(q.goal ? { goal: new mongoose.Types.ObjectId(String(q.goal)) } : {}) } }, { $group: { _id: '$type', total: { $sum: '$amount' }, n: { $sum: 1 } } }]);
      const get = (k) => sums.find((s) => s._id === k) || { total: 0, n: 0 };
      const r2 = (n) => Math.round(n * 100) / 100;
      out.saving_summary = { saved: r2(get('saving').total), withdrawn: r2(get('withdraw').total), net: r2(get('saving').total - get('withdraw').total), count: get('saving').n + get('withdraw').n };
    }
    res.json(out);
  } catch (e) {
    console.error(e); res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดของระบบ' });
  }
});

// ส่งออก CSV ตามตัวกรองเดียวกับหน้ารายการ (UTF-8 + BOM ให้ Excel อ่านภาษาไทยถูก) ต้องอยู่ก่อน /:id
router.get('/export', async (req, res) => {
  try {
    const { q, error } = buildFilter(req);
    if (error) return res.status(400).json({ success: false, message: error });
    const total = await Transaction.countDocuments(q);
    if (total > EXPORT_MAX) {
      return res.status(400).json({ success: false, message: `มี ${total.toLocaleString('en-US')} รายการ เกิน ${EXPORT_MAX.toLocaleString('en-US')} รายการต่อไฟล์ กรุณากรองช่วงวันที่ให้แคบลง` });
    }
    const rows = await Transaction.find(q).populate('category', 'name').sort({ date: -1, _id: -1 }).lean();
    const lines = [['วันที่', 'ประเภท', 'หมวดหมู่', 'จำนวนเงิน', 'บันทึกช่วยจำ'].map(csvCell).join(',')];
    for (const t of rows) {
      const sav = isSavingType(t.type);
      const fromGoal = t.type === 'expense' && t.goal_used > 0 ? `จ่ายจากเงินออม: ${t.goal_name || ''} ${Number(t.goal_used).toFixed(2)}` : '';
      const note = sav ? [`${t.type === 'withdraw' ? 'ถอนจากเป้า' : 'ออมเข้าเป้า'} ${t.goal_name || ''}`.trim(), t.reason || ''].filter(Boolean).join(' · ') : [t.note || '', fromGoal].filter(Boolean).join(' · ');
      lines.push([
        t.date.toISOString().slice(0, 10),
        t.type === 'adjust' ? (t.adj_dir === 'out' ? 'ปรับยอด (ลด)' : 'ปรับยอด (เพิ่ม)') : TYPE_TH[t.type] || t.type,
        sav ? 'การออม' : t.type === 'adjust' ? '' : (t.category && t.category.name) || '',
        Number(t.amount).toFixed(2),
        note,
      ].map(csvCell).join(','));
    }
    const day = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10); // วันที่ตามเวลาไทย
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="transactions_${day}.csv"; filename*=UTF-8''${encodeURIComponent(`รายรับรายจ่าย_${day}.csv`)}`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(`\uFEFF${lines.join('\r\n')}\r\n`);
  } catch (e) {
    console.error(e); res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดของระบบ' });
  }
});

// ค่าปกติต่อรายการของแต่ละหมวด (ใช้เตือนตอนบันทึกยอดที่สูงผิดปกติ) { [category_id]: { median, threshold, n } }
router.get('/typical', async (req, res) => {
  try {
    const stats = await statsFor(req.userId, bangkokToday());
    const data = {};
    for (const [k, v] of Object.entries(stats)) data[k] = { median: v.median, threshold: v.threshold, n: v.n };
    res.json({ success: true, data });
  } catch (e) {
    console.error(e); res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดของระบบ' });
  }
});

// ปรับยอดคงเหลือให้ตรงกับเงินจริง: ผู้ใช้บอกเงินที่มีจริง → บันทึกส่วนต่างเป็นรายการ adjust วันนี้
// ยอดในแอปคิดแบบเดียวกับการ์ดเงินคงเหลือของเดือนปัจจุบันบนแดชบอร์ด (ทุกรายการจนถึงสิ้นเดือนนี้)
router.post('/adjust', async (req, res) => {
  try {
    const raw = req.body && req.body.actual_balance;
    const actual = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isFinite(actual) || Math.abs(actual) > 100000000) return res.status(400).json({ success: false, message: 'เงินที่มีอยู่จริงไม่ถูกต้อง' });
    const noteCheck = cleanNote(req.body.note);
    if (noteCheck.error) return res.status(400).json({ success: false, message: noteCheck.error });
    const current = await balanceBefore(req.userId, nextMonthStart());
    const diff = round2(round2(actual) - current);
    if (Math.abs(diff) < 0.01) return res.status(400).json({ success: false, code: 'NO_DIFF', message: 'ยอดตรงกับเงินจริงแล้ว ไม่ต้องปรับ' });
    if (Math.abs(diff) > 100000000) return res.status(400).json({ success: false, message: 'ส่วนต่างเกิน 100 ล้านบาท' });
    const t = await Transaction.create({
      user: req.userId,
      type: 'adjust',
      adj_dir: diff > 0 ? 'in' : 'out',
      amount: Math.abs(diff),
      note: noteCheck.value || 'ปรับยอดให้ตรงกับเงินจริง',
      date: new Date(`${thaiToday()}T00:00:00Z`),
    });
    res.status(201).json({ success: true, message: 'ปรับยอดคงเหลือแล้ว', data: { transaction_id: t._id, before: current, diff, balance: round2(actual) } });
  } catch (e) {
    console.error(e); res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดของระบบ' });
  }
});

// เพิ่มรายการ
router.post('/', async (req, res) => {
  try {
    const { type, category_id, transaction_date } = req.body;
    const amt = parseAmount(req.body.amount);
    const noteCheck = cleanNote(req.body.note);
    const date = transaction_date ? parseDate(transaction_date) : null;
    const amount = amt.value;

    if (!['income', 'expense'].includes(type) || !category_id || !date || !yearInRange(date)) {
      return res.status(400).json({ success: false, message: 'ข้อมูลไม่ครบถ้วนหรือไม่ถูกต้อง' });
    }
    if (amt.error) return res.status(400).json({ success: false, message: amt.error });
    if (noteCheck.error) return res.status(400).json({ success: false, message: noteCheck.error });
    if (!(await categoryAllowed(category_id, req.userId, type))) {
      return res.status(400).json({ success: false, message: 'หมวดหมู่ไม่ถูกต้องหรือไม่ตรงกับประเภทรายการ' });
    }

    // จ่ายจากเงินออม (เฉพาะรายจ่าย): ดึงจากเป้าที่สำเร็จแล้วได้ไม่เกินยอดที่เหลือในเป้า
    let fund = { goal: null, goal_name: '', goal_used: 0 };
    if (type === 'expense' && req.body.goal_id) {
      if (!mongoose.isValidObjectId(req.body.goal_id)) return res.status(400).json({ success: false, message: 'เป้าหมายไม่ถูกต้อง' });
      try {
        fund = await goalSaving.goalFund(req.userId, req.body.goal_id, amount);
      } catch (e2) {
        if (e2 instanceof goalSaving.SavingError) return res.status(e2.status).json({ success: false, message: e2.message });
        throw e2;
      }
    }

    const aiEvent = await aiStats.ownEventId(req.userId, req.body.ai_event_id); // มาจากการ์ดยืนยัน AI/กฎ (ไม่บังคับ)
    const t = await Transaction.create({
      user: req.userId,
      ai_event: aiEvent,
      category: category_id,
      type,
      amount,
      note: noteCheck.value,
      date,
      ...fund,
      unusual: type === 'expense' && !fund.goal && UNUSUAL_FLAGS.includes(req.body.unusual) ? req.body.unusual : null,
    });

    // ผู้ใช้แก้หมวดเองในการ์ดยืนยัน → จำคำจากบันทึกช่วยจำไว้เลือกหมวดครั้งหน้า (ไม่รอผล)
    if (req.body.learn_term === true && (type === 'expense' || type === 'income')) learnTerm(req.userId, noteCheck.value, category_id, type);
    // สถิติ: ระบบเลือกหมวดจากคำที่จำได้ แล้วผู้ใช้ใช้หมวดนั้น (kept) หรือเปลี่ยน (changed) — ไม่รอผล
    if (req.body.term_used === 'kept' || req.body.term_used === 'changed') TermUse.create({ user: req.userId, kept: req.body.term_used === 'kept' }).catch(() => {});
    // ขั้นที่ 5 จะเพิ่มการตรวจงบประมาณตรงนี้
    if (type === 'expense') await checkBudgetAlert(req.userId, category_id, date);
    spikeCheck(req.userId, t);

    res.status(201).json({
      success: true,
      message: 'บันทึกรายการสำเร็จ',
      data: { transaction_id: t._id },
    });
  } catch (e) {
    console.error(e); res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดของระบบ' });
  }
});

// ตรวจ id ก่อนเข้า route ด้านล่าง
router.param('id', (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ success: false, message: 'รหัสรายการไม่ถูกต้อง' });
  }
  next();
});

// ดูรายการเดียว
router.get('/:id', async (req, res) => {
  try {
    const t = await Transaction.findOne({ _id: req.params.id, user: req.userId })
      .populate('category', 'name color icon');
    if (!t) return res.status(404).json({ success: false, message: 'ไม่พบรายการ' });
    res.json({ success: true, data: toDto(t, await goalMapFor(req.userId, [t])) });
  } catch (e) {
    console.error(e); res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดของระบบ' });
  }
});

// แก้ไขรายการ
router.put('/:id', async (req, res) => {
  try {
    const t = await Transaction.findOne({ _id: req.params.id, user: req.userId });
    if (!t) return res.status(404).json({ success: false, message: 'ไม่พบรายการ' });

    const before = { category: t.category, date: t.date }; // งบเดิมของรายการนี้ (เผื่อย้ายหมวด/เปลี่ยนวันที่)
    const orig = { amount: t.amount, category: t.category, date: t.date, note: t.note }; // ใช้นับสถิติ "แก้ทีหลัง" ของรายการจาก AI/กฎ

    const b = req.body;
    let changed = false;

    // ปรับยอดคงเหลือ: แก้ได้ทิศทาง (เพิ่ม/ลด) จำนวน และบันทึกช่วยจำ
    if (t.type === 'adjust') {
      if ('adj_dir' in b) {
        if (!['in', 'out'].includes(b.adj_dir)) return res.status(400).json({ success: false, message: 'ทิศทางการปรับยอดไม่ถูกต้อง' });
        t.adj_dir = b.adj_dir;
      }
      if ('amount' in b) {
        const amt = parseAmount(b.amount);
        if (amt.error) return res.status(400).json({ success: false, message: amt.error });
        t.amount = amt.value;
      }
      if ('note' in b) {
        const n = cleanNote(b.note);
        if (n.error) return res.status(400).json({ success: false, message: n.error });
        t.note = n.value || 'ปรับยอดให้ตรงกับเงินจริง';
      }
      await t.save();
      return res.json({ success: true, message: 'แก้ไขการปรับยอดแล้ว' });
    }

    // รายการออม/ถอน: แก้ได้แค่จำนวนเงินกับวันที่ (หมวด เป้า เหตุผลแก้ไม่ได้) ยอดในเป้าปรับตาม
    if (isSavingType(t.type)) {
      const patch = {};
      if ('amount' in b) {
        const amt = parseAmount(b.amount);
        if (amt.error) return res.status(400).json({ success: false, message: amt.error });
        patch.amount = amt.value;
      }
      if ('transaction_date' in b) {
        const d = parseDate(b.transaction_date);
        if (!d || !yearInRange(d)) return res.status(400).json({ success: false, message: 'วันที่ไม่ถูกต้อง' });
        if (d.toISOString().slice(0, 10) > bangkokToday()) return res.status(400).json({ success: false, message: 'วันที่ออมต้องไม่เกินวันนี้' });
        patch.date = d;
      }
      if (patch.amount === undefined && !patch.date) return res.status(400).json({ success: false, message: 'ไม่มีข้อมูลให้แก้ไข' });
      try {
        const r = await goalSaving.editSaving(req.userId, t, patch);
        return res.json({ success: true, message: r.justCompleted ? 'แก้ไขแล้ว ยอดออมถึงเป้าหมาย ระบบย้ายไป "สำเร็จแล้ว" ให้' : 'แก้ไขรายการสำเร็จ', data: { just_completed: !!r.justCompleted } });
      } catch (e2) {
        if (e2 instanceof goalSaving.SavingError) return res.status(e2.status).json({ success: false, message: e2.message });
        throw e2;
      }
    }

    if ('type' in b) {
      if (!['income', 'expense'].includes(b.type)) {
        return res.status(400).json({ success: false, message: 'ประเภทไม่ถูกต้อง' });
      }
      // ประเภท (รายรับ/รายจ่าย) เปลี่ยนไม่ได้หลังบันทึก ส่งประเภทเดิมมาได้ (หน้าเว็บส่งทั้งฟอร์ม)
      if (b.type !== t.type) {
        return res.status(400).json({ success: false, message: 'ไม่สามารถเปลี่ยนประเภทรายการได้ กรุณาลบแล้วเพิ่มใหม่' });
      }
    }
    if ('amount' in b) {
      const amt = parseAmount(b.amount);
      if (amt.error) return res.status(400).json({ success: false, message: amt.error });
      t.amount = amt.value; changed = true;
    }
    if ('category_id' in b) {
      // ส่งหมวดเดิมมาไม่ต้องตรวจซ้ำ (หน้าเว็บส่งทั้งฟอร์ม) แต่ถ้าเปลี่ยนหมวดต้องเป็นหมวดประเภทเดียวกับรายการ
      if (String(b.category_id) !== String(t.category)) {
        if (!(await categoryAllowed(b.category_id, req.userId, t.type))) {
          return res.status(400).json({ success: false, message: 'หมวดหมู่ไม่ถูกต้องหรือไม่ตรงกับประเภทรายการ' });
        }
        t.category = b.category_id; changed = true;
      }
    }
    if ('note' in b) {
      const noteCheck = cleanNote(b.note);
      if (noteCheck.error) return res.status(400).json({ success: false, message: noteCheck.error });
      t.note = noteCheck.value; changed = true;
    }
    if ('transaction_date' in b) {
      const d = parseDate(b.transaction_date);
      if (!d || !yearInRange(d)) return res.status(400).json({ success: false, message: 'วันที่ไม่ถูกต้อง' });
      t.date = d; changed = true;
    }

    // จ่ายจากเงินออม: เปลี่ยน/ยกเลิกเป้า หรือแก้ยอดของรายจ่ายที่ผูกเป้าอยู่ → คำนวณยอดที่ดึงจากเป้าใหม่
    if (t.type === 'expense') {
      const nextGoal = 'goal_id' in b ? (b.goal_id || null) : (t.goal ? String(t.goal) : null);
      if (nextGoal && !mongoose.isValidObjectId(nextGoal)) return res.status(400).json({ success: false, message: 'เป้าหมายไม่ถูกต้อง' });
      const sameGoal = String(nextGoal || '') === String(t.goal || '');
      if (!nextGoal) {
        if (t.goal) { t.goal = null; t.goal_name = ''; t.goal_used = 0; changed = true; }
      } else {
        try {
          const f2 = await goalSaving.goalFund(req.userId, nextGoal, t.amount, t._id);
          if (!sameGoal || f2.goal_used !== t.goal_used) changed = true;
          Object.assign(t, f2);
        } catch (e2) {
          // เป้าเดิมถูกลบไปแล้ว: เก็บการผูกเดิมไว้ (ยอดดึงไม่เกินยอดรายจ่าย)
          if (sameGoal && e2 instanceof goalSaving.SavingError) t.goal_used = Math.min(t.goal_used, t.amount);
          else if (e2 instanceof goalSaving.SavingError) return res.status(e2.status).json({ success: false, message: e2.message });
          else throw e2;
        }
      }
    }

    if (!changed) {
      return res.status(400).json({ success: false, message: 'ไม่มีข้อมูลให้แก้ไข' });
    }
    if (t.type === 'expense' && !t.goal && UNUSUAL_FLAGS.includes(b.unusual)) t.unusual = b.unusual;
    await t.save();
    aiStats.lateEdit(req.userId, t, orig, t);
    // ย้ายหมวดเองในหน้ารายการ → จำคำจากบันทึกช่วยจำ (ไม่รอผล)
    if (String(orig.category) !== String(t.category) && (t.type === 'expense' || t.type === 'income')) learnTerm(req.userId, t.note, t.category, t.type);
    if (t.installment) await syncFromTransaction(t); // รายจ่ายจากงวดผ่อน: แก้ยอด → ยอดที่จ่ายของงวดนั้นเปลี่ยนตาม
    if (t.type === 'expense') {
      await checkBudgetAlert(req.userId, t.category, t.date);
      // ย้ายหมวดหรือเปลี่ยนวันที่: ยอดใช้ของงบเดิมลดลง ปรับระดับแจ้งเตือนของงบเดิมด้วย (รีเซ็ตเงียบ ๆ)
      if (String(before.category) !== String(t.category) || before.date.getTime() !== t.date.getTime()) {
        await checkBudgetAlert(req.userId, before.category, before.date);
      }
      spikeCheck(req.userId, t);
    }
    
    res.json({ success: true, message: 'แก้ไขรายการสำเร็จ' });
  } catch (e) {
    console.error(e); res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดของระบบ' });
  }
});

// ลบรายการ
router.delete('/:id', async (req, res) => {
  try {
    const t = await Transaction.findOne({ _id: req.params.id, user: req.userId });
    if (!t) {
      return res.status(404).json({ success: false, message: 'ไม่พบรายการ' });
    }
    if (isSavingType(t.type)) {
      try {
        await goalSaving.deleteSaving(req.userId, t);
        return res.json({ success: true, message: 'ลบรายการออมแล้ว' });
      } catch (e2) {
        if (e2 instanceof goalSaving.SavingError) return res.status(e2.status).json({ success: false, message: e2.message });
        throw e2;
      }
    }
    await Transaction.deleteOne({ _id: t._id, user: req.userId });
    if (t.installment) await syncFromTransaction(t, { deleted: true }); // ลบรายจ่ายของงวดผ่อน → งวดนั้นกลับเป็นยังไม่จ่าย
    // ลบรายจ่ายแล้วยอดใช้ของงบลดลง: ปรับระดับแจ้งเตือนของงบนั้น (รีเซ็ตเงียบ ๆ ไม่ส่งแจ้งเตือน)
    if (t.type === 'expense') await checkBudgetAlert(req.userId, t.category, t.date);
    res.json({ success: true, message: 'ลบรายการสำเร็จ' });
  } catch (e) {
    console.error(e); res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดของระบบ' });
  }
});

module.exports = router;
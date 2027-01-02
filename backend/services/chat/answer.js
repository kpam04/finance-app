// คำนวณคำตอบจากฐานข้อมูลของผู้ใช้ (ตัวเลขทุกตัวมาจากที่นี่ ไม่ได้มาจาก AI)
const mongoose = require('mongoose');
const Transaction = require('../../models/Transaction');
const Budget = require('../../models/Budget');
const { periodOf, previousOf, todayParts, daysLeftInMonth } = require('./periods');
const afford = require('./afford');
const insight = require('./insight');
const { answerHealth } = require('./health');
const { answerRisk } = require('./risk');
const { balanceBefore, nextMonthStart } = require('../balance');
const { spendableFor } = require('../spendable');

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const baht = (n) => `฿${Number(round2(n)).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

const SUGGEST_DEFAULT = ['งบเหลือเท่าไหร่', 'เทียบเดือนที่แล้ว', 'หมวดไหนใช้เยอะสุด', 'รายการแพงสุดเดือนนี้'];

const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function txAction(p, { type = '', cat = null } = {}) {
  const q = new URLSearchParams();
  if (p && p.from && p.to) {
    q.set('from', p.from.toISOString().slice(0, 10));
    q.set('to', new Date(p.to.getTime() - 86400000).toISOString().slice(0, 10));
  }
  if (type) q.set('type', type);
  if (cat && cat._id) q.set('category', String(cat._id));
  const qs = q.toString();
  return { to: `/transactions${qs ? `?${qs}` : ''}`, label: 'ดูหน้ารายการ' };
}
async function sumBy(userId, type, p, catId = null, keyword = null) {
  const match = { user: oid(userId), type, date: { $gte: p.from, $lt: p.to } };
  if (catId) match.category = oid(catId);
  if (keyword) match.note = { $regex: escRe(keyword), $options: 'i' }; // ค้นคำในบันทึกช่วยจำ
  const [r] = await Transaction.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$amount' }, n: { $sum: 1 } } }]);
  return { total: r ? round2(r.total) : 0, n: r ? r.n : 0 };
}

// งบเดือนปัจจุบัน (สูตรเดียวกับหน้างบ: ส่วนที่จ่ายจากเงินออมไม่กินงบ)
async function budgetRows(userId, catMap, now) {
  const t = todayParts(now);
  const budgets = await Budget.find({ user: userId, month: t.m, year: t.y, stopped: { $ne: true }, enabled: { $ne: false } }).lean();
  if (!budgets.length) return [];
  const p = periodOf('this_month', now);
  const spent = await Transaction.aggregate([
    { $match: { user: oid(userId), type: 'expense', date: { $gte: p.from, $lt: p.to }, category: { $in: budgets.map((b) => b.category) } } },
    { $group: { _id: '$category', spent: { $sum: { $subtract: ['$amount', { $ifNull: ['$goal_used', 0] }] } } } },
  ]);
  const sm = new Map(spent.map((s) => [String(s._id), s.spent]));
  return budgets.map((b) => {
    const s = round2(sm.get(String(b.category)) || 0);
    const cat = catMap.get(String(b.category));
    return { category_id: String(b.category), name: cat ? cat.name : 'หมวดที่ถูกลบ', limit: b.amountLimit, spent: s, left: round2(b.amountLimit - s), pct: b.amountLimit > 0 ? Math.round((s / b.amountLimit) * 100) : 0 };
  }).filter((r) => r.name !== 'หมวดที่ถูกลบ').sort((a, b) => b.pct - a.pct);
}

/**
 * spec = { intent, category (ชื่อ), period }
 * categories = หมวดที่ผู้ใช้เห็น / คืน { text, answer } — text = สรุปเป็นข้อความ (ใช้ในประวัติ), answer = โครงสร้างให้หน้าเว็บวาด
 */
async function buildAnswer(userId, spec, categories, now = Date.now()) {
  const catMap = new Map(categories.map((c) => [String(c._id), c]));
  const byName = (name, type = 'expense') => categories.find((c) => c.name === name && c.type === type) || categories.find((c) => c.name === name) || null;
  const cat = spec.category ? byName(spec.category, spec.intent === 'income' ? 'income' : 'expense') : null;
  const p = periodOf(spec.period, now);
  const asOf = `ข้อมูลถึงวันนี้`;

  if (spec.intent === 'budget') {
    const rows = await budgetRows(userId, catMap, now);
    if (!rows.length) {
      return { text: 'เดือนนี้ยังไม่ได้ตั้งงบประมาณค่ะ ตั้งงบไว้แล้วผู้ช่วยจะบอกได้ว่าแต่ละหมวดเหลือเท่าไหร่นะคะ', answer: { kind: 'text', action: { to: '/budgets', label: 'ตั้งงบประมาณ' } } };
    }
    const dl = daysLeftInMonth(now);
    const note = `${asOf}${dl > 0 ? ` · เหลืออีก ${dl} วัน` : ' · วันสุดท้ายของเดือน'}`;
    if (cat) {
      const r = rows.find((x) => x.category_id === String(cat._id));
      if (!r) return { text: `หมวด${cat.name}ยังไม่ได้ตั้งงบเดือนนี้ค่ะ`, answer: { kind: 'text', action: { to: '/budgets', label: 'ตั้งงบประมาณ' } } };
      const over = r.left < 0;
      return {
        text: over ? `งบ${r.name}เกินไปแล้ว ${baht(-r.left)}` : `งบ${r.name}เหลือ ${baht(r.left)}`,
        answer: { kind: 'budget', title: over ? `งบ${r.name}เกินไปแล้ว` : `งบ${r.name}เหลือ`, value: Math.abs(r.left), over, sub: `จาก ${baht(r.limit)} · ใช้ไปแล้ว ${r.pct}%`, pct: r.pct, items: [], note, action: { to: '/budgets', label: 'ดูหน้างบประมาณ' } },
      };
    }
    const limit = rows.reduce((a, r) => a + r.limit, 0);
    const spent = rows.reduce((a, r) => a + r.spent, 0);
    const left = round2(limit - spent);
    const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
    const over = left < 0;
    return {
      text: over ? `งบรวมเดือนนี้เกินไปแล้ว ${baht(-left)}` : `งบรวมเดือนนี้เหลือ ${baht(left)}`,
      answer: { kind: 'budget', title: over ? 'งบรวมเดือนนี้เกินไปแล้ว' : 'งบรวมเดือนนี้เหลือ', value: Math.abs(left), over, sub: `จาก ${baht(limit)} · ใช้ไปแล้ว ${pct}%`, pct, items: rows.slice(0, 3).map((r) => ({ name: r.name, left: r.left, pct: r.pct })), more: Math.max(0, rows.length - 3), note, action: { to: '/budgets', label: 'ดูหน้างบประมาณ' } },
    };
  }

  // ถามค่าของบางอย่างที่ไม่ใช่ชื่อหมวด (เช่น ค่ากาแฟ): รวมจากรายการที่บันทึกช่วยจำมีคำนั้น — ไม่เจอก็บอกตรง ๆ ไม่ตอบยอดรวมทั้งหมด
  if (spec.intent === 'spend' && !cat && spec.keyword) {
    const kw = spec.keyword;
    const s = await sumBy(userId, 'expense', p, null, kw);
    const title = `ใช้ค่า${kw}${p.label}`;
    const act = txAction(p, { type: 'expense' });
    if (!s.n) return { text: `ไม่พบรายการที่มีคำว่า "${kw}" ${p.label}ค่ะ`, answer: { kind: 'text', note: 'ค้นจากบันทึกช่วยจำของรายการ ถ้าอยากดูทั้งหมวด ลองถามด้วยชื่อหมวด เช่น "ค่าอาหารเดือนนี้"', action: act } };
    return {
      text: `${title} ${baht(s.total)}`,
      answer: { kind: 'amount', title, value: s.total, sub: `จาก ${s.n} รายการที่มีคำว่า "${kw}"`, note: 'ค้นจากบันทึกช่วยจำ ไม่รวมการออมและการปรับยอด', action: act },
    };
  }

  if (spec.intent === 'spend' || spec.intent === 'income') {
    const type = spec.intent === 'income' ? 'income' : 'expense';
    const s = await sumBy(userId, type, p, cat && cat._id);
    const what = type === 'income' ? `รายรับ${cat ? `หมวด${cat.name}` : ''}` : cat ? `ใช้ค่า${cat.name.replace(/^ค่า/, '')}` : 'ใช้จ่ายรวม';
    const title = `${what}${p.label}`;
    const act = txAction(p, { type, cat });
    if (!s.n) return { text: `${title} ยังไม่มีรายการค่ะ`, answer: { kind: 'text', action: act } };
    return {
      text: `${title} ${baht(s.total)}`,
      answer: { kind: 'amount', title, value: s.total, sub: `จาก ${s.n} รายการ`, note: type === 'expense' ? 'ไม่รวมการออมและการปรับยอด' : '', action: act },
    };
  }

  if (spec.intent === 'compare') {
    const a = await sumBy(userId, 'expense', p, cat && cat._id);
    const prev = previousOf(p, now);
    const b = await sumBy(userId, 'expense', prev, cat && cat._id);
    const same = prev.sameDays ? await sumBy(userId, 'expense', prev.sameDays, cat && cat._id) : null;
    const ref = same || b; // เดือนนี้ยังไม่จบ: เทียบกับช่วงวันเดียวกันของเดือนก่อน (ยุติธรรมกว่า)
    const diff = round2(a.total - ref.total);
    const what = cat ? `ค่า${cat.name.replace(/^ค่า/, '')}` : 'ใช้จ่าย';
    const refLabel = same ? `${prev.label} ช่วงเดียวกัน (1–${prev.sameDays.day})` : prev.label;
    let verdict;
    if (!ref.total && !a.total) verdict = 'ทั้งสองช่วงยังไม่มีรายการ';
    else if (!ref.total) verdict = `${refLabel}ไม่มีรายการให้เทียบ`;
    else if (Math.abs(diff) < 0.005) verdict = 'เท่ากัน';
    else verdict = `${diff > 0 ? 'มากกว่า' : 'น้อยกว่า'} ${baht(Math.abs(diff))} (${Math.round((Math.abs(diff) / ref.total) * 100)}%)`;
    return {
      text: `${what}${p.label} ${baht(a.total)} · ${refLabel} ${baht(ref.total)} · ${verdict}`,
      answer: {
        kind: 'compare', title: `${what}${p.label}เทียบ${prev.label}`,
        rows: [{ label: p.label, value: a.total }, { label: refLabel, value: ref.total }, ...(same ? [{ label: `${prev.label}ทั้งเดือน`, value: b.total, muted: true }] : [])],
        verdict, up: diff > 0 && ref.total > 0, note: same ? 'เดือนนี้ยังไม่จบ จึงเทียบกับวันที่เดียวกันของเดือนก่อน' : '',
      },
    };
  }

  if (spec.intent === 'rank') {
    const rows = await Transaction.aggregate([
      { $match: { user: oid(userId), type: 'expense', date: { $gte: p.from, $lt: p.to } } },
      { $group: { _id: '$category', total: { $sum: '$amount' } } },
      { $sort: { total: -1 } },
    ]);
    if (!rows.length) return { text: `${p.label}ยังไม่มีรายจ่ายค่ะ`, answer: { kind: 'text' } };
    const total = rows.reduce((a, r) => a + r.total, 0);
    const items = rows.slice(0, 3).map((r) => ({ name: (catMap.get(String(r._id)) || { name: 'ไม่มีหมวด' }).name, value: round2(r.total), pct: Math.round((r.total / total) * 100) }));
    return {
      text: `${p.label}ใช้มากที่สุด: ${items.map((i, k) => `${k + 1}. ${i.name} ${baht(i.value)}`).join(' ')}`,
      answer: { kind: 'rank', title: `${p.label}ใช้มากที่สุด ${items.length} อันดับ`, items, note: `รายจ่ายรวม ${baht(total)} · ไม่รวมการออม`, action: { to: '/dashboard', label: 'ดูแดชบอร์ด' } },
    };
  }

  if (spec.intent === 'top_items') {
    const q = { user: userId, type: 'expense', date: { $gte: p.from, $lt: p.to } };
    if (cat) q.category = cat._id;
    const rows = await Transaction.find(q).sort({ amount: -1, date: -1 }).limit(3).select('amount date note category').lean();
    if (!rows.length) return { text: `${p.label}ยังไม่มีรายจ่ายค่ะ`, answer: { kind: 'text' } };
    const items = rows.map((r) => ({ name: Array.from(String(r.note || '').trim()).slice(0, 40).join('') || (catMap.get(String(r.category)) || { name: '-' }).name, category: (catMap.get(String(r.category)) || { name: '' }).name, date: r.date.toISOString().slice(0, 10), value: round2(r.amount) }));
    return {
      text: `รายการแพงสุด${p.label}: ${items.map((i) => `${i.name} ${baht(i.value)}`).join(', ')}`,
      answer: { kind: 'items', title: `รายจ่ายที่แพงที่สุด${cat ? `หมวด${cat.name}` : ''}${p.label}`, items, action: txAction(p, { type: 'expense', cat }) },
    };
  }

  if (spec.intent === 'balance') {
    // เงินคงเหลือ = สูตรเดียวกับการ์ดเงินคงเหลือในแดชบอร์ด (ยอดสะสมทุกรายการถึงสิ้นเดือนนี้)
    const bal = round2(await balanceBefore(userId, nextMonthStart(now)));
    let sp = null;
    try { sp = await spendableFor(userId, { now }); } catch { sp = null; }
    const rows = sp && sp.has_budget ? [{ label: 'เงินที่ใช้ได้ตามงบเดือนนี้', value: sp.available }] : [];
    return {
      text: `เงินคงเหลือตอนนี้ ${baht(bal)}`,
      answer: { kind: 'amount', title: 'เงินคงเหลือตอนนี้', value: bal, sub: rows.length ? `เงินที่ใช้ได้ตามงบเดือนนี้ ${baht(rows[0].value)}` : '', note: 'ยอดสะสมจากทุกรายการที่บันทึก (ตรงกับการ์ดเงินคงเหลือในแดชบอร์ด) ถ้าไม่ตรงกับเงินจริง กดปรับยอดได้ที่แดชบอร์ด', action: { to: '/dashboard', label: 'ดูแดชบอร์ด' } },
    };
  }
  if (spec.intent === 'buy' || spec.intent === 'installment_new') {
    const q = { ...(spec.purchase || afford.readPurchase(spec.text || '')), category: cat && cat.type === 'expense' ? cat : null };
    return spec.intent === 'buy' ? afford.answerBuy(userId, q, categories, now) : afford.answerInstallmentNew(userId, q, categories, now);
  }
  if (spec.intent === 'installments') return afford.answerInstallments(userId, spec.text || '', now);
  if (spec.intent === 'why') return insight.answerWhy(userId, categories, now);
  if (spec.intent === 'reduce') return insight.answerReduce(userId, categories, now);

  // นับครั้ง (จากบันทึกช่วยจำ หรือหมวด หรือรายจ่ายทั้งหมด)
  if (spec.intent === 'count') {
    const kw = !cat && spec.keyword ? spec.keyword : null;
    const s = await sumBy(userId, 'expense', p, cat && cat._id, kw);
    const what = kw ? kw : cat ? `หมวด${cat.name}` : 'รายจ่าย';
    const act = txAction(p, { type: 'expense', cat });
    if (!s.n) return { text: `${p.label}ยังไม่มีรายการ${kw ? `ที่มีคำว่า "${kw}"` : what === 'รายจ่าย' ? 'รายจ่าย' : what}ค่ะ`, answer: { kind: 'text', ...(kw ? { note: 'ค้นจากบันทึกช่วยจำของรายการ' } : {}), action: act } };
    const title = `${what}${p.label} ${s.n.toLocaleString('en-US')} ครั้ง`;
    return {
      text: `${title} รวม ${baht(s.total)}`,
      answer: { kind: 'text_title', title, sub: `รวม ${baht(s.total)} · เฉลี่ยครั้งละ ${baht(s.total / s.n)}`, note: kw ? 'นับจากรายการที่บันทึกช่วยจำมีคำนี้ (1 รายการ = 1 ครั้ง)' : '1 รายการ = 1 ครั้ง · ไม่รวมการออมและการปรับยอด', action: act },
    };
  }

  // ค่าเฉลี่ย: ต่อครั้ง / ต่อวัน / ต่อสัปดาห์ (วันที่ผ่านไปจริงของช่วงนั้น) / ต่อเดือน (3 เดือนเต็มก่อนหน้า)
  if (spec.intent === 'average') {
    const type = spec.flow === 'income' ? 'income' : 'expense';
    const kw = !cat && spec.keyword ? spec.keyword : null;
    const what = type === 'income' ? 'รายรับ' : kw ? `ค่า${kw}` : cat ? `ค่า${cat.name.replace(/^ค่า/, '')}` : 'ใช้จ่าย';
    const act = txAction(p, { type, cat });
    if (spec.per === 'month') {
      const t = todayParts(now);
      const rows = [];
      for (let k = 1; k <= 3; k += 1) {
        const idx = t.y * 12 + (t.m - 1) - k;
        const key = `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
        const mp = periodOf(key, now);
        rows.push({ label: mp.label, value: (await sumBy(userId, type, mp, cat && cat._id, kw)).total });
      }
      const has = rows.filter((r) => r.value > 0);
      if (!has.length) return { text: `ยังไม่มี${what}ใน 3 เดือนก่อนหน้าให้คิดค่าเฉลี่ยค่ะ`, answer: { kind: 'text', action: act } };
      const avg = has.reduce((a, r) => a + r.value, 0) / has.length;
      return { text: `${what}เฉลี่ยเดือนละ ${baht(avg)}`, answer: { kind: 'amount', title: `${what}เฉลี่ยเดือนละ`, value: round2(avg), sub: rows.map((r) => `${r.label} ${baht(r.value)}`).join(' · '), note: `เฉลี่ยจาก ${has.length} เดือนเต็มก่อนหน้าที่มีรายการ (ไม่นับเดือนนี้ที่ยังไม่จบ)${kw ? ' · ค้นจากบันทึกช่วยจำ' : ''}`, action: act } };
    }
    const s = await sumBy(userId, type, p, cat && cat._id, kw);
    if (!s.n) return { text: `${p.label}ยังไม่มีรายการ${kw ? `ที่มีคำว่า "${kw}"` : ''}ค่ะ`, answer: { kind: 'text', action: act } };
    const t = todayParts(now);
    const end = Math.min(p.to.getTime(), Date.UTC(t.y, t.m - 1, t.d + 1));
    const days = Math.max(1, Math.round((end - p.from.getTime()) / 86400000));
    const perTime = s.total / s.n; const perDay = s.total / days; const perWeek = perDay * 7;
    const per = spec.per || (kw || cat ? 'time' : 'day');
    const main = { time: ['ครั้งละ', perTime], day: ['วันละ', perDay], week: ['สัปดาห์ละ', perWeek] }[per] || ['วันละ', perDay];
    const parts = [`ครั้งละ ${baht(perTime)}`, `วันละ ${baht(perDay)}`, `สัปดาห์ละ ${baht(perWeek)}`].filter((x) => !x.startsWith(main[0]));
    return {
      text: `${what}${p.label} เฉลี่ย${main[0]} ${baht(main[1])}`,
      answer: { kind: 'amount', title: `${what}${p.label} เฉลี่ย${main[0]}`, value: round2(main[1]), sub: `${parts.join(' · ')} · รวม ${baht(s.total)} จาก ${s.n} รายการ`, note: `ต่อวันคิดจาก ${days} วันที่ผ่านมาของช่วงนี้${kw ? ' · ค้นจากบันทึกช่วยจำ' : ''}`, action: act },
    };
  }

  // ถามว่าแชตทำอะไรได้
  if (spec.intent === 'help') {
    const can = 'ถามได้เช่น งบอาหารเหลือเท่าไหร่ · เดือนนี้ใช้ค่ากาแฟไปเท่าไหร่ · กินชานมไปกี่ครั้ง · ค่าอาหารวันละเท่าไหร่ · 7 วันล่าสุดใช้ไปเท่าไหร่ · เทียบเดือนที่แล้ว · หมวดไหนใช้เยอะสุด · ซื้อหูฟัง 2,000 ได้ไหม · ผ่อนอะไรอยู่บ้าง · ตอนนี้เหลือเงินเท่าไหร่';
    if (spec.help === 'record') {
      return { text: 'แชตบันทึกรายการไม่ได้ค่ะ สามารถเพิ่มรายการได้ที่หน้ารายการ พิมพ์หรือพูดในช่อง "เพิ่มรายการใหม่" แล้วตรวจก่อนกดบันทึก', answer: { kind: 'text', action: { to: '/transactions', label: 'ไปหน้ารายการ' } } };
    }
    return { text: 'ผู้ช่วยตอบเรื่องรายรับรายจ่าย งบ การผ่อน และเงินคงเหลือของคุณได้ค่ะ ตัวเลขทั้งหมดคำนวณจากรายการที่บันทึกไว้', answer: { kind: 'text', note: can } };
  }

  if (spec.intent === 'risk') return answerRisk(userId, now);
  if (spec.intent === 'health') return answerHealth(userId, await budgetRows(userId, catMap, now), now);

  if (spec.intent === 'period_unsupported') {
    return { text: 'ยังไม่รองรับช่วงเวลานี้ค่ะ ถามได้เป็น วันนี้ เมื่อวาน วันที่ 5 สัปดาห์นี้ 7 วันล่าสุด เดือนนี้ ชื่อเดือน ปีนี้ หรือปีที่แล้ว', answer: { kind: 'text' } };
  }
  if (spec.intent === 'record') {
    if (!spec.record_text) return { text: 'บอกรายการกับจำนวนเงินมาด้วยนะคะ เช่น "ช่วยจด ค่าน้ำ 20 บาท" แล้วผู้ช่วยจะพาไปหน้าเพิ่มรายการให้ค่ะ', answer: { kind: 'text' } };
    return {
      text: 'แชตยังบันทึกรายการให้ไม่ได้ค่ะ กดปุ่มด้านล่าง ระบบจะพาไปหน้าเพิ่มรายการพร้อมข้อความนี้',
      answer: { kind: 'text', note: 'ตรวจข้อความแล้วกดส่ง ระบบจะแยกรายการให้ตรวจก่อนบันทึก', action: { to: '/transactions', label: 'ไปเพิ่มรายการ', state: { quickText: spec.record_text } } },
    };
  }
  if (spec.intent === 'smalltalk') {
    return spec.small === 'thanks'
      ? { text: 'ยินดีค่ะ มีอะไรถามเพิ่มได้ตลอดนะคะ', answer: { kind: 'text' } }
      : { text: 'สวัสดีค่ะ ถามเรื่องงบหรือยอดใช้จ่ายของคุณได้เลยนะคะ', answer: { kind: 'text' } };
  }
  if (spec.intent === 'not_yet') {
    return { text: 'เรื่องนี้ผู้ช่วยยังตอบไม่ได้ค่ะ กำลังพัฒนาเพิ่มอยู่ ตอนนี้ถามเรื่องงบคงเหลือ ยอดใช้จ่าย หรือเทียบกับเดือนก่อนได้นะคะ', answer: { kind: 'text' } };
  }
  return { text: 'ขอโทษค่ะ ตอนนี้ผู้ช่วยตอบได้เฉพาะเรื่องรายรับรายจ่ายและงบของคุณ ลองถามแบบด้านล่างได้นะคะ', answer: { kind: 'text' } };
}

// ปุ่มคำถามแนะนำ: หมวดที่งบใกล้หมด (≥ 80%) ขึ้นก่อน
async function suggestionsFor(userId, categories, now = Date.now()) {
  try {
    const catMap = new Map(categories.map((c) => [String(c._id), c]));
    const rows = await budgetRows(userId, catMap, now);
    const hot = rows.find((r) => r.pct >= 80);
    return hot ? [`งบ${hot.name}เหลือเท่าไหร่`, ...SUGGEST_DEFAULT.slice(1)] : SUGGEST_DEFAULT;
  } catch {
    return SUGGEST_DEFAULT;
  }
}

module.exports = { buildAnswer, suggestionsFor, SUGGEST_DEFAULT, baht };

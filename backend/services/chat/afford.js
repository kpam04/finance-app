// ผู้ช่วยแชต รอบ 2ก: "ซื้อได้ไหม" (เงินสด) / "ผ่อนได้ไหม" / "ผ่อนที่มีอยู่"
// ตัวเลขทั้งหมดคำนวณจากฐานข้อมูลด้วยสูตรเดียวกับหน้าเว็บ (เงินที่ใช้ได้ = services/spendable, งวดผ่อน/ดอกเบี้ย = services/installments)
const mongoose = require('mongoose');
const Transaction = require('../../models/Transaction');
const Installment = require('../../models/Installment');
const { spendableFor, reservedByCategory } = require('../spendable');
const inst = require('../installments');
const { periodOf, todayParts, monthLabel } = require('./periods');
const { guessCategory } = require('./categorize');
const { balanceBefore, nextMonthStart } = require('../balance');

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const floor2 = (n) => Math.floor(Number(n) * 100 + 1e-6) / 100;
const baht = (n) => { const v = round2(n); return `${v < 0 ? '-' : ''}฿${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`; };
const OPTION_MONTHS = [3, 6, 10];
const GOAL_SHARE = 0.2; // เป้าหมายออมที่เสนอ: 20% ของรายรับเฉลี่ย
const GOAL_MAX_MONTHS = 24;

// ---------- อ่านตัวเลขจากคำถาม ----------
const MULT = { k: 1000, K: 1000, พัน: 1000, หมื่น: 10000, แสน: 100000 };
function numbersIn(text) {
  const out = [];
  const re = /(\d[\d,]*(?:\.\d+)?)\s*(k|K|พัน|หมื่น|แสน)?\s*(บาท|฿)?\s*(เดือน|งวด|%|เปอร์เซ็นต์|วัน|ปี)?/g;
  let m;
  while ((m = re.exec(text))) {
    const v = Number(m[1].replace(/,/g, '')) * (MULT[m[2]] || 1);
    if (Number.isFinite(v) && v > 0) out.push({ v, unit: m[4] || '', index: m.index, raw: m[0] });
  }
  return out;
}

// { price, months, total, item } จากข้อความ เช่น "ผ่อนทีวี 24,000 10 เดือน ยอดรวม 26,400"
function readPurchase(text) {
  const t = String(text || '');
  const nums = numbersIn(t);
  const months = (nums.find((n) => n.unit === 'เดือน' || n.unit === 'งวด') || {}).v || null;
  const totalM = t.match(/(ยอดรวม|รวมทั้งหมด|จ่ายรวม|รวม)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|K|พัน|หมื่น)?/);
  const total = totalM ? Number(totalM[2].replace(/,/g, '')) * (MULT[totalM[3]] || 1) : null;
  const money = nums.filter((n) => !n.unit && (!totalM || n.v !== total));
  const price = money.length ? money[0].v : null;
  // ชื่อของ: คำหลัง "ซื้อ/ผ่อน" จนถึงตัวเลขแรก
  const im = t.match(/(?:ซื้อ|ผ่อน|อยากได้)\s*([^\d]{1,40}?)\s*(?=\d|ราคา|ได้ไหม|ได้มั้ย|ไหว|ดีไหม|$)/);
  const item = im ? im[1].replace(/(ราคา|ตัวละ|อันละ|ชิ้นละ|ที่|ใหม่)$/g, '').trim().slice(0, 30) : '';
  return { price, months: months && months <= 60 ? Math.round(months) : null, total: total && price && total >= price ? total : null, item };
}

// ---------- ข้อมูลพื้นฐาน ----------
async function sumType(userId, type, from, to) {
  const [r] = await Transaction.aggregate([{ $match: { user: oid(userId), type, date: { $gte: from, $lt: to } } }, { $group: { _id: null, t: { $sum: '$amount' } } }]);
  return r ? round2(r.t) : 0;
}

// รายรับอ้างอิง: เฉลี่ย 3 เดือนเต็มก่อนหน้า (นับเฉพาะเดือนที่มีรายรับ) ไม่มีใช้รายรับเดือนนี้
async function incomeRef(userId, now) {
  const t = todayParts(now);
  const vals = [];
  for (let k = 1; k <= 3; k += 1) {
    const idx = t.y * 12 + (t.m - 1) - k;
    const y = Math.floor(idx / 12); const m = (idx % 12) + 1;
    const v = await sumType(userId, 'income', new Date(Date.UTC(y, m - 1, 1)), new Date(Date.UTC(y, m, 1)));
    if (v > 0) vals.push(v);
  }
  const p = periodOf('this_month', now);
  const thisMonth = await sumType(userId, 'income', p.from, p.to);
  if (vals.length) return { value: round2(vals.reduce((a, b) => a + b, 0) / vals.length), label: `รายรับเฉลี่ย ${vals.length} เดือน`, thisMonth };
  return { value: thisMonth, label: 'รายรับเดือนนี้', thisMonth };
}

// เงินที่ใช้ได้เดือนนี้: มีงบ = สูตรหน้าแดชบอร์ด / ไม่มีงบ = รายรับ − รายจ่าย − ค่าประจำและงวดผ่อนที่ยังไม่จ่าย
async function availableFor(userId, categories, now, income) {
  const sp = await spendableFor(userId, { now });
  if (sp.has_budget) return { value: sp.available, basis: 'budget', categories: sp.categories, note: 'เงินที่ใช้ได้ = งบรวม − ที่ใช้ไป − ค่าประจำและงวดผ่อนที่ยังไม่จ่าย' };
  const p = periodOf('this_month', now);
  const expense = await sumType(userId, 'expense', p.from, p.to);
  const ids = categories.filter((c) => c.type === 'expense').map((c) => c._id);
  const reserved = await reservedByCategory(userId, ids, { now });
  let pending = 0;
  for (const e of reserved.values()) pending += e.total;
  const base = income.thisMonth > 0 ? income.thisMonth : income.value;
  const label = income.thisMonth > 0 ? 'รายรับเดือนนี้' : income.label;
  return { value: round2(base - expense - pending), basis: 'cashflow', categories: [], note: `เงินที่ใช้ได้ = ${label} − รายจ่ายเดือนนี้ − ค่าประจำและงวดผ่อนที่ยังไม่จ่าย (ยังไม่ได้ตั้งงบ)`, noIncome: !(base > 0) };
}

const LEVEL_TH = { ok: 'สบาย', near: 'ระวัง', hit: 'ค่อนข้างหนัก', over: 'เกินกำลังมาก' };
const loadLevel = (pct) => (pct < 20 ? 'ok' : pct <= 30 ? 'near' : pct <= 50 ? 'hit' : 'over');

function goalOption(price, income) {
  const per = Math.round((income * GOAL_SHARE) / 100) * 100;
  if (!(per > 0)) return null;
  const months = Math.ceil(price / per);
  return months <= GOAL_MAX_MONTHS ? { per, months } : null;
}

// ---------- ซื้อได้ไหม (เงินสด) ----------
async function answerBuy(userId, q, categories, now = Date.now()) {
  if (!q.price) return { text: 'ของชิ้นนี้ราคาเท่าไหร่คะ ลองพิมพ์ใหม่พร้อมราคา เช่น "ซื้อรองเท้า 2,500 ได้ไหม"', answer: { kind: 'text' } };
  const income = await incomeRef(userId, now);
  const av = await availableFor(userId, categories, now, income);
  const guess = q.category ? { cat: q.category, keyword: '' } : guessCategory(q.item, categories, 'expense');
  const catRow = guess && av.categories.find((c) => c.category_id === String(guess.cat._id));
  const after = round2(av.value - q.price);
  const draft = { name: q.item || '', price: q.price };
  const actions = [{ to: '/plan?tab=installments', label: 'ดูแบบผ่อน', ask: `ผ่อน${q.item || ''} ${q.price} ได้ไหม` }];
  const guessNote = guess ? `เดาหมวดจาก "${guess.keyword || guess.cat.name}" → ${guess.cat.name}` : '';
  const notes = [guessNote, av.note].filter(Boolean);

  if (av.basis === 'cashflow' && av.noIncome) {
    return { text: `ยังประเมินไม่ได้ค่ะ เพราะยังไม่มีงบหรือรายรับที่บันทึกไว้ ลองบันทึกรายรับ หรือตั้งงบเดือนนี้ก่อนนะคะ`, answer: { kind: 'text', action: { to: '/budgets', label: 'ตั้งงบประมาณ' } } };
  }
  const goal = goalOption(q.price, income.value);
  const goalAction = goal ? { to: '/plan?tab=goals', label: 'ตั้งเป้าหมายออม', state: { chat: { open: 'goal', draft: { name: q.item || 'ของที่อยากได้', target: q.price } } } } : null;

  // BUG-07: ดูเงินคงเหลือ (สูตรเดียวกับการ์ดในแดชบอร์ด) ประกอบด้วย — ระดับแดงเฉพาะเมื่อเงินคงเหลือไม่พอจ่ายจริง
  const bal = round2(await balanceBefore(userId, nextMonthStart(now)));
  const balAfter = round2(bal - q.price);
  const avLabel = av.basis === 'budget' ? 'เงินที่ใช้ได้ตามงบเดือนนี้' : 'เงินที่ใช้ได้เดือนนี้';
  const balRows = [{ label: 'เงินคงเหลือ', value: bal }, { label: 'เงินคงเหลือหลังซื้อ', value: balAfter }];
  notes.push('เงินคงเหลือ = ยอดสะสมจากทุกรายการ (ตรงกับแดชบอร์ด)');

  let level; let title; const rows = []; let alt = '';
  if (after < 0 && balAfter < 0) {
    level = 'over';
    title = `เงินคงเหลือไม่พอ ขาดอีก ${baht(-balAfter)}`;
    rows.push({ label: 'ราคา', value: q.price }, { label: avLabel, value: av.value }, { label: 'เงินคงเหลือ', value: bal });
    alt = goal ? `ทางเลือกที่ทำได้: ตั้งเป้าหมายออมเดือนละ ${baht(goal.per)} จะครบใน ${goal.months} เดือน หรือดูแบบผ่อนนาน ๆ` : 'ทางเลือกที่ทำได้: ดูแบบผ่อนนาน ๆ หรือรอให้รายรับมากขึ้นก่อน';
  } else if (after < 0) {
    level = 'hit';
    title = `${av.basis === 'budget' ? 'เกินงบเดือนนี้' : 'เกินเงินที่ใช้ได้เดือนนี้'} ${baht(-after)} แต่เงินคงเหลือยังพอ`;
    rows.push({ label: 'ราคา', value: q.price }, { label: avLabel, value: av.value }, ...balRows);
    alt = `ถ้าซื้อตอนนี้ จะใช้เงินที่สะสมไว้ ไม่ใช่เงินตาม${av.basis === 'budget' ? 'งบ' : 'รายรับ'}เดือนนี้ ลองรอต้นเดือนหน้า หรือแบ่งจ่ายเป็นงวด`;
  } else if (catRow && q.price <= catRow.remaining) {
    level = 'ok';
    title = `ได้เลยค่ะ งบ${catRow.name}ยังพอ`;
    rows.push({ label: `งบ${catRow.name}เหลือ`, value: catRow.remaining }, { label: 'ซื้อแล้วยังเหลือ', value: round2(catRow.remaining - q.price) }, { label: 'เงินคงเหลือ', value: bal });
    return reply(level, title, rows, '', notes, { to: '/budgets', label: 'ดูหน้างบประมาณ' }, null, { limit: catRow.limit, used: catRow.spent + catRow.reserved, add: q.price });
  } else if (after >= 0) {
    level = catRow ? 'near' : 'ok';
    if (catRow) {
      title = `จะเกินงบ${catRow.name} ${baht(q.price - Math.max(0, catRow.remaining))}`;
      const others = av.categories.filter((c) => c.category_id !== catRow.category_id && c.remaining > 0).sort((a, b) => b.remaining - a.remaining).slice(0, 2);
      alt = others.length ? `หมวดที่ยังเหลือเยอะ: ${others.map((o) => `${o.name} ${baht(o.remaining)}`).join(' · ')}` : '';
      rows.push({ label: 'เงินที่ใช้ได้รวมยังพอ เหลือหลังซื้อ', value: after }, { label: 'เงินคงเหลือ', value: bal });
    } else {
      title = 'ซื้อได้ค่ะ เงินที่ใช้ได้เดือนนี้ยังพอ';
      rows.push({ label: 'เงินที่ใช้ได้เดือนนี้', value: av.value }, { label: 'ซื้อแล้วยังเหลือ', value: after }, { label: 'เงินคงเหลือ', value: bal });
    }
  }
  return reply(level, title, rows, alt, notes, actions[0], level === 'over' || level === 'hit' ? goalAction : null);

  function reply(lv, ttl, rws, alternative, nts, act1, act2, bar) {
    const text = `${LEVEL_TH[lv]}: ${ttl}`;
    return { text, answer: { kind: 'afford', level: lv, level_label: LEVEL_TH[lv], title: ttl, rows: rws, alt: alternative, bar: bar || null, note: nts.join(' · '), actions: [act1, act2].filter(Boolean), draft } };
  }
}

// ---------- ผ่อนได้ไหม ----------
function planAmounts(base, months) {
  const per = floor2(base / months);
  const amounts = Array.from({ length: months }, () => per);
  amounts[months - 1] = round2(base - per * (months - 1)); // เศษไปงวดสุดท้าย (กฎเดียวกับฟอร์มรายการผ่อน)
  return { per, amounts };
}

async function answerInstallmentNew(userId, q, categories, now = Date.now()) {
  if (!q.price) {
    const it = q.item && !/^(ของ|อะไร|สินค้า)/.test(q.item) ? q.item.replace(/(ได้ไหม|ได้มั้ย|ไหวไหม|ดีไหม).*$/, '').trim() : '';
    return { text: `${it ? `${it}` : 'ของที่จะผ่อน'}ราคาเท่าไหร่คะ ลองพิมพ์พร้อมราคา (และจำนวนงวดถ้ามี) เช่น "ผ่อน${it || 'ไอแพด'} ${it ? '45,000' : '18,000'} 10 งวด" แล้วผู้ช่วยจะคิดงวดละและภาระผ่อนให้ค่ะ`, answer: { kind: 'text' } };
  }
  const [income, plans] = await Promise.all([incomeRef(userId, now), Installment.find({ user: userId, status: 'active' }).lean()]);
  const todayIso = new Date(new Date(now).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const existing = inst.summaryOf(plans, todayIso).monthly_load;
  const av = await availableFor(userId, categories, now, income);
  const base = q.total || q.price;
  const list = q.months ? [q.months] : OPTION_MONTHS;
  const options = list.map((m) => {
    const { per, amounts } = planAmounts(base, m);
    const pct = income.value > 0 ? Math.round(((existing + per) / income.value) * 100) : null;
    return { months: m, per, last: amounts[m - 1], load_pct: pct, level: pct === null ? null : loadLevel(pct), apr: q.total ? inst.aprOf(q.price, amounts) : 0 };
  });
  const name = q.item || 'ของชิ้นนี้';
  const draft = { name: q.item || '', price: q.price, months: q.months || (options.find((o) => o.level === 'ok') || options[options.length - 1]).months, total_payable: q.total || null };
  const action = { to: '/plan?tab=installments', label: 'เพิ่มเป็นรายการผ่อน', state: { chat: { open: 'installment', draft } } };
  const basis = income.value > 0 ? `งวดผ่อนเดิม ${baht(existing)} + งวดใหม่ เทียบ${income.label} ${baht(income.value)}` : 'ยังไม่มีรายรับที่บันทึกไว้ จึงบอกได้แค่งวดละเท่าไหร่';
  if (q.months) {
    const o = options[0];
    const lines = [{ label: 'จ่ายรวม', value: base }];
    if (q.total) lines.push({ label: 'ดอกเบี้ยรวม', value: round2(q.total - q.price), extra: o.apr > 0 ? `ประมาณ ${o.apr}% ต่อปี` : '' });
    const ttl = `งวดละ ${baht(o.per)}${o.load_pct !== null ? ` · ภาระผ่อนรวม ${o.load_pct}%` : ''}`;
    return { text: `ผ่อน${name} ${q.months} งวด: ${ttl}`, answer: { kind: 'afford', level: o.level, level_label: o.level ? LEVEL_TH[o.level] : '', title: ttl, sub: `ผ่อน${name} ${baht(q.price)} ${q.months} งวด${o.last !== o.per ? ` (งวดสุดท้าย ${baht(o.last)})` : ''}`, rows: lines, alt: firstMonth(av, o.per), note: [basis, q.total ? 'สูตรเดียวกับฟอร์มรายการผ่อน' : 'คิดแบบผ่อน 0%'].join(' · '), actions: [action], draft } };
  }
  const best = options.find((o) => o.level === 'ok') || null;
  return {
    text: `ผ่อน${name} ${baht(q.price)}: ${options.map((o) => `${o.months} งวด งวดละ ${baht(o.per)}${o.load_pct !== null ? ` (${o.load_pct}%)` : ''}`).join(' / ')}`,
    answer: {
      kind: 'installment_options', title: `ผ่อน${name} ${baht(q.price)}`, sub: basis, options,
      alt: [best ? `${best.months} งวดสบายที่สุด` : options[0].level ? 'ทุกแบบภาระผ่อนยังค่อนข้างสูง ลองผ่อนนานขึ้น หรือรอรายการผ่อนเดิมหมดก่อน' : '', firstMonth(av, (best || options[options.length - 1]).per)].filter(Boolean).join(' · '),
      note: 'คิดแบบผ่อน 0% · ภาระผ่อน: เขียว < 20% · เหลือง 20–30% · ส้ม 30–50% · แดง > 50%', actions: [action], draft,
    },
  };
}
function firstMonth(av, per) {
  if (av.noIncome) return '';
  const left = round2(av.value - per);
  return left >= 0 ? `งวดแรกเดือนนี้ทำให้เงินที่ใช้ได้เหลือ ${baht(left)}` : `ถ้างวดแรกเริ่มเดือนนี้ เงินที่ใช้ได้จะติดลบ ${baht(-left)} ลองเริ่มเดือนหน้า`;
}

// ---------- ผ่อนที่มีอยู่ ----------
async function answerInstallments(userId, text, now = Date.now()) {
  const plans = await Installment.find({ user: userId, status: 'active' }).lean();
  const todayIso = new Date(new Date(now).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  if (!plans.length) return { text: 'ตอนนี้ไม่มีรายการผ่อนที่กำลังผ่อนอยู่ค่ะ', answer: { kind: 'text', action: { to: '/plan?tab=installments', label: 'ดูรายการผ่อน' } } };
  const outs = plans.map((p) => inst.planOut(p, todayIso));
  const t = String(text || '').toLowerCase();
  const one = outs.filter((o) => o.name && t.includes(o.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0];
  const rowOf = (o) => {
    const open = o.schedule.filter((s) => !s.paid && !s.covered);
    const last = open.length ? open[open.length - 1].due_date : null;
    const nd = o.next_due;
    const soon = nd && (nd.overdue || (Date.parse(`${nd.due_date}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86400000 <= 7);
    return { name: o.name, per: o.monthly, left_count: open.length, remaining: o.remaining, last_month: last ? monthLabel(Number(last.slice(0, 4)), Number(last.slice(5, 7))) : '', channel: o.channel_label, due: soon ? { date: nd.due_date, overdue: nd.overdue } : null };
  };
  const act = { to: '/plan?tab=installments', label: 'ดูรายการผ่อน' };
  if (one) {
    const r = rowOf(one);
    const ttl = r.left_count ? `ผ่อน${r.name}หมดเดือน ${r.last_month}` : `ผ่อน${r.name}จ่ายครบแล้ว`;
    return { text: ttl, answer: { kind: 'text_title', title: ttl, sub: r.left_count ? `เหลือ ${r.left_count} งวด งวดละ ${baht(r.per)} · ยอดที่ยังต้องจ่าย ${baht(r.remaining)}` : '', action: act } };
  }
  const s = inst.summaryOf(plans, todayIso);
  const rows = outs.map(rowOf).filter((r) => r.left_count > 0).sort((a, b) => b.per - a.per).slice(0, 5);
  return {
    text: `เดือนนี้ต้องจ่ายผ่อนรวม ${baht(s.due_month)} (จ่ายแล้ว ${baht(s.paid_month)})`,
    answer: { kind: 'installments', title: 'เดือนนี้ต้องจ่ายผ่อนรวม', value: s.due_month, sub: `จ่ายแล้ว ${baht(s.paid_month)} · เหลือ ${baht(s.left_month)}`, rows, more: Math.max(0, outs.length - rows.length), action: act },
  };
}

module.exports = { readPurchase, numbersIn, answerBuy, answerInstallmentNew, answerInstallments, loadLevel, planAmounts, LEVEL_TH };

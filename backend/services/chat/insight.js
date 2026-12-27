// ผู้ช่วยแชต รอบ 2ข: "ทำไมใช้เยอะ" / "ต้องลดอะไร"
// เทียบเดือนนี้ (วันที่ 1 ถึงวันนี้) กับค่าเฉลี่ยช่วงวันเดียวกันของ 3 เดือนก่อน (นับเฉพาะเดือนที่มีรายจ่าย) — คำนวณในระบบทั้งหมด
// "ต้องลดอะไร" ไม่นับค่าประจำ (งวดผ่อน รายการประจำรายเดือน/รายปี ยอดสรุปทั้งเดือน) เพราะลดเองทันทีไม่ได้
const Transaction = require('../../models/Transaction');
const Recurring = require('../../models/Recurring');
const { todayParts } = require('./periods');
const { chatFrequency } = require('../frequency');

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const baht = (n) => `฿${Number(round2(n)).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : null);
const sign = (n) => (n > 0 ? '+' : n < 0 ? '−' : '');
const BASE_MONTHS = 3;
const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

async function loadWindow(userId, categories, now) {
  const t = todayParts(now);
  const curFrom = new Date(Date.UTC(t.y, t.m - 1, 1));
  const curTo = new Date(Date.UTC(t.y, t.m - 1, t.d + 1));
  const first = new Date(Date.UTC(t.y, t.m - 1 - BASE_MONTHS, 1));
  const rows = await Transaction.find({ user: userId, type: 'expense', date: { $gte: first, $lt: curTo } })
    .select('amount date category note installment recurring month_total goal_used').lean();
  const recIds = [...new Set(rows.filter((r) => r.recurring).map((r) => String(r.recurring)))];
  const recs = recIds.length ? await Recurring.find({ _id: { $in: recIds }, user: userId }).select('frequency').lean() : [];
  const fixedRec = new Set(recs.filter((r) => r.frequency === 'monthly' || r.frequency === 'yearly').map((r) => String(r._id)));
  const catName = new Map(categories.map((c) => [String(c._id), c.name]));
  const items = rows.map((r) => ({
    amount: r.amount, date: r.date, cat: String(r.category), name: catName.get(String(r.category)) || 'ไม่มีหมวด', note: r.note || '',
    fixed: !!r.installment || !!r.month_total || (r.recurring && fixedRec.has(String(r.recurring))),
  }));
  // ช่วงวันเดียวกันของแต่ละเดือนก่อนหน้า (เดือนที่สั้นกว่าใช้ถึงวันสุดท้าย)
  const base = [];
  for (let k = 1; k <= BASE_MONTHS; k += 1) {
    const idx = t.y * 12 + (t.m - 1) - k;
    const y = Math.floor(idx / 12); const m = (idx % 12) + 1;
    const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const from = new Date(Date.UTC(y, m - 1, 1));
    const to = new Date(Date.UTC(y, m - 1, Math.min(t.d, dim) + 1));
    const monthEnd = new Date(Date.UTC(y, m, 1));
    const inMonth = items.filter((i) => i.date >= from && i.date < monthEnd);
    if (inMonth.length) base.push(inMonth.filter((i) => i.date < to)); // นับเฉพาะเดือนที่มีรายจ่าย
  }
  const cur = items.filter((i) => i.date >= curFrom && i.date < curTo);
  return { cur, base, day: t.d };
}

function byCat(list) {
  const m = new Map();
  for (const i of list) {
    const o = m.get(i.cat) || { cat: i.cat, name: i.name, total: 0 };
    o.total += i.amount;
    m.set(i.cat, o);
  }
  return m;
}
const avgByCat = (base) => {
  const m = new Map();
  for (const month of base) for (const [k, v] of byCat(month)) { const o = m.get(k) || { cat: k, name: v.name, total: 0 }; o.total += v.total / base.length; m.set(k, o); }
  return m;
};
const sum = (list) => list.reduce((a, i) => a + i.amount, 0);

const notEnough = { text: 'ข้อมูลย้อนหลังยังไม่พอให้เทียบค่ะ บันทึกรายการต่อเนื่องอีกสักเดือน ผู้ช่วยจะบอกได้ว่าหมวดไหนใช้มากขึ้นนะคะ', answer: { kind: 'text', action: { to: '/plan', label: 'ดูหน้าวางแผน' } } };

async function answerWhy(userId, categories, now = Date.now()) {
  const { cur, base, day } = await loadWindow(userId, categories, now);
  if (!base.length) return notEnough;
  if (!cur.length) return { text: 'เดือนนี้ยังไม่มีรายจ่ายค่ะ', answer: { kind: 'text' } };
  const curTotal = round2(sum(cur));
  const baseTotal = round2(base.reduce((a, m) => a + sum(m), 0) / base.length);
  const diff = round2(curTotal - baseTotal);
  const c = byCat(cur); const b = avgByCat(base);
  const keys = new Set([...c.keys(), ...b.keys()]);
  const changes = [...keys].map((k) => {
    const now_ = (c.get(k) || {}).total || 0; const was = (b.get(k) || {}).total || 0;
    return { name: (c.get(k) || b.get(k)).name, now: round2(now_), was: round2(was), diff: round2(now_ - was), pct: pct(now_ - was, was) };
  }).filter((x) => Math.abs(x.diff) >= 1);
  const ups = changes.filter((x) => x.diff > 0).sort((a, b2) => b2.diff - a.diff).slice(0, 3);
  const downs = changes.filter((x) => x.diff < 0).sort((a, b2) => a.diff - b2.diff).slice(0, Math.max(0, 3 - ups.length) || 1);
  const rows = [...ups, ...downs].slice(0, 3).map((x) => ({ label: x.name, diff: x.diff, pct: x.pct }));
  // รายการก้อนใหญ่: รายจ่ายเดี่ยว (ไม่ใช่ค่าประจำ) ที่ ≥ 10% ของรายจ่ายเดือนนี้ และมากกว่า 1.5 เท่าของที่หมวดนั้นเคยใช้ทั้งช่วง (ผิดปกติจริง ไม่ใช่ค่าใช้จ่ายปกติก้อนใหญ่)
  const big = cur.filter((i) => !i.fixed && i.amount >= curTotal * 0.1 && i.amount > 1.5 * (((b.get(i.cat) || {}).total) || 0)).sort((a, b2) => b2.amount - a.amount)[0];
  const bigTxt = big ? `รายการก้อนใหญ่: ${big.note ? Array.from(big.note).slice(0, 30).join('') : big.name} ${baht(big.amount)} (${big.date.getUTCDate()} ${TH_M[big.date.getUTCMonth()]})` : '';
  // ซื้อถี่ผิดปกติ (ระดับ ค) ใน 7 วันล่าสุด — พลาดได้ ไม่ให้คำตอบล้ม
  const tp = todayParts(now);
  const todayIso = `${tp.y}-${String(tp.m).padStart(2, '0')}-${String(tp.d).padStart(2, '0')}`;
  const freq = await chatFrequency(userId, todayIso, categories).catch(() => []);
  const freqTxt = freq.map((f) => `${f.name} ${f.count} ครั้งใน 7 วันล่าสุด (${f.base_text})`);
  const more = diff > 0;
  const title = Math.abs(diff) < 1 ? 'เดือนนี้ใช้ใกล้เคียงกับปกติ' : more ? `เดือนนี้ใช้มากกว่าปกติ ${baht(diff)}${pct(diff, baseTotal) !== null ? ` (+${pct(diff, baseTotal)}%)` : ''}` : `เดือนนี้ใช้น้อยกว่าปกติ ${baht(-diff)} เก่งมากค่ะ`;
  return {
    text: `${title} · ถึงวันนี้ใช้ไป ${baht(curTotal)} · ปกติช่วงเดียวกัน ${baht(baseTotal)}${freqTxt.length ? ` · ซื้อถี่ขึ้น: ${freqTxt.join(', ')}` : ''}`,
    answer: {
      kind: 'insight', title, sub: `ถึงวันนี้ใช้ไป ${baht(curTotal)} · ปกติช่วงเดียวกัน ${baht(baseTotal)}`,
      rows_title: more ? 'หมวดที่เพิ่มขึ้นมากที่สุด' : 'หมวดที่เปลี่ยนมากที่สุด', rows, alt: bigTxt, ...(freqTxt.length ? { freq: freqTxt } : {}),
      note: `"ปกติ" = ค่าเฉลี่ยวันที่ 1–${day} ของ ${base.length} เดือนก่อน`,
      actions: [...(more ? [{ ask: 'ต้องลดอะไรดี', label: 'ต้องลดอะไรดี' }] : []), { to: '/plan', label: 'ดูหน้าวางแผน' }],
    },
  };
}

async function answerReduce(userId, categories, now = Date.now()) {
  const { cur, base, day } = await loadWindow(userId, categories, now);
  if (!base.length) return notEnough;
  const flex = (list) => list.filter((i) => !i.fixed);
  const c = byCat(flex(cur)); const b = avgByCat(base.map(flex));
  const over = [...c.values()].map((x) => {
    const was = (b.get(x.cat) || {}).total || 0;
    return { cat: x.cat, name: x.name, now: round2(x.total), was: round2(was), diff: round2(x.total - was) };
  }).filter((x) => x.was > 0 && x.diff >= 50).sort((a, b2) => b2.diff - a.diff);
  if (!over.length) {
    const top = [...c.values()].sort((a, b2) => b2.total - a.total)[0];
    if (!top) return { text: 'เดือนนี้ยังไม่มีรายจ่ายที่ลดได้ค่ะ', answer: { kind: 'text' } };
    const save = Math.round((top.total * 0.1) / 10) * 10;
    return {
      text: `เดือนนี้ไม่มีหมวดไหนใช้เกินปกติค่ะ ถ้าอยากเก็บเพิ่ม ลองลดหมวด${top.name}สัก 10% (ราว ${baht(save)})`,
      answer: { kind: 'insight', title: 'เดือนนี้ไม่มีหมวดไหนใช้เกินปกติค่ะ', sub: `ถ้าอยากเก็บเงินเพิ่ม ลองลดหมวด${top.name}ที่ใช้มากที่สุดสัก 10% จะเหลือเพิ่มราว ${baht(save)}`, rows: [], note: 'ไม่นับค่าประจำและงวดผ่อน เพราะลดเองไม่ได้ทันที', actions: [{ to: '/budgets', label: `ตั้งงบ${top.name}` }] },
    };
  }
  const first = over[0];
  return {
    text: `ลองดูหมวด${first.name}ก่อนค่ะ เดือนนี้ ${baht(first.now)} ปกติช่วงเดียวกัน ${baht(first.was)} ลดกลับไปได้ราว ${baht(first.diff)}`,
    answer: {
      kind: 'insight', title: `ลองดูหมวด${first.name}ก่อนค่ะ`, sub: `เดือนนี้ ${baht(first.now)} · ปกติช่วงเดียวกัน ${baht(first.was)}`,
      alt: `ถ้าลดกลับไปเท่าที่เคยใช้ จะเหลือเงินเพิ่มราว ${baht(first.diff)}`,
      rows_title: over.length > 1 ? 'หมวดอื่นที่ลดได้' : '', rows: over.slice(1, 3).map((x) => ({ label: `${x.name} (ปกติ ${baht(x.was)})`, text: `ลดได้ราว ${baht(x.diff)}` })),
      note: `เทียบวันที่ 1–${day} กับค่าเฉลี่ย ${base.length} เดือนก่อน · ไม่นับค่าประจำและงวดผ่อน`,
      actions: [{ to: '/budgets', label: `ตั้งงบ${first.name}` }],
    },
  };
}

module.exports = { answerWhy, answerReduce };

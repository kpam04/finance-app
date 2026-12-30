// แชต "วิเคราะห์ความเสี่ยง / เงินจะพอไหม / มีเงินสำรองพอไหม" — ความเสี่ยงด้านกระแสเงินจากรายการที่บันทึก (ไม่ใช้ AI)
//  1) เงินสำรองฉุกเฉิน = เงินคงเหลือ ÷ รายจ่ายเฉลี่ยต่อเดือน (3 เดือนก่อน) — ≥6 ดี / 3–6 พอใช้ / 1–3 ระวัง / <1 น่าห่วง
//  2) สิ้นเดือนเงินพอไหม = คาดการณ์รายจ่ายทั้งเดือน (หน้าวางแผน) เทียบรายรับอ้างอิง — เหลือ ≥10% ดี / 0–10% ระวัง / ติดลบ น่าห่วง
//  3) ภาระ 30 วันข้างหน้า = งวดผ่อน + รายการประจำ (รายจ่าย) ที่ครบกำหนด เทียบเงินคงเหลือ — ≤30% ดี / 30–60% พอใช้ / 60–100% ระวัง / เกินเงินที่มี น่าห่วง
//  4) แนวโน้มรายจ่าย = เดือนเต็มที่รายจ่ายเพิ่มขึ้นติดกัน — ไม่เพิ่ม ดี / 1 เดือน พอใช้ / 2 เดือน ระวัง / 2 เดือนและเกินรายรับ น่าห่วง
// ระดับรวม = ข้อที่แย่ที่สุด / ข้อที่ไม่มีข้อมูลไม่นำมาคิด
const Installment = require('../../models/Installment');
const Recurring = require('../../models/Recurring');
const I = require('../installments');
const { analyzeMonth } = require('../plan/loadMonth');
const { pendingOccurrences } = require('../spendable');
const { balanceBefore, nextMonthStart } = require('../balance');

const ORDER = ['ok', 'near', 'hit', 'over'];
const LEVEL_TH = { ok: 'ดี', near: 'พอใช้', hit: 'ระวัง', over: 'น่าห่วง' };
const TITLE = { ok: 'ยังไม่พบความเสี่ยงที่ต้องระวัง', near: 'มีความเสี่ยงเล็กน้อย', hit: 'มีความเสี่ยงที่ต้องระวัง', over: 'มีความเสี่ยงสูง' };
const DAY = 86400000;
const WINDOW_DAYS = 30;
const baht = (n) => `฿${Math.round(Number(n)).toLocaleString('en-US')}`;
const one = (n) => (Math.round(n * 10) / 10).toLocaleString('en-US');
const ceil100 = (n) => Math.ceil(n / 100) * 100;

async function upcomingDue(userId, todayIso) {
  const today = new Date(`${todayIso}T00:00:00Z`);
  const end = new Date(today.getTime() + (WINDOW_DAYS + 1) * DAY);
  const endIso = end.toISOString().slice(0, 10);
  const [plans, rules] = await Promise.all([
    Installment.find({ user: userId, status: 'active' }).lean(),
    Recurring.find({ user: userId, type: 'expense', isActive: true, nextRun: { $lt: end } }).lean(),
  ]);
  let inst = 0; let overdue = 0;
  for (const p of plans) {
    for (const it of I.effectiveSchedule(p).items.filter(I.isOpenItem)) {
      if (it.due_date < endIso) { inst += it.amount; if (it.due_date < todayIso) overdue += 1; }
    }
  }
  let rec = 0;
  for (const r of rules) rec += pendingOccurrences(r, new Date(0), end).length * r.amount; // รวมรอบที่ถึงกำหนดแล้วแต่ยังไม่สร้างรายการ
  return { inst: I.round2(inst), rec: I.round2(rec), overdue, has: plans.length > 0 || rules.length > 0 };
}

async function answerRisk(userId, now = Date.now()) {
  const { todayIso, analysis: an } = await analyzeMonth(userId);
  const [balRaw, due] = await Promise.all([balanceBefore(userId, nextMonthStart(now)), upcomingDue(userId, todayIso)]);
  const bal = Math.round(Number(balRaw) * 100) / 100;
  const avgExp = an.baseline && an.baseline.avg_expense_month;
  const proj = an.projection || {};
  const left = Math.max(0, an.days_in_month - an.days_elapsed);
  const items = []; const tips = [];

  // 1) เงินสำรองฉุกเฉิน
  if (avgExp > 0) {
    const m = bal / avgExp;
    const lv = bal <= 0 ? 'over' : m >= 6 ? 'ok' : m >= 3 ? 'near' : m >= 1 ? 'hit' : 'over';
    items.push({ level: lv, title: bal <= 0 ? 'ยังไม่มีเงินสำรอง (เงินคงเหลือหมดแล้ว)' : `เงินสำรองพอใช้ราว ${one(m)} เดือน`, sub: `เงินคงเหลือ ${baht(bal)} · รายจ่ายเฉลี่ยเดือนละ ${baht(avgExp)}${lv !== 'ok' ? ' (ควรมี 3–6 เดือน)' : ''}` });
    if (m < 3) tips.push({ rank: 2, text: `ค่อย ๆ กันเงินเดือนละ ${baht(ceil100(Math.max(0, 3 * avgExp - Math.max(0, bal)) / 12))} เป็นเงินสำรองฉุกเฉิน จะครบ 3 เดือนใน 1 ปี` });
  } else {
    items.push({ level: null, title: 'ยังคิดเงินสำรองไม่ได้', sub: 'ยังไม่มีรายจ่ายเดือนก่อนหน้าให้เทียบ · ไม่นำมาคิด' });
  }

  // 2) สิ้นเดือนเงินพอไหม
  if (proj.expense_end !== null && proj.expense_end !== undefined && proj.income_ref > 0) {
    const rest = proj.income_ref - proj.expense_end;
    const pct = (rest / proj.income_ref) * 100;
    const lv = pct >= 10 ? 'ok' : pct >= 0 ? 'hit' : 'over';
    items.push({ level: lv, title: rest >= 0 ? `สิ้นเดือนคาดว่าเหลือ ${Math.round(pct)}% ของรายรับ` : `คาดว่ารายจ่ายจะเกินรายรับ ${baht(-rest)}`, sub: `คาดรายจ่ายทั้งเดือน ${baht(proj.expense_end)} · รายรับอ้างอิง ${baht(proj.income_ref)}` });
    if (rest < 0) tips.push({ rank: 0, text: left > 0 ? `คาดว่าสิ้นเดือนเงินจะไม่พอ ลองลดรายจ่ายราววันละ ${baht(ceil100(-rest / left) )} ในวันที่เหลือ` : 'เดือนนี้รายจ่ายเกินรายรับ ลองวางงบเดือนหน้าให้ต่ำลง' });
  } else {
    items.push({ level: null, title: 'ยังคาดการณ์สิ้นเดือนไม่ได้', sub: proj.income_ref > 0 ? 'ต้นเดือน ข้อมูลยังน้อย (ต้องผ่านไปอย่างน้อย 7 วัน) · ไม่นำมาคิด' : 'ยังไม่มีรายรับให้เทียบ · ไม่นำมาคิด' });
  }

  // 3) ภาระ 30 วันข้างหน้า
  const total = due.inst + due.rec;
  if (due.has && total > 0) {
    const r = bal > 0 ? (total / bal) * 100 : Infinity;
    const lv = r <= 30 ? 'ok' : r <= 60 ? 'near' : r <= 100 ? 'hit' : 'over';
    const parts = [due.inst > 0 ? `งวดผ่อน ${baht(due.inst)}` : '', due.rec > 0 ? `รายการประจำ ${baht(due.rec)}` : ''].filter(Boolean).join(' + ');
    items.push({ level: lv, title: `อีก ${WINDOW_DAYS} วันต้องจ่าย ${baht(total)}`, sub: `${parts}${bal > 0 ? ` · ${Math.round(r)}% ของเงินคงเหลือ` : ' · เงินคงเหลือหมดแล้ว'}${due.overdue ? ` · มีงวดเลยกำหนด ${due.overdue} งวด` : ''}` });
    if (lv === 'over') tips.push({ rank: 1, text: `อีก ${WINDOW_DAYS} วันต้องจ่าย ${baht(total)} มากกว่าเงินที่มี เตรียมเงินก่อนครบกำหนด` });
  } else if (due.has) {
    items.push({ level: 'ok', title: `ไม่มีภาระที่ครบกำหนดใน ${WINDOW_DAYS} วัน`, sub: 'ไม่มีงวดผ่อนหรือรายการประจำที่ต้องจ่าย' });
  } else {
    items.push({ level: null, title: 'ไม่มีงวดผ่อนหรือรายการประจำ', sub: 'ไม่นำมาคิด' });
  }

  // 4) แนวโน้มรายจ่าย (เดือนเต็ม)
  const full = ((an.trend && an.trend.months) || []).filter((m) => !m.partial);
  if (full.length >= 2) {
    let streak = 0;
    for (let i = full.length - 1; i > 0 && full[i].expense > full[i - 1].expense; i -= 1) streak += 1;
    const last = full[full.length - 1];
    const lv = streak === 0 ? 'ok' : streak === 1 ? 'near' : last.income > 0 && last.expense > last.income ? 'over' : 'hit';
    const prev = full[full.length - 2];
    const up = prev.expense > 0 ? Math.round(((last.expense - prev.expense) / prev.expense) * 100) : null;
    items.push({ level: lv, title: streak === 0 ? 'รายจ่ายไม่ได้เพิ่มขึ้น' : `รายจ่ายเพิ่มขึ้นติดกัน ${streak} เดือน`, sub: streak === 0 ? `เดือนเต็มล่าสุด ${baht(last.expense)}` : `เดือนล่าสุด ${baht(last.expense)}${up !== null ? ` (เพิ่ม ${up}%)` : ''}` });
    if (streak >= 2) tips.push({ rank: 3, text: 'รายจ่ายเพิ่มขึ้นต่อเนื่อง ลองถาม "ทำไมใช้เยอะกว่าปกติ" เพื่อดูหมวดที่เพิ่ม' });
  } else {
    items.push({ level: null, title: 'ยังดูแนวโน้มไม่ได้', sub: 'ต้องมีข้อมูลเดือนเต็มอย่างน้อย 2 เดือน · ไม่นำมาคิด' });
  }

  const counted = items.filter((i) => i.level);
  const level = counted.length ? counted.reduce((w, i) => (ORDER.indexOf(i.level) > ORDER.indexOf(w) ? i.level : w), 'ok') : null;
  const tip = tips.sort((a, b) => a.rank - b.rank)[0];
  const note = 'ประเมินจากรายการที่บันทึก (เงินคงเหลือ ≠ ยอดในธนาคาร) · ใช้ประกอบการตัดสินใจ ไม่ใช่คำแนะนำทางการเงิน';
  if (!level) return { text: 'ยังประเมินความเสี่ยงไม่ได้ค่ะ ข้อมูลยังน้อย ลองบันทึกรายการต่ออีกสักระยะนะคะ', answer: { kind: 'health', level: null, title: 'ยังประเมินความเสี่ยงไม่ได้', sub: 'ข้อมูลยังน้อย', items, note, action: { to: '/plan', label: 'ดูแผนเต็ม' } } };
  return {
    text: `${LEVEL_TH[level]}: ${TITLE[level]} · ${counted.map((i) => i.title).join(' · ')}`,
    answer: { kind: 'health', level, level_label: LEVEL_TH[level], title: TITLE[level], sub: 'ความเสี่ยงด้านกระแสเงิน', items, tip: tip ? tip.text : 'รักษาวินัยแบบนี้ไว้ และมีเงินสำรองอย่างน้อย 3–6 เดือนของรายจ่าย', tip_label: level === 'ok' ? 'แนะนำ:' : 'ควรทำก่อน:', note, action: { to: '/plan', label: 'ดูแผนเต็ม' } },
  };
}

module.exports = { answerRisk };

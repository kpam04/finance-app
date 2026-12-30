// แชต "วิเคราะห์การเงินเดือนนี้ / สถานการณ์เงินตอนนี้เป็นอย่างไร" (รอบ 2) — ให้คะแนนด้วยกฎ ไม่ใช้ AI
// ตัวเลขชุดเดียวกับหน้าวางแผน (analyzeMonth) + งบเดือนนี้ (budgetRows ของแชต) + ภาระผ่อน (installmentFacts)
// ระดับต่อข้อ ok ดี / near พอใช้ / hit ระวัง / over น่าห่วง / null ไม่มีข้อมูล (ไม่นำมาคิด) — ระดับรวม = ข้อที่แย่ที่สุด
const Installment = require('../../models/Installment');
const { analyzeMonth } = require('../plan/loadMonth');
const { installmentFacts } = require('../plan/instFacts');

const ORDER = ['ok', 'near', 'hit', 'over'];
const LEVEL_TH = { ok: 'ดี', near: 'พอใช้', hit: 'ระวัง', over: 'น่าห่วง' };
const TITLE = { ok: 'การเงินเดือนนี้อยู่ในเกณฑ์ดี', near: 'การเงินเดือนนี้พอใช้', hit: 'การเงินเดือนนี้ต้องระวัง', over: 'การเงินเดือนนี้น่าห่วง' };
const round1 = (n) => Math.round(n * 10) / 10;
const baht = (n) => `฿${Math.round(Number(n)).toLocaleString('en-US')}`;
const pctTxt = (n) => `${round1(n).toLocaleString('en-US')}%`;
const daysLeftTxt = (left) => (left > 0 ? `ยังเหลืออีก ${left} วัน` : 'วันสุดท้ายของเดือน');

const savingLevel = (r) => (r >= 20 ? 'ok' : r >= 10 ? 'near' : r >= 0 ? 'hit' : 'over');
const loadLevel = (p) => (p < 20 ? 'ok' : p <= 30 ? 'near' : p <= 50 ? 'hit' : 'over');
const anomalyLevel = (n) => (n === 0 ? 'ok' : n === 1 ? 'near' : n === 2 ? 'hit' : 'over');
// จังหวะใช้งบ: เทียบ % ที่ใช้กับ % ของเดือนที่ผ่านไป (ห่างไม่เกิน 10 = ใกล้เคียง)
const paceLevel = (used, time) => (used > 100 ? 'over' : used > time + 10 ? 'hit' : used >= time - 10 ? 'near' : 'ok');

async function answerHealth(userId, budgetRows, now = Date.now()) {
  const { todayIso, analysis: an } = await analyzeMonth(userId);
  const dim = an.days_in_month; const dayN = an.days_elapsed;
  const left = Math.max(0, dim - dayN);
  const timePct = dim > 0 ? (dayN / dim) * 100 : 0;
  const items = [];

  // 1) เงินเหลือจากรายรับ
  const inc = an.totals.income; const exp = an.totals.expense;
  if (inc > 0) {
    const r = ((inc - exp) / inc) * 100;
    items.push({ level: savingLevel(r), title: r >= 0 ? `เงินเหลือจากรายรับ ${pctTxt(r)}` : `รายจ่ายเกินรายรับ ${baht(exp - inc)}`, sub: `รายรับ ${baht(inc)} · รายจ่าย ${baht(exp)}${r >= 0 && r < 20 ? ' (ดีถ้า ≥ 20%)' : ''}` });
  } else {
    items.push({ level: null, title: 'ยังไม่มีรายรับเดือนนี้', sub: exp > 0 ? `รายจ่าย ${baht(exp)} · ไม่นำมาคิดในระดับรวม` : 'ไม่นำมาคิดในระดับรวม' });
  }

  // 2) จังหวะใช้งบรวม
  const rows = budgetRows || [];
  if (rows.length) {
    const limit = rows.reduce((s, r) => s + r.limit, 0); const spent = rows.reduce((s, r) => s + Math.max(0, r.spent), 0);
    const used = limit > 0 ? (spent / limit) * 100 : 0;
    const lv = paceLevel(used, timePct);
    const t = { ok: 'ใช้งบช้ากว่าเวลา', near: 'ใช้งบตามจังหวะ', hit: 'ใช้งบเร็วกว่าเวลา', over: 'ใช้เกินงบรวมแล้ว' }[lv];
    items.push({ level: lv, title: t, sub: `ใช้งบไปแล้ว ${Math.round(used)}% ${daysLeftTxt(left)}` });
  } else {
    items.push({ level: null, title: 'ยังไม่ได้ตั้งงบเดือนนี้', sub: 'ไม่นำมาคิดในระดับรวม' });
  }

  // 3) ภาระผ่อน
  const plans = await Installment.find({ user: userId, status: 'active' }).lean();
  const inst = installmentFacts(plans, todayIso, an.projection && an.projection.income_ref);
  if (inst.count > 0 && inst.burden_pct !== null) {
    const lv = loadLevel(inst.burden_pct);
    items.push({ level: lv, title: `ภาระผ่อน ${pctTxt(inst.burden_pct)} ของรายรับ`, sub: `งวดผ่อนเดือนละ ${baht(inst.load)}${lv === 'ok' ? ' ยังสบาย' : ''}` });
  } else if (inst.count > 0) {
    items.push({ level: null, title: `มีรายการผ่อน ${inst.count} รายการ`, sub: 'ยังไม่มีรายรับให้เทียบ · ไม่นำมาคิดในระดับรวม' });
  } else {
    items.push({ level: null, title: 'ไม่มีรายการผ่อน', sub: 'ไม่นำมาคิดในระดับรวม' });
  }

  // 4) หมวดที่ผิดปกติ (เทียบกับค่าปกติของผู้ใช้เอง)
  const canCheck = an.data.has_baseline && dayN >= 7; // ตรวจผิดปกติเมื่อผ่านเดือนมาอย่างน้อย 7 วัน (เกณฑ์เดียวกับหน้าวางแผน)
  if (canCheck) {
    const anom = an.anomalies || [];
    const first = anom[0];
    items.push({ level: anomalyLevel(anom.length), title: anom.length ? `ผิดปกติ ${anom.length} หมวด` : 'ไม่มีหมวดที่ผิดปกติ', sub: first ? `${first.name} สูงกว่าปกติของคุณ ${Math.round(first.pct_vs_expected)}%${anom.length > 1 ? ` · ${anom.slice(1).map((a) => a.name).join(', ')}` : ''}` : 'ทุกหมวดอยู่ในระดับปกติของคุณ' });
  } else {
    items.push({ level: null, title: 'ยังเทียบกับค่าปกติไม่ได้', sub: an.data.has_baseline ? 'ต้นเดือน ข้อมูลยังน้อย · ไม่นำมาคิด' : 'ยังไม่มีประวัติเดือนก่อนหน้า · ไม่นำมาคิด' });
  }

  const counted = items.filter((i) => i.level);
  const level = counted.length ? counted.reduce((w, i) => (ORDER.indexOf(i.level) > ORDER.indexOf(w) ? i.level : w), 'ok') : null;

  // ควรทำก่อน: เรื่องที่หนักที่สุด
  let tip = '';
  const fastCat = rows.map((r) => ({ ...r, gap: r.pct - timePct })).filter((r) => r.pct > 100 || r.gap > 10).sort((a, b) => (b.pct > 100) - (a.pct > 100) || b.gap - a.gap)[0];
  if (fastCat) tip = fastCat.pct > 100 ? `งบ${fastCat.name}เกินแล้ว ${baht(-fastCat.left)} ลองชะลอหมวดนี้` : `ระวังงบ${fastCat.name} ใช้ไปแล้ว ${fastCat.pct}% ${daysLeftTxt(left)}`;
  else if (inc > 0 && exp > inc) tip = 'รายจ่ายเกินรายรับแล้ว ลองชะลอรายจ่ายที่ไม่จำเป็น';
  else if (canCheck && (an.anomalies || []).length) tip = `ค่า${an.anomalies[0].name.replace(/^ค่า/, '')}สูงกว่าปกติ ลองดูว่าใช้อะไรไปบ้าง`;
  else if (inst.burden_pct !== null && inst.burden_pct > 30) tip = 'ภาระผ่อนค่อนข้างสูง ระวังการผ่อนของชิ้นใหม่';
  else if (!rows.length) tip = 'ตั้งงบหมวดที่ใช้บ่อย จะเห็นได้ว่าใช้เร็วไปไหม';
  else tip = 'ทำได้ดี รักษาจังหวะนี้ไว้';

  const d = new Date(`${todayIso}T00:00:00Z`);
  const asOf = `ข้อมูลถึง ${d.getUTCDate()} ${['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][d.getUTCMonth()]} · ${daysLeftTxt(left)}`;
  if (!level) {
    return { text: 'ยังประเมินภาพรวมไม่ได้ค่ะ เพราะเดือนนี้ยังไม่มีรายรับ งบ หรือข้อมูลให้เทียบ ลองบันทึกรายรับหรือตั้งงบก่อนนะคะ', answer: { kind: 'health', level: null, title: 'ยังประเมินภาพรวมไม่ได้', sub: asOf, items, tip: 'บันทึกรายรับ หรือตั้งงบเดือนนี้ก่อน', action: { to: '/plan', label: 'ดูแผนเต็ม' } } };
  }
  return {
    text: `${LEVEL_TH[level]}: ${TITLE[level]} · ${counted.map((i) => i.title).join(' · ')}`,
    answer: { kind: 'health', level, level_label: LEVEL_TH[level], title: TITLE[level], sub: asOf, items, tip, note: 'ระดับรวมดูจากข้อที่แย่ที่สุด · ตัวเลขชุดเดียวกับหน้าวางแผน', action: { to: '/plan', label: 'ดูแผนเต็ม' }, actions: [{ label: 'ดูความเสี่ยง', ask: 'วิเคราะห์ความเสี่ยง' }] },
  };
}

module.exports = { answerHealth, paceLevel, savingLevel };

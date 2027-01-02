// กฎตรวจซ้ำจากข้อความ OCR (ไม่ใช้ AI): หายอดสุทธิและวันที่ในใบเสร็จด้วยรูปแบบข้อความ
// ใช้เทียบกับผลที่ LLM จัดโครงสร้างให้ ถ้าไม่ตรงกัน ระบบจะใช้ค่าจากกฎและเตือนให้ผู้ใช้ตรวจ (ตรวจสอบไขว้ระหว่างกฎกับ LLM)

// คำที่บอกยอดที่ต้องจ่ายจริง (ลำดับสำคัญสูง) และคำทั่วไปที่มักเป็นยอดรวม (ใช้เมื่อไม่พบกลุ่มแรก)
const STRONG = /ยอดสุทธิ?|รวมสุทธิ?|ยอดชำระ|ยอดที่ต้องชำระ|รวมทั้งสิ้น|รวมเงินที่ต้องชำระ|จำนวนเงินที่ต้องชำระ|grand\s*total|net\s*total|total\s*due|amount\s*due/i;
const WEAK = /ยอดรวม|รวมเงิน|total|รวม/i;
// บรรทัดที่มีคำเหล่านี้ไม่ใช่ยอดที่จ่าย (ภาษี เงินทอน เงินที่รับมา ส่วนลด ยอดก่อนภาษี)
const EXCLUDE = /ภาษี|vat|ทอน|change|เงินสด|cash|รับเงิน|ส่วนลด|discount|sub\s*-?\s*total|ก่อน|แต้ม|point/i;
// ตัวเลขจำนวนเงิน (1,408.75 / 192.25 / 90) ไม่นับตัวเลขที่ตามด้วยหน่วยนับ เช่น "4 ชิ้น"
const NUM = /(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?(?![\d,.]*\d)(?!\s*(?:ชิ้น|รายการ|อัน|ขวด|pcs|items?|%))/gi;

const toNumber = (intPart, dec) => Number(`${intPart.replace(/,/g, '')}${dec || ''}`);

function lineAmounts(line) {
  const out = [];
  for (const m of line.matchAll(NUM)) {
    const v = toNumber(m[1], m[2]);
    if (Number.isFinite(v) && v > 0 && v < 10000000) out.push(Math.round(v * 100) / 100);
  }
  return out;
}

// บรรทัดช่องทางชำระ: ตัวเลขในบรรทัดนี้คือเงินที่จ่ายจริง ใช้เป็นหลักฐานยอดอีกทาง (เช่น "ทรูวอลเล็ท 7App 32.00")
const PAY = /ทรู\s*วอลเล็?ท|ทรู\s*มันนี่|true\s*money|wallet|พร้อม\s*เพย์|prompt\s*pay|qr|บัตรเครดิต|บัตรเดบิต|credit|debit|visa|master\s*card/i;
// บรรทัดที่มีแต่ตัวเลขจำนวนเงิน เช่น "**32.00**" หรือ "฿ 1,408" (OCR บางครั้งแยกยอดไว้บรรทัดถัดจากคำว่า ยอดสุทธิ)
//  ต้องมีทศนิยมหรือหน่วยเงิน (บาท/฿/THB) กันเลขเดี่ยวที่ไม่ใช่ยอด เช่น จำนวนชิ้น "3" หรือเลขที่ใบเสร็จ "442151"
const ONLY_AMOUNT = /^\s*(฿|thb)?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?\s*(บาท|฿|thb)?\s*$/i;
// ตัวเลขทศนิยม 2 ตำแหน่ง (ใช้กับบรรทัดช่องทางชำระ กันเลขในชื่อ เช่น "7App" ถูกนับเป็นยอด)
const MONEY2 = /(\d{1,3}(?:,\d{3})+|\d+)\.\d{2}(?!\d)/g;

const clean = (raw) => raw.replace(/[*_#|>`-]/g, ' ').trim();

// คำสำคัญอยู่บรรทัดหนึ่ง ยอดอยู่บรรทัดถัดไป: มองลงไปไม่เกิน 3 บรรทัดที่ไม่ว่าง หยุดเมื่อเจอหัวข้อใหม่
function amountBelow(lines, i) {
  let seen = 0;
  for (let j = i + 1; j < lines.length && seen < 3; j += 1) {
    const raw = lines[j];
    const line = clean(raw);
    if (!line) continue;
    seen += 1;
    const m = line.match(ONLY_AMOUNT);
    if (m) {
      if (!m[3] && !m[1] && !m[4]) return null; // เลขเดี่ยวไม่มีทศนิยม/หน่วยเงิน ไม่เดา
      const v = toNumber(m[2], m[3]);
      return v > 0 && v < 10000000 ? Math.round(v * 100) / 100 : null;
    }
    if (/^\s*#/.test(raw)) return null; // หัวข้อใหม่ = ไม่ใช่ยอดของคำนี้
    if (lineAmounts(line).length) return null; // บรรทัดมีตัวเลขปนข้อความอื่น ไม่เดา
  }
  return null;
}

// คืน { best, candidates } best = ยอดที่น่าจะจ่ายจริง (null ถ้าหาไม่เจอ) candidates = ยอดทั้งหมดที่พบในบรรทัดคำสำคัญ
//  ลำดับความเชื่อ: บรรทัด ยอดสุทธิ/ยอดชำระ > บรรทัดช่องทางชำระ > บรรทัด ยอดรวม/total
function extractTotals(text) {
  const strong = [];
  const pay = [];
  const weak = [];
  const lines = String(text || '').split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = clean(raw);
    if (!line || EXCLUDE.test(line)) return;
    const isStrong = STRONG.test(line);
    const isPay = !isStrong && PAY.test(line);
    if (!isStrong && !isPay && !WEAK.test(line)) return;
    let v = null;
    if (isPay) {
      const m = [...line.matchAll(MONEY2)];
      if (m.length) v = toNumber(m[m.length - 1][0].split('.')[0], `.${m[m.length - 1][0].split('.')[1]}`);
    } else {
      const nums = lineAmounts(line);
      if (nums.length) v = nums[nums.length - 1]; // ตัวเลขสุดท้ายของบรรทัด (ยอดมักอยู่ขวาสุด)
    }
    if (v === null) v = amountBelow(lines, i);
    if (v === null || !(v > 0)) return;
    v = Math.round(v * 100) / 100;
    (isStrong ? strong : isPay ? pay : weak).push(v);
  });
  const pool = strong.length ? strong : pay.length ? pay : weak;
  if (!pool.length) return { best: null, candidates: [] };
  // ใช้ค่าที่พบบ่อยที่สุด ถ้าเท่ากันใช้ค่าที่อยู่ท้ายสุด
  const count = new Map();
  for (const v of pool) count.set(v, (count.get(v) || 0) + 1);
  let best = pool[pool.length - 1];
  for (const v of pool) if (count.get(v) > count.get(best)) best = v;
  return { best, candidates: [...new Set([...strong, ...pay, ...weak])] };
}

const TH_MONTHS = [
  ['ม.ค.', 'มกราคม', 'มกรา'], ['ก.พ.', 'กุมภาพันธ์', 'กุมภา'], ['มี.ค.', 'มีนาคม', 'มีนา'], ['เม.ย.', 'เมษายน', 'เมษา'],
  ['พ.ค.', 'พฤษภาคม', 'พฤษภา'], ['มิ.ย.', 'มิถุนายน', 'มิถุนา'], ['ก.ค.', 'กรกฎาคม', 'กรกฎา'], ['ส.ค.', 'สิงหาคม', 'สิงหา'],
  ['ก.ย.', 'กันยายน', 'กันยา'], ['ต.ค.', 'ตุลาคม', 'ตุลา'], ['พ.ย.', 'พฤศจิกายน', 'พฤศจิกา'], ['ธ.ค.', 'ธันวาคม', 'ธันวา'],
];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MONTH_ALT = TH_MONTHS.flat().sort((a, b) => b.length - a.length).map(esc).join('|');
const monthIndex = (word) => TH_MONTHS.findIndex((names) => names.includes(word)) + 1;

const pad = (n) => String(n).padStart(2, '0');
const addDaysIso = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// ปีในใบเสร็จไทย: 2 หลัก >= 40 = พ.ศ. (69 = 2569 = 2026) น้อยกว่านั้น = ค.ศ. (26 = 2026) / 4 หลัก >= 2400 = พ.ศ.
function toYear(y) {
  const n = Number(y);
  if (y.length === 2) return n >= 40 ? { year: 1957 + n, be: true } : { year: 2000 + n, be: false };
  return n >= 2400 ? { year: n - 543, be: true } : { year: n, be: false };
}

function makeIso(dIn, mIn, yRaw, today) {
  // ใบเสร็จไทยส่วนใหญ่เขียน วัน/เดือน/ปี แต่บางร้าน (เช่น ระบบ POS ต่างประเทศ) เขียน เดือน/วัน/ปี
  // ถ้าตัวที่สองเกิน 12 (เป็นเดือนไม่ได้) และตัวแรกไม่เกิน 12 = แบบ เดือน/วัน แน่นอน สลับให้ (11/22/69 -> 22 พ.ย.)
  // ถ้ากำกวม (ทั้งคู่ไม่เกิน 12) ใช้แบบไทย วัน/เดือน ตามเดิม
  const swap = mIn > 12 && dIn >= 1 && dIn <= 12;
  const d = swap ? mIn : dIn;
  const m = swap ? dIn : mIn;
  const { year, be } = toYear(yRaw);
  const iso = `${year}-${pad(m)}-${pad(d)}`;
  const t = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== iso) return null;
  if (iso > addDaysIso(today, 1) || iso < addDaysIso(today, -800)) return null;
  return { iso, be };
}

// คืนวันที่ทั้งหมดที่พบ (เรียงตามที่ปรากฏ ไม่ซ้ำ) [{ iso, be }]
function extractDates(text, today) {
  const s = String(text || '');
  const found = [];
  const push = (r, index) => { if (r) found.push({ ...r, index }); };
  for (const m of s.matchAll(/(?<!\d)(\d{1,2})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{4}|\d{2})(?!\d)/g)) push(makeIso(Number(m[1]), Number(m[2]), m[3], today), m.index);
  for (const m of s.matchAll(new RegExp(`(?<!\\d)(\\d{1,2})\\s*(${MONTH_ALT})\\s*(\\d{4}|\\d{2})(?!\\d)`, 'g'))) push(makeIso(Number(m[1]), monthIndex(m[2]), m[3], today), m.index);
  for (const m of s.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) push(makeIso(Number(m[3]), Number(m[2]), m[1], today), m.index);
  found.sort((a, b) => a.index - b.index);
  const seen = new Set();
  return found.filter((x) => (seen.has(x.iso) ? false : seen.add(x.iso))).map(({ iso, be }) => ({ iso, be }));
}

// ตัวสำรองเฉพาะใบเสร็จ 7-Eleven: รหัส TID#20261228... มีวันที่ ค.ศ. 8 หลักแรกหลัง TID# (ตรวจเฉพาะเมื่อมีคำบ่งชี้ 7-Eleven/7App/AllCafe)
function extractSevenElevenTidDate(text, today) {
  const s = String(text || '');
  if (!/7-?eleven|7\s*app|all\s*cafe/i.test(s)) return null;
  for (const m of s.matchAll(/TID#\s*(\d{4})(\d{2})(\d{2})\d{8,}/gi)) {
    const iso = `${m[1]}-${m[2]}-${m[3]}`;
    const t = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== iso) continue;
    if (iso > addDaysIso(today, 1) || iso < addDaysIso(today, -800)) continue;
    return { iso, be: false };
  }
  return null;
}

module.exports = { extractTotals, extractDates, extractSevenElevenTidDate };

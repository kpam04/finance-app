// นำเข้ารายการจากไฟล์ CSV / Excel / ข้อมูลที่วาง / Google Sheets
// ทุกฟังก์ชันในไฟล์นี้เป็นฟังก์ชันล้วน (ไม่เรียก API) ใช้ทดสอบได้ง่าย ส่วนหน้าจออยู่ที่ pages/ImportTransactions.jsx
import { matchCategoryByKeyword, autoCategorize } from './autoCategorize.js';

export const MAX_ROWS = 500;
export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_NOTE = 200;
const MAX_AMOUNT = 100000000;

// ---------- ข้อความ → ตาราง ----------

// แยกข้อความ CSV / TSV (เดาตัวคั่นจาก , แท็บ ; ที่อยู่นอกเครื่องหมายคำพูด) รองรับช่องที่ครอบด้วย "..."
export function parseDelimited(text) {
  const s = String(text || '').replace(/^﻿/, '');
  const sample = s.split(/\r?\n/).filter((l) => l.trim()).slice(0, 10);
  const count = (line, ch) => { let n = 0; let q = false; for (const c of line) { if (c === '"') q = !q; else if (c === ch && !q) n += 1; } return n; };
  const delims = ['\t', ',', ';'];
  const score = (d) => sample.reduce((t, l) => t + count(l, d), 0);
  const delim = delims.reduce((best, d) => (score(d) > score(best) ? d : best), '\t');
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i += 1; } else q = false; } else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return trimGrid(rows);
}

// ตัดแถวว่างท้ายตาราง และทำให้ทุกแถวยาวเท่ากัน
export function trimGrid(rows) {
  const isEmpty = (r) => !r || r.every((v) => v === '' || v === null || v === undefined || String(v).trim() === '');
  const out = rows.map((r) => (r || []).map((v) => (v === null || v === undefined ? '' : v)));
  while (out.length && isEmpty(out[out.length - 1])) out.pop();
  let width = 0;
  for (const r of out) {
    let w = r.length;
    while (w > 0 && String(r[w - 1]).trim() === '') w -= 1;
    width = Math.max(width, w);
  }
  return out.map((r) => { const x = r.slice(0, width); while (x.length < width) x.push(''); return x; });
}

// ถอดรหัสไฟล์ข้อความ: UTF-8 ก่อน ถ้าไม่ใช่ลองรหัสภาษาไทยของ Windows (ไฟล์ CSV เก่าจาก Excel)
export function decodeText(buf) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    try { return new TextDecoder('windows-874').decode(buf); } catch { return new TextDecoder('utf-8').decode(buf); }
  }
}

// ---------- ค่าในช่อง ----------

const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
const norm = (v) => str(v).toLowerCase().replace(/[\s_.\-/()]+/g, '');

const TH_MONTHS = [
  ['มกราคม', 'มค', 'ม.ค.', 'jan', 'january'],
  ['กุมภาพันธ์', 'กพ', 'ก.พ.', 'feb', 'february'],
  ['มีนาคม', 'มีค', 'มี.ค.', 'mar', 'march'],
  ['เมษายน', 'เมย', 'เม.ย.', 'apr', 'april'],
  ['พฤษภาคม', 'พค', 'พ.ค.', 'may'],
  ['มิถุนายน', 'มิย', 'มิ.ย.', 'jun', 'june'],
  ['กรกฎาคม', 'กค', 'ก.ค.', 'jul', 'july'],
  ['สิงหาคม', 'สค', 'ส.ค.', 'aug', 'august'],
  ['กันยายน', 'กย', 'ก.ย.', 'sep', 'sept', 'september'],
  ['ตุลาคม', 'ตค', 'ต.ค.', 'oct', 'october'],
  ['พฤศจิกายน', 'พย', 'พ.ย.', 'nov', 'november'],
  ['ธันวาคม', 'ธค', 'ธ.ค.', 'dec', 'december'],
];
const MONTH_WORDS = TH_MONTHS.map((names) => names.map((n) => n.toLowerCase().replace(/\./g, '')));
// ชื่อเดือน → 1-12 (ไม่ใช่ชื่อเดือนคืน 0)
// คำสะกดที่พบบ่อย: กรกฏาคม (ฏ แทน ฎ), พฤษจิกายน (ษ แทน ศ)
const MONTH_TYPOS = { 'กรกฏาคม': 7, 'กรกฏ': 7, 'กฏ': 7, 'พฤษจิกายน': 11, 'พฤษจิกา': 11 };
export function monthOf(word) {
  const w = str(word).toLowerCase().replace(/\./g, '').replace(/\s+/g, '');
  if (!w) return 0;
  for (let i = 0; i < 12; i += 1) if (MONTH_WORDS[i].includes(w)) return i + 1;
  if (MONTH_TYPOS[w]) return MONTH_TYPOS[w];
  const fixed = w.replace(/ฏ/g, 'ฎ');
  for (let i = 0; i < 12; i += 1) if (MONTH_WORDS[i].includes(fixed)) return i + 1;
  return 0;
}

// ปีจากชื่อแท็บ/ชื่อไฟล์ เช่น "ปี2025" / "2569" / "Budget 2026" → ค.ศ. หรือ null
export function yearFromName(name) {
  const m = str(name).match(/(?:^|\D)(\d{4})(?:\D|$)/);
  if (!m) return null;
  const y = Number(m[1]) >= 2400 ? Number(m[1]) - 543 : Number(m[1]);
  return y >= 2000 && y <= 2100 ? y : null;
}

const pad = (n) => String(n).padStart(2, '0');
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const isoOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

// ปีที่เขียนมา → ค.ศ. 4 หลัก (พ.ศ. ลบ 543 / ปี 2 หลักดูว่าใกล้ พ.ศ. หรือ ค.ศ. ปัจจุบันมากกว่า)
export function fullYear(y, now = new Date()) {
  let n = Number(y);
  if (!Number.isFinite(n)) return null;
  if (n >= 2400) return n - 543;
  if (n >= 1000) return n;
  const ce = now.getFullYear();
  const be2 = (ce + 543) % 100;
  const ce2 = ce % 100;
  if (n >= be2 - 15 && n <= be2 + 1) return 2500 + n - 543;
  if (n >= ce2 - 15 && n <= ce2 + 1) return 2000 + n;
  return null;
}

// ลำดับวันในวันที่แบบตัวเลข: dmy = วัน/เดือน/ปี (ค่าปกติของไทย), mdy = เดือน/วัน/ปี, ymd = ปี-เดือน-วัน
const NUM_DATE = /^(\d{1,4})[/.\-](\d{1,2})[/.\-](\d{1,4})/;

// เดารูปแบบวันที่ของทั้งคอลัมน์: ถ้ามีค่าตัวแรกเกิน 12 = วันขึ้นก่อน, ตัวที่สองเกิน 12 = เดือนขึ้นก่อน
export function guessDateOrder(values) {
  let dmy = 0;
  let mdy = 0;
  let ymd = 0;
  for (const v of values) {
    const m = str(v).match(NUM_DATE);
    if (!m) continue;
    if (m[1].length === 4) { ymd += 1; continue; }
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 12 && b <= 12) dmy += 1;
    else if (b > 12 && a <= 12) mdy += 1;
  }
  if (ymd && !dmy && !mdy) return 'ymd';
  return mdy > 0 && dmy === 0 ? 'mdy' : 'dmy';
}

// ค่าวันที่ 1 ช่อง → 'YYYY-MM-DD' หรือ null
export function parseDateCell(v, order = 'dmy', now = new Date()) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return isoOf(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === 'number') {
    // เลขวันที่ของ Excel (นับวันจาก 30 ธ.ค. 1899)
    if (v < 20000 || v > 80000) return null;
    const d = new Date(Math.round((Math.floor(v) - 25569) * 86400000));
    return isoOf(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const s = str(v);
  if (!s) return null;
  if (/^\d{5}(\.\d+)?$/.test(s)) return parseDateCell(Number(s), order, now);
  let y;
  let m;
  let d;
  const num = s.match(NUM_DATE);
  if (num) {
    if (num[1].length === 4) { y = num[1]; m = num[2]; d = num[3]; }
    else if (order === 'mdy') { m = num[1]; d = num[2]; y = num[3]; }
    else { d = num[1]; m = num[2]; y = num[3]; }
  } else {
    // "1 พ.ย. 69" / "1 พฤศจิกายน 2569" / "01 Nov 2026" / "Nov 1, 2026"
    const t = s.replace(/,/g, ' ').replace(/\s+/g, ' ');
    const a = t.match(/^(\d{1,2})\s*([^\d\s]+)\s*(\d{2,4})/);
    const b = t.match(/^([^\d\s]+)\s*(\d{1,2})\s+(\d{2,4})/);
    if (a && monthOf(a[2])) { d = a[1]; m = monthOf(a[2]); y = a[3]; }
    else if (b && monthOf(b[1])) { m = monthOf(b[1]); d = b[2]; y = b[3]; }
    else return null;
  }
  const yy = fullYear(y, now);
  const mm = Number(m);
  const dd = Number(d);
  if (!yy || yy < 2000 || yy > 2100 || !(mm >= 1 && mm <= 12) || !(dd >= 1 && dd <= daysIn(yy, mm))) return null;
  return isoOf(yy, mm, dd);
}

// ค่าจำนวนเงิน 1 ช่อง → { value (ค่าบวก), sign: -1 | 1 | 0 } / ช่องว่างคืน null / อ่านไม่ได้คืน { error }
export function parseAmountCell(v) {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return { error: true };
    if (v === 0) return null;
    return { value: Math.round(Math.abs(v) * 100) / 100, sign: v < 0 ? -1 : 0 };
  }
  let s = str(v);
  if (!s || s === '-' || s === '–') return null;
  let sign = 0;
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1); }
  s = s.replace(/฿|บาท|thb/gi, '').replace(/[\s,]/g, '');
  if (/^-/.test(s) || /-$/.test(s)) { sign = -1; s = s.replace(/^-|-$/g, ''); }
  else if (/^\+/.test(s)) { sign = 1; s = s.slice(1); }
  if (!/^\d+(\.\d+)?$/.test(s)) return { error: true };
  const n = Math.round(Number(s) * 100) / 100;
  if (n === 0) return null;
  return { value: n, sign };
}

// ค่าในคอลัมน์ "ประเภท" → income / expense / saving (รายการออมจากไฟล์ส่งออกของแอปนี้) / null
export function parseTypeCell(v) {
  const s = norm(v);
  if (!s) return null;
  if (/^(ออม|saving)$/.test(s) || /^ปรับยอด/.test(s)) return 'saving'; // รายการออม/ปรับยอดจากไฟล์ส่งออกของแอปนี้ (ข้าม)
  if (/(รายรับ|^รับ|income|เงินเข้า|ฝาก|deposit|credit|^cr$|โอนเข้า|รับโอน)/.test(s)) return 'income';
  if (/(รายจ่าย|^จ่าย|expense|เงินออก|ถอน|withdraw|debit|^dr$|ชำระ|โอนออก|ซื้อ|payment)/.test(s)) return 'expense';
  return null;
}

// ---------- หัวตาราง ----------

export const ROLES = ['date', 'amount', 'out', 'in', 'type', 'category', 'desc', 'skip'];
export const ROLE_LABEL = {
  date: 'วันที่',
  amount: 'จำนวนเงิน',
  out: 'จำนวนเงิน (จ่าย)',
  in: 'จำนวนเงิน (รับ)',
  type: 'รับ/จ่าย',
  category: 'หมวด',
  desc: 'รายละเอียด',
  skip: 'ข้อมูลอื่น ไม่ใช้',
};

// คำในหัวคอลัมน์ → บทบาท พร้อมน้ำหนัก (ใช้ตัดสินเมื่อหลายคอลัมน์แย่งบทบาทเดียวกัน)
const HEADER_RULES = [
  ['skip', 9, /(คงเหลือ|balance|ยอดยก|เลขที่|เลขบัญชี|account|ref|อ้างอิง|เวลา$|^time$|ช่องทาง|channel|สาขา|branch)/],
  ['date', 8, /(วันที่|^date|transactiondate|postingdate|วันเดือนปี|วันทำรายการ)/],
  ['out', 8, /(ถอน|withdraw|เดบิต|debit|เงินออก|moneyout|^จ่าย$|รายจ่าย$|^out$)/],
  ['in', 8, /(ฝาก|deposit|เครดิต|credit|เงินเข้า|moneyin|^รับ$|รายรับ$|^in$)/],
  ['type', 7, /(ประเภท|^type$|รับจ่าย|รายรับรายจ่าย|ชนิด)/],
  ['category', 7, /(หมวด|category)/],
  ['amount', 6, /(จำนวนเงิน|amount|ยอดเงิน|^ยอด|^จำนวน|ราคา|^เงิน$|value|^บาท$)/],
  ['desc', 6, /(รายละเอียด|description|details?$|บันทึกช่วยจำ|note|memo|หมายเหตุ|ชื่อร้าน|ร้าน|merchant|payee)/],
  ['desc', 3, /(^รายการ$|transaction$|^item$|^ชื่อ|title)/],
];

export function headerRole(text) {
  const n = norm(text);
  if (!n) return null;
  for (const [role, weight, re] of HEADER_RULES) if (re.test(n)) return { role, weight };
  return null;
}

// หาแถวหัวตาราง (ไฟล์ธนาคารมักมีชื่อบัญชี/ช่วงวันที่อยู่ด้านบนหลายบรรทัด) คืน index หรือ -1 เมื่อไม่มีหัวตาราง
export function findHeaderRow(grid) {
  let best = -1;
  let bestScore = 0;
  const limit = Math.min(grid.length, 30);
  for (let i = 0; i < limit; i += 1) {
    const roles = new Set();
    for (const c of grid[i]) { const h = headerRole(c); if (h && h.role !== 'skip') roles.add(h.role); }
    const score = roles.size + (roles.has('date') ? 1 : 0) + (roles.has('amount') || roles.has('out') || roles.has('in') ? 1 : 0);
    if (roles.size >= 2 && score > bestScore) { best = i; bestScore = score; }
  }
  return best;
}

const looksDate = (v) => parseDateCell(v, 'dmy') !== null || parseDateCell(v, 'mdy') !== null;
const looksAmount = (v) => { const a = parseAmountCell(v); return !!a && !a.error; };

// เดาบทบาทของแต่ละคอลัมน์จากหัวตาราง แล้วเติมจากเนื้อหา (คอลัมน์ที่เป็นวันที่ / ตัวเลข) เมื่อหัวตารางบอกไม่ได้
export function guessColumns(grid, headerIdx) {
  const width = grid[0] ? grid[0].length : 0;
  const body = grid.slice(headerIdx + 1).slice(0, 40);
  const roles = Array(width).fill('skip');
  const weight = Array(width).fill(0);
  if (headerIdx >= 0) {
    grid[headerIdx].forEach((h, i) => { const r = headerRole(h); if (r) { roles[i] = r.role; weight[i] = r.weight; } });
  }
  // บทบาทเดียวกันหลายคอลัมน์: เก็บคอลัมน์ที่น้ำหนักมากกว่า (เท่ากันเก็บคอลัมน์แรก) ที่เหลือเป็น "ไม่ใช้"
  for (const role of ROLES.filter((r) => r !== 'skip')) {
    const idx = roles.map((r, i) => (r === role ? i : -1)).filter((i) => i >= 0);
    if (idx.length > 1) {
      const keep = idx.reduce((a, b) => (weight[b] > weight[a] ? b : a));
      idx.forEach((i) => { if (i !== keep) roles[i] = 'skip'; });
    }
  }
  const filled = (i, test) => {
    const vals = body.map((r) => r[i]).filter((v) => str(v) !== '');
    return vals.length > 0 && vals.filter(test).length / vals.length >= 0.7;
  };
  const free = (i) => roles[i] === 'skip' && weight[i] === 0;
  if (!roles.includes('date')) {
    const i = roles.findIndex((_, k) => free(k) && filled(k, looksDate));
    if (i >= 0) roles[i] = 'date';
  }
  if (!roles.includes('amount') && !roles.includes('out') && !roles.includes('in')) {
    const i = roles.findIndex((_, k) => free(k) && filled(k, looksAmount));
    if (i >= 0) roles[i] = 'amount';
  }
  if (!roles.includes('desc')) {
    const i = roles.findIndex((_, k) => free(k) && filled(k, (v) => !looksAmount(v) && !looksDate(v)));
    if (i >= 0) roles[i] = 'desc';
  }
  return roles;
}

// การจับคู่ใช้ได้ไหม (ต้องมีวันที่ และจำนวนเงินอย่างน้อย 1 แบบ) คืนข้อความเตือน หรือ ''
export function mappingProblem(roles) {
  if (!roles.includes('date')) return 'ยังไม่ได้เลือกคอลัมน์วันที่';
  if (!roles.includes('amount') && !roles.includes('out') && !roles.includes('in')) return 'ยังไม่ได้เลือกคอลัมน์จำนวนเงิน';
  return '';
}

// ---------- หมวด ----------

const catKey = (s) => str(s).toLowerCase().replace(/\s+/g, '');

// เลือกหมวดของ 1 รายการ: ชื่อหมวดในไฟล์ → รายละเอียดเดียวกับที่เคยบันทึก → คำสำคัญ → หมวดสำรอง (อื่นๆ / รายได้เสริม)
// source: file | history | auto | fallback
export function pickCategory({ type, note, fileCategory }, categories, history) {
  const own = categories.filter((c) => c.type === type && !c.hidden);
  if (fileCategory) {
    const k = catKey(fileCategory);
    const hit = own.find((c) => catKey(c.name) === k);
    if (hit) return { category_id: hit.category_id, source: 'file' };
  }
  if (note) {
    const h = history && history.get(`${type}|${catKey(note)}`);
    if (h && own.some((c) => c.category_id === h)) return { category_id: h, source: 'history' };
    const kw = matchCategoryByKeyword(note, own, type);
    if (kw) return { category_id: kw, source: 'auto' };
  }
  return { category_id: autoCategorize('', own, type), source: 'fallback' };
}

// ประวัติจาก API [{ note, type, category_id }] → Map สำหรับ pickCategory
export const MONTH_TOTAL_SUFFIX = ' (ยอดรวมทั้งเดือน)';
const stripSuffix = (s) => str(s).replace(/\s*\(ยอดรวมทั้งเดือน\)$/, '');
export function historyMap(rows) {
  const m = new Map();
  for (const r of rows || []) {
    const k = `${r.type}|${catKey(stripSuffix(r.note))}`;
    if (!m.has(k)) m.set(k, r.category_id);
  }
  return m;
}

// ---------- แบบรายการรายวัน ----------

const TOTAL_ROW = /^(รวม|ยอดรวม|total|ยอดยกมา|ยอดยกไป|ยอดคงเหลือ|คงเหลือ|openingbalance|closingbalance|balancebf|balancecf)/;
const cleanNote = (s) => Array.from(str(s).replace(/\s+/g, ' ')).slice(0, MAX_NOTE).join('');

// แปลงตารางเป็นรายการ ตามบทบาทคอลัมน์ที่เลือก
// opts: { headerIdx, roles, dateOrder, defaultType, categories, history }
// คืน { items, skipped } — items[i] = { id, date, type, amount, note, category_id, catSource, errors[], raw }
export function buildRowItems(grid, opts) {
  const { headerIdx, roles, dateOrder, defaultType = 'expense', categories = [], history = new Map() } = opts;
  const col = (role) => roles.indexOf(role);
  const cDate = col('date'); const cAmt = col('amount'); const cOut = col('out'); const cIn = col('in');
  const cType = col('type'); const cCat = col('category'); const cDesc = col('desc');
  const body = grid.slice(headerIdx + 1);
  // ถ้าคอลัมน์จำนวนเงินมีค่าติดลบ: ค่าบวก = รายรับ
  const signed = cAmt >= 0 && body.some((r) => { const a = parseAmountCell(r[cAmt]); return a && a.sign === -1; });
  const items = [];
  let skipped = 0;
  body.forEach((r, i) => {
    if (r.every((v) => str(v) === '')) return;
    const desc = cDesc >= 0 ? str(r[cDesc]) : '';
    const first = str(r.find((v) => str(v) !== ''));
    const amt = cAmt >= 0 ? parseAmountCell(r[cAmt]) : null;
    const out = cOut >= 0 ? parseAmountCell(r[cOut]) : null;
    const inn = cIn >= 0 ? parseAmountCell(r[cIn]) : null;
    const dateRaw = cDate >= 0 ? r[cDate] : '';
    const date = parseDateCell(dateRaw, dateOrder);
    // แถวที่ไม่มีจำนวนเงินเลย (เช่น ยอดยกมา) หรือแถวสรุป: ข้ามเงียบ ๆ
    if (!amt && !out && !inn) { skipped += 1; return; }
    if (TOTAL_ROW.test(norm(desc || first)) && !date) { skipped += 1; return; }
    const errors = [];
    let type = null;
    let amount = null;
    const fileType = cType >= 0 ? parseTypeCell(r[cType]) : null;
    if (fileType === 'saving' || (cCat >= 0 && str(r[cCat]) === 'การออม')) { skipped += 1; return; } // รายการออม นำเข้าไม่ได้
    const good = (a) => a && !a.error;
    if (good(out) && !good(inn)) { type = 'expense'; amount = out.value; }
    else if (good(inn) && !good(out)) { type = 'income'; amount = inn.value; }
    else if (good(out) && good(inn)) errors.push('มีทั้งยอดรับและยอดจ่ายในแถวเดียว');
    else if (good(amt)) {
      amount = amt.value;
      type = fileType || (amt.sign === -1 ? 'expense' : signed || amt.sign === 1 ? 'income' : defaultType);
    } else errors.push('จำนวนเงินไม่ถูกต้อง');
    if (!type) type = fileType || defaultType;
    if (amount !== null && amount > MAX_AMOUNT) { errors.push('จำนวนเงินเกิน 100 ล้านบาท'); amount = null; }
    if (!date) errors.push(str(dateRaw) ? 'วันที่ไม่ถูกต้อง' : 'ไม่มีวันที่');
    const note = cleanNote(desc);
    const cat = pickCategory({ type, note, fileCategory: cCat >= 0 ? r[cCat] : '' }, categories, history);
    items.push({
      id: `r${headerIdx + 2 + i}`,
      line: headerIdx + 2 + i,
      date, dateRaw: str(dateRaw), type, amount, note,
      category_id: cat.category_id, catSource: cat.source,
      errors,
    });
  });
  return { items, skipped };
}

// ---------- แบบตารางสรุปรายเดือน ----------
// หัวคอลัมน์เป็นชื่อเดือน (ธันวาคม / ธ.ค. 69 / Dec) คอลัมน์แรกเป็นชื่อรายการ แต่ละช่องเป็นยอดรวมของเดือน

// ชื่อเดือนในหัวคอลัมน์ → { month, year|null }
export function monthHeader(v) {
  const s = str(v);
  if (!s) return null;
  const m = s.match(/^([^\d]+?)\s*(\d{2,4})?$/);
  if (!m) return null;
  const month = monthOf(m[1]);
  if (!month) return null;
  return { month, year: m[2] ? fullYear(m[2]) : null };
}

const SECTION_INCOME = /(รายรับ|รายได้|income|เงินเข้า)/;
const SECTION_EXPENSE = /(รายจ่าย|ค่าใช้จ่าย|expense|เงินออก)/;
const NET_ROW = /^(คงเหลือ|เหลือ|ยอดคงเหลือ|เงินเหลือ|balance|net|สุทธิ|กำไร|ขาดทุน)/;

// ตรวจว่าเป็นตารางสรุปรายเดือนไหม คืน { headerIdx, labelCol, months: [{ col, month, year }] } หรือ null
export function detectMonthly(grid) {
  const limit = Math.min(grid.length, 15);
  for (let i = 0; i < limit; i += 1) {
    const months = [];
    grid[i].forEach((v, col) => { const h = monthHeader(v); if (h) months.push({ col, ...h }); });
    if (!months.length) continue;
    // ถ้ามีคอลัมน์วันที่ในแถวเดียวกัน ถือว่าเป็นตารางรายการรายวัน
    if (grid[i].some((v) => { const h = headerRole(v); return h && h.role === 'date'; })) return null;
    const labelCol = grid[i].findIndex((v, c) => !months.some((m) => m.col === c));
    if (labelCol < 0 || labelCol > months[0].col) continue;
    const body = grid.slice(i + 1);
    const labelled = body.filter((r) => str(r[labelCol]) !== '');
    const numeric = body.filter((r) => months.some((m) => looksAmount(r[m.col])));
    if (labelled.length >= 2 && numeric.length >= 1) return { headerIdx: i, labelCol, months };
  }
  return null;
}

// ปีเริ่มต้นของเดือนที่ไม่ระบุปี: เดือนที่ยังมาไม่ถึงของปีนี้ = ปีที่แล้ว
export function defaultYearFor(month, now = new Date()) {
  return month > now.getMonth() + 1 ? now.getFullYear() - 1 : now.getFullYear();
}

// opts: { detect, year (ค.ศ. ใช้เมื่อหัวคอลัมน์ไม่มีปี), day: 'first' | 'last', defaultType, categories, history }
// คืน { items, rows (สำหรับแสดงตัวอย่าง), checks (ตรวจกับแถวรวม) }
export function buildMonthlyItems(grid, opts) {
  const { detect, year, day = 'first', defaultType = 'expense', categories = [], history = new Map(), overrides = {} } = opts;
  const { headerIdx, labelCol, months } = detect;
  const dateFor = (m) => {
    const y = m.year || year;
    return isoOf(y, m.month, day === 'last' ? daysIn(y, m.month) : 1);
  };
  const rows = [];
  let section = null;
  let block = [];
  const blocks = [];
  grid.slice(headerIdx + 1).forEach((r, i) => {
    const label = str(r[labelCol]);
    const n = norm(label);
    const vals = months.map((m) => parseAmountCell(r[m.col]));
    const hasNum = vals.some((v) => v && !v.error);
    if (!label && !hasNum) return;
    const line = headerIdx + 2 + i;
    if (NET_ROW.test(n)) { rows.push({ line, label, kind: 'net', vals }); return; }
    if (/^(รวม|ยอดรวม|total|sum)/.test(n)) {
      // แถวรวมปิดกลุ่ม: ประเภทของกลุ่มดูจากชื่อแถวรวม (รวมรายรับ / รวมรายจ่าย)
      const t = SECTION_INCOME.test(n) ? 'income' : SECTION_EXPENSE.test(n) ? 'expense' : section;
      const row = { line, label, kind: 'total', type: t, vals };
      blocks.push({ rows: block, type: t, total: row });
      rows.push(row);
      block = [];
      section = null;
      return;
    }
    if (!hasNum && (SECTION_INCOME.test(n) || SECTION_EXPENSE.test(n)) && label.length <= 20) {
      section = SECTION_INCOME.test(n) ? 'income' : 'expense';
      rows.push({ line, label, kind: 'section', type: section });
      return;
    }
    // แถวไม่มีชื่อในคอลัมน์แรก: ใช้ข้อความในช่องอื่นของแถว (เช่น ชื่อที่จดไว้คอลัมน์ขวาสุด) ถ้าไม่มีใช้ "ไม่มีชื่อ (แถว n)"
    let name = label;
    let unnamed = false;
    if (!name && hasNum) {
      const alt = r.find((v, c) => c !== labelCol && !months.some((m) => m.col === c) && str(v) && !looksAmount(v));
      name = alt ? str(alt) : `ไม่มีชื่อ (แถว ${line})`;
      unnamed = !alt;
    }
    const row = { line, label: name, unnamed, kind: hasNum ? 'item' : 'empty', type: section, vals };
    rows.push(row);
    if (hasNum) block.push(row);
  });
  if (block.length) blocks.push({ rows: block, type: section, total: null });
  for (const b of blocks) for (const row of b.rows) row.type = row.type || b.type;
  const items = [];
  const checks = [];
  for (const row of rows) {
    if (row.kind !== 'item') continue;
    // ไม่รู้ประเภทจากกลุ่ม: ลองเดาจากชื่อรายการ ไม่ได้ใช้ค่าเริ่มต้นที่ผู้ใช้เลือก
    if (!row.type) {
      const asIncome = matchCategoryByKeyword(row.label, categories.filter((c) => c.type === 'income'), 'income');
      row.type = asIncome ? 'income' : defaultType;
    }
    // ผู้ใช้เลือกประเภท/หมวดของแถวนี้ไว้ในขั้นจับคู่ (overrides[line] = { type?, category_id? })
    const ov = overrides[row.line] || {};
    if (ov.type === 'income' || ov.type === 'expense') row.type = ov.type;
    const note = cleanNote(`${row.label}${MONTH_TOTAL_SUFFIX}`);
    const guess = row.unnamed ? { category_id: autoCategorize('', categories.filter((c) => c.type === row.type && !c.hidden), row.type), source: 'fallback' } : pickCategory({ type: row.type, note: cleanNote(row.label) }, categories, history);
    const userCat = ov.category_id && categories.some((c) => c.category_id === ov.category_id && c.type === row.type) ? ov.category_id : null;
    const cat = userCat ? { category_id: userCat, source: 'user' } : guess;
    row.category_id = cat.category_id;
    row.catSource = cat.source;
    row.catGuess = guess.category_id;
    months.forEach((m, k) => {
      const v = row.vals[k];
      if (!v) return;
      const errors = [];
      if (v.error) errors.push('จำนวนเงินไม่ถูกต้อง');
      else if (v.value > MAX_AMOUNT) errors.push('จำนวนเงินเกิน 100 ล้านบาท');
      items.push({
        id: `m${row.line}_${m.col}`,
        line: row.line,
        date: dateFor(m), dateRaw: '', type: row.type,
        amount: v.error ? null : v.value, note,
        category_id: cat.category_id, catSource: cat.source, catGuess: guess.category_id, errors, monthTotal: true,
      });
    });
  }
  for (const b of blocks) {
    if (!b.total) continue;
    months.forEach((m, k) => {
      const t = b.total.vals[k];
      if (!t || t.error) return;
      // นับเฉพาะแถวประเภทเดียวกับแถวรวม (กลุ่มที่ไม่มีแถว "รวมรายรับ" คั่น อาจมีรายรับปนอยู่ด้านบน)
      const sum = b.rows.filter((r) => !b.type || r.type === b.type).reduce((s, r) => s + (r.vals[k] && !r.vals[k].error ? r.vals[k].value : 0), 0);
      checks.push({ label: b.total.label, month: m.month, expected: t.value, got: Math.round(sum * 100) / 100, ok: Math.abs(sum - t.value) < 0.01 });
    });
  }
  return { items, rows, checks };
}

// ---------- รายการซ้ำ ----------

const dupKey = (date, type, amount) => `${date}|${type}|${Number(amount).toFixed(2)}`;

// ติดป้าย "อาจซ้ำ": วัน + ประเภท + ยอดตรงกับรายการที่มีอยู่แล้ว หรือซ้ำกันเองในไฟล์ (ต้องรายละเอียดเหมือนกันด้วย)
// existing: [{ date, type, amount, category_name }]
export function markDuplicates(items, existing) {
  const have = new Map();
  for (const e of existing || []) {
    const k = dupKey(e.date, e.type, e.amount);
    if (!have.has(k)) have.set(k, e);
  }
  const seen = new Set();
  return items.map((it) => {
    if (!it.date || it.amount === null || it.errors.length) return { ...it, dupOf: null, dupInFile: false };
    const k = dupKey(it.date, it.type, it.amount);
    const fk = `${k}|${catKey(it.note)}`;
    const dupInFile = seen.has(fk);
    seen.add(fk);
    return { ...it, dupOf: have.get(k) || null, dupInFile };
  });
}

// สถานะของรายการ: error = ต้องแก้ก่อน / dup = อาจซ้ำ / ok
export function statusOf(it) {
  if (it.errors && it.errors.length) return 'error';
  if (it.future) return 'future';
  if (it.dupOf || it.dupInFile || it.dupMonth) return 'dup';
  return 'ok';
}

// รายการในอนาคต (มักเป็นแผนล่วงหน้า): รายวัน = หลังวันนี้ / ยอดรวมทั้งเดือน = เดือนหลังเดือนนี้
export function markFuture(items, todayIso) {
  const month = todayIso.slice(0, 7);
  return items.map((it) => ({ ...it, future: !!it.date && (it.monthTotal ? it.date.slice(0, 7) > month : it.date > todayIso) }));
}

// เดือนที่อาจนับซ้ำระหว่างแท็บรายวันกับแท็บสรุปรายเดือน
// stats จาก API: { 'YYYY-MM': { count (รายการปกติ), month_total (ยอดรวมทั้งเดือนที่นำเข้า) } }
// monthly = นำเข้ายอดรวมทั้งเดือน แต่เดือนนั้นมีรายการปกติอยู่แล้ว / rows = นำเข้ารายการรายวัน แต่เดือนนั้นมียอดรวมทั้งเดือนอยู่แล้ว
export function conflictMonths(mode, keys, stats) {
  const out = {};
  for (const k of keys) {
    const st = stats && stats[k];
    if (!st) continue;
    if (mode === 'monthly' && st.count > 0) out[k] = { count: st.count, kind: 'rows' };
    if (mode === 'rows' && st.month_total > 0) out[k] = { count: st.month_total, kind: 'monthly' };
  }
  return out;
}
export const monthKeysOf = (items) => [...new Set(items.map((i) => i.date && i.date.slice(0, 7)).filter(Boolean))].sort();
export function markMonthConflicts(items, conflicts) {
  return items.map((it) => ({ ...it, dupMonth: (it.date && conflicts[it.date.slice(0, 7)]) || null }));
}

// ---------- หลายแท็บ / หลายชีต ----------

// สรุปแท็บ 1 แท็บ: kind = empty | monthly | rows | other, label สำหรับช่องเลือก, months = เดือนที่มีข้อมูล
export function sheetSummary(grid, now = new Date(), name = '') {
  const g = grid || [];
  if (!g.length || g.every((r) => r.every((v) => str(v) === ''))) return { kind: 'empty', label: 'ว่าง', months: [] };
  const d = detectMonthly(g);
  if (d) {
    const ny = yearFromName(name);
    const months = d.months.map((m) => `${m.year || ny || defaultYearFor(m.month, now)}-${pad(m.month)}`);
    return { kind: 'monthly', label: `สรุปรายเดือน ${d.months.length} เดือน`, months: [...new Set(months)].sort() };
  }
  const h = findHeaderRow(g);
  const roles = guessColumns(g, h);
  if (mappingProblem(roles)) return { kind: 'other', label: `${Math.max(0, g.length - h - 1)} แถว`, months: [] };
  const dc = roles.indexOf('date');
  const order = guessDateOrder(g.slice(h + 1).map((r) => r[dc]));
  const { items } = buildRowItems(g, { headerIdx: h, roles, dateOrder: order });
  return { kind: 'rows', label: `รายการรายวัน ${items.length} แถว`, months: monthKeysOf(items) };
}

// ความคล้ายของ 2 ตาราง (ดูเฉพาะข้อความที่ไม่ใช่ตัวเลข 15 แถวแรก) ใช้หาแท็บที่ตรงกับเลขแท็บในลิงก์
function textCells(grid) {
  const set = new Set();
  for (const r of (grid || []).slice(0, 15)) for (const v of r) { const t = str(v); if (t && !/^[\d\s.,\-/:()฿+]+$/.test(t)) set.add(t.toLowerCase()); }
  return set;
}
export function gridSimilarity(a, b) {
  const A = textCells(a);
  const B = textCells(b);
  if (!A.size || !B.size) return 0;
  let both = 0;
  for (const t of A) if (B.has(t)) both += 1;
  return both / (A.size + B.size - both);
}

// แท็บเริ่มต้น: ตรงกับแท็บในลิงก์ → ชื่อมีเดือน/ปีปัจจุบัน → แท็บแรกที่ไม่ว่าง
// sheets: [{ name, summary, grid }] คืน { name, reason: 'link' | 'name' | 'first' }
export function pickDefaultSheet(sheets, { linkGrid = null, now = new Date() } = {}) {
  const usable = sheets.filter((s) => s.summary.kind !== 'empty');
  if (!usable.length) return { name: sheets[0] ? sheets[0].name : '', reason: 'first' };
  if (linkGrid) {
    let best = null;
    let bestScore = 0.5;
    for (const s of usable) { const sc = gridSimilarity(linkGrid, s.grid); if (sc > bestScore) { best = s; bestScore = sc; } }
    if (best) return { name: best.name, reason: 'link' };
  }
  const ce = String(now.getFullYear());
  const be = String(now.getFullYear() + 543);
  const mi = now.getMonth();
  const nm = (s) => s.name.toLowerCase().replace(/[\s.]/g, '');
  const hasMonth = (s) => MONTH_WORDS[mi].some((w) => w.length >= 3 && nm(s).includes(w));
  const hasYear = (s) => nm(s).includes(ce) || nm(s).includes(be);
  const hit = usable.find((s) => hasMonth(s) && hasYear(s)) || usable.find(hasMonth) || usable.find(hasYear);
  if (hit) return { name: hit.name, reason: 'name' };
  return { name: usable[0].name, reason: 'first' };
}

// ช่วงวันที่ของรายการ (ใช้ขอรายการเดิมมาตรวจซ้ำ)
export function dateRange(items) {
  const ds = items.map((i) => i.date).filter(Boolean).sort();
  return ds.length ? { start: ds[0], end: ds[ds.length - 1] } : null;
}

// ---------- ลิงก์ Google Sheets ----------

export function isSheetUrl(s) {
  try {
    const u = new URL(str(s));
    return u.protocol === 'https:' && u.hostname === 'docs.google.com' && /^\/spreadsheets\/d\//.test(u.pathname);
  } catch {
    return false;
  }
}

// ---------- ไฟล์ตัวอย่าง ----------

export const SAMPLE_CSV = [
  'วันที่,ประเภท,หมวดหมู่,จำนวนเงิน,บันทึกช่วยจำ',
  '2026-11-01,รายจ่าย,อาหาร,65.00,ข้าวมันไก่',
  '2026-11-01,รายจ่าย,เดินทาง,40.00,รถเมล์',
  '2026-11-02,รายรับ,เงินเดือน,15000.00,เงินเดือน พ.ย.',
  '2026-11-03,รายจ่าย,,1290.00,GRAB FOOD',
].join('\r\n');

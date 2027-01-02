// เข้าใจคำถามของผู้ใช้: กฎจับคำก่อน (เร็ว ไม่ส่งข้อมูลออก ไม่นับโควตา) ถ้าไม่เข้าใจจึงให้ AI แปลงเป็นคำสั่ง
// ผลลัพธ์ = { intent, category (ชื่อหมวด|null), period } — AI ไม่เคยเห็นตัวเลขหรือรายการของผู้ใช้ ตัวเลขทั้งหมดคำนวณในระบบ
const { chatJSON } = require('../ai/aiClient');
const { todayParts, KEYS, isMonthKey, MAX_DAYS } = require('./periods');

const INTENTS = ['budget', 'spend', 'income', 'compare', 'rank', 'top_items', 'balance', 'buy', 'installment_new', 'installments', 'why', 'reduce', 'not_yet', 'out_of_scope', 'smalltalk'];

const MONTHS = [
  ['มกราคม', 'มกรา', 'ม.ค.'], ['กุมภาพันธ์', 'กุมภา', 'ก.พ.'], ['มีนาคม', 'มีนา', 'มี.ค.'], ['เมษายน', 'เมษา', 'เม.ย.'],
  ['พฤษภาคม', 'พฤษภา', 'พ.ค.'], ['มิถุนายน', 'มิถุนา', 'มิ.ย.'], ['กรกฎาคม', 'กรกฏาคม', 'กรกฎา', 'กรกฏา', 'ก.ค.'], ['สิงหาคม', 'สิงหา', 'ส.ค.'],
  ['กันยายน', 'กันยา', 'ก.ย.'], ['ตุลาคม', 'ตุลา', 'ต.ค.'], ['พฤศจิกายน', 'พฤศจิกา', 'พฤศจิ', 'พ.ย.'], ['ธันวาคม', 'ธันวา', 'ธ.ค.'],
];
// คำที่คนมักใช้แทนชื่อหมวด (ใช้เฉพาะเมื่อผู้ใช้มีหมวดชื่อนั้นจริง)
const ALIASES = { อาหาร: ['กินข้าว', 'ค่าข้าว', 'ค่ากิน', 'ของกิน'], เดินทาง: ['ค่ารถ', 'น้ำมัน', 'แท็กซี่', 'ค่าวิน'] };

// คำว่า "งบ" — ไม่นับ "ไงบ้าง" (ง + บ้าง) เช่น "อากาศเป็นไงบ้าง" เคยถูกเข้าใจว่าถามงบ
const BUDGET_RE = /งบ(?![่้๊๋])/;
const clean = (s) => String(s || '').toLowerCase().replace(/[?？!.,，、"'“”]/g, ' ').replace(/\s+/g, ' ').trim();

// clean() เปลี่ยน "." เป็นช่องว่าง: "ธ.ค." → "ธ ค" จึงเก็บทั้งสองรูป
const MONTH_FORMS = MONTHS.map((ws) => [...new Set(ws.flatMap((w) => [w, w.replace(/\./g, ' ').trim()]))].sort((a, b) => b.length - a.length));
const pad = (n) => String(n).padStart(2, '0');
const dayIso = (dt) => `d_${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
const monthIndex = (s) => MONTH_FORMS.findIndex((ws) => ws.some((w) => s.startsWith(w)));
// วันที่ระบุ: "วันที่ 5" (เดือนนี้ ถ้ายังไม่ถึงใช้เดือนก่อน) / "5 ธ.ค." "วันที่ 5 ธันวา" (ยังไม่ถึงในปีนี้ = ปีที่แล้ว)
function findDay(t, nt) {
  const today = Date.UTC(nt.y, nt.m - 1, nt.d);
  const withMonth = /(\d{1,2})(?!\d)\s*/g;
  let m;
  while ((m = withMonth.exec(t))) {
    const mi = monthIndex(t.slice(m.index + m[0].length));
    const d = Number(m[1]);
    if (mi < 0 || d < 1 || d > 31) continue;
    let y = nt.y;
    if (Date.UTC(y, mi, d) > today) y -= 1;
    const dt = new Date(Date.UTC(y, mi, d));
    if (dt.getUTCMonth() !== mi) return null; // เช่น 31 ก.พ.
    return dayIso(dt);
  }
  const only = /วันที่\s*(\d{1,2})(?!\s*(?:วัน|เดือน|งวด|บาท|\d))/.exec(t);
  if (only) {
    const d = Number(only[1]);
    if (d < 1 || d > 31) return null;
    // เดือนล่าสุดที่มีวันที่นั้นและผ่านมาแล้ว (เช่น วันที่ 31 ตอนวันที่ 30 ธ.ค. = 31 ต.ค.)
    let y = nt.y; let mo = nt.m - 1;
    for (let i = 0; i < 4; i += 1) {
      const dt = new Date(Date.UTC(y, mo, d));
      if (dt.getUTCMonth() === mo && dt.getTime() <= today) return dayIso(dt);
      mo -= 1; if (mo < 0) { mo = 11; y -= 1; }
    }
    return null;
  }
  return null;
}
// คำบอกช่วงเวลา (ใช้ตัดออกตอนดูว่าข้อความเหลือแค่ "ค่า<ของ>" ไหม)
const PERIOD_WORDS = new RegExp([
  'ย้อนหลัง\\s*\\d{1,3}\\s*(?:วัน|สัปดาห์|อาทิตย์)', '\\d{1,3}\\s*(?:วัน|สัปดาห์|อาทิตย์)\\s*(?:ล่าสุด|ที่ผ่านมา|หลังสุด|ย้อนหลัง|ก่อน)',
  'วันนี้', 'เมื่อวานซืน', 'เมื่อวาน', '(?:สัปดาห์|อาทิตย์|วีค)\\s*(?:ที่แล้ว|ก่อน|ที่ผ่านมา|นี้)', 'เดือน\\s*(?:ที่แล้ว|ก่อน|ที่ผ่านมา|นี้)',
  'ปี\\s*(?:นี้|ที่แล้ว|ก่อน|ที่ผ่านมา)', '(?:วันที่\\s*)?\\d{1,2}\\s*(?:' + MONTH_FORMS.flat().map((w) => w.replace(/\./g, '\\.')).join('|') + ')',
  'วันที่\\s*\\d{1,2}', MONTH_FORMS.flat().map((w) => w.replace(/\./g, '\\.')).join('|'),
].join('|'), 'g');

function findPeriod(t, now) {
  const nt0 = todayParts(now);
  // N วัน / N สัปดาห์ ล่าสุด (นับรวมวันนี้)
  const rg = /(?:ย้อนหลัง\s*(\d{1,3})\s*(วัน|สัปดาห์|อาทิตย์))|(?:(\d{1,3})\s*(วัน|สัปดาห์|อาทิตย์)\s*(ล่าสุด|ที่ผ่านมา|หลังสุด|ย้อนหลัง|ก่อน))/.exec(t);
  if (rg) {
    const n = Number(rg[1] || rg[3]); const unit = rg[2] || rg[4];
    if (unit === 'วัน' && rg[5] === 'ก่อน') { // "3 วันก่อน" = วันนั้นวันเดียว
      if (n >= 1 && n <= MAX_DAYS) return dayIso(new Date(Date.UTC(nt0.y, nt0.m - 1, nt0.d - n)));
    } else {
      const days = unit === 'วัน' ? n : n * 7;
      if (days >= 1 && days <= MAX_DAYS) return days === 1 ? 'today' : `last_${days}d`;
    }
  }
  if (/วันนี้/.test(t)) return 'today';
  if (/เมื่อวานซืน/.test(t)) return dayIso(new Date(Date.UTC(nt0.y, nt0.m - 1, nt0.d - 2)));
  if (/เมื่อวาน/.test(t)) return 'yesterday';
  const day = findDay(t, nt0);
  if (day) return day;
  if (/ปี\s*(ที่แล้ว|ก่อน|ที่ผ่านมา)/.test(t)) return 'last_year';
  if (/(สัปดาห์|อาทิตย์|วีค)\s*(ที่แล้ว|ก่อน|ที่ผ่านมา)/.test(t)) return 'last_week';
  if (/(สัปดาห์|อาทิตย์|วีค)\s*นี้/.test(t)) return 'this_week';
  if (/เดือน\s*(ที่แล้ว|ก่อน|ที่ผ่านมา)/.test(t)) return 'last_month';
  if (/ปี\s*นี้/.test(t)) return 'this_year';
  const nt = todayParts(now);
  for (let i = 0; i < 12; i += 1) {
    if (MONTH_FORMS[i].some((w) => t.includes(w))) {
      const m = i + 1;
      const y = m > nt.m ? nt.y - 1 : nt.y; // เดือนที่ยังไม่ถึงในปีนี้ = ปีที่แล้ว
      return `${y}-${String(m).padStart(2, '0')}`;
    }
  }
  return null; // ไม่ระบุ = เดือนนี้
}

// หมวดที่พูดถึง: ชื่อหมวด → คำที่ผู้ใช้เคยแก้ไว้ (terms) → คำแทนชื่อหมวดทั่วไป
function findCategoryInfo(t, categories, terms = []) {
  const names = [...new Set(categories.map((c) => c.name))].sort((a, b) => b.length - a.length);
  const hit = names.find((n) => n && t.includes(n.toLowerCase()));
  if (hit) return { name: hit };
  const tm = terms.filter((x) => t.includes(x.term)).sort((a, b) => b.term.length - a.term.length)[0];
  if (tm) {
    const c = categories.find((x) => String(x._id) === String(tm.category));
    if (c) return { name: c.name, term: tm.term };
  }
  for (const [name, words] of Object.entries(ALIASES)) {
    if (names.includes(name) && words.some((w) => t.includes(w))) return { name };
  }
  return null;
}
function findCategory(t, categories) {
  const names = [...new Set(categories.map((c) => c.name))].sort((a, b) => b.length - a.length);
  const hit = names.find((n) => n && t.includes(n.toLowerCase()));
  if (hit) return hit;
  for (const [name, words] of Object.entries(ALIASES)) {
    if (names.includes(name) && words.some((w) => t.includes(w))) return name;
  }
  return null;
}

// คำของรายการที่ถาม เมื่อไม่ตรงชื่อหมวด เช่น "ใช้ค่ากาแฟไปเท่าไหร่" → "กาแฟ" (ใช้ค้นในบันทึกช่วยจำ)
//  จับเฉพาะรูป "ค่า<คำ>" หรือ "ซื้อ<คำ>" ที่ตามด้วยคำบอกช่วงเวลา/คำถาม — คำกว้าง ๆ เช่น "ค่าใช้จ่าย" ไม่นับ
const KW_STOP = new Set(['ใช้จ่าย', 'ใช้', 'จ่าย', 'ทั้งหมด', 'รวม', 'ต่างๆ', 'อื่นๆ', 'ใช้สอย', 'ของ', 'อะไร', 'ไหน']);
const KW_END = '(?=\\s|ไป|ทั้ง|ครั้ง|แก้ว|รอบ|เฉลี่ย|ต่อ|วันละ|ตก|เดือน|สัปดาห์|อาทิตย์|วันนี้|วันที่|เมื่อวาน|ปีนี้|ปีที่|ย้อน|ช่วง|\\d|เท่า|กี่|รวม|หมด|บ้าง|ล่ะ|หล่ะ|$)';
function findKeyword(t) {
  const m = new RegExp(`(?:ค่า|ซื้อ)\\s*([ก-๙a-z0-9]{2,20}?)${KW_END}`).exec(t);
  if (!m) return null;
  const kw = m[1].trim();
  return kw && !KW_STOP.has(kw) && Array.from(kw).length >= 2 ? kw : null;
}

// ของที่ถามจำนวนครั้ง/ค่าเฉลี่ย: "กินชานม" "ดื่มกาแฟ" "ซื้อขนม" "ค่าชานม" หรือคำแรกของประโยค ("ชานมเดือนนี้กี่แก้ว")
function findItem(t) {
  const k = findKeyword(t);
  if (k) return k;
  const m = new RegExp(`(?:กิน|ดื่ม|สั่ง|เติม)\\s*([ก-๙a-z0-9]{2,20}?)${KW_END}`).exec(t) || new RegExp(`^([ก-๙a-z0-9]{2,20}?)${KW_END}`).exec(t);
  const w = m && m[1].trim();
  return w && !KW_STOP.has(w) && !/^(เดือน|สัปดาห์|อาทิตย์|วัน|ปี|เฉลี่ย|โดย|ใช้|จ่าย|รายจ่าย|ทั้ง|ช่วง|ย้อน|บันทึก|มี)/.test(w) ? w : null;
}

// กฎจับคำ: คืนผล หรือ null ถ้าไม่แน่ใจ (ให้ AI ช่วยต่อ)
function understandByRules(text, categories = [], now = Date.now(), terms = []) {
  const t = clean(text);
  if (!t) return null;
  const period = findPeriod(t, now);
  const ci = findCategoryInfo(t, categories, terms);
  const category = ci ? ci.name : null;
  const base = { category, period: period || 'this_month', ...(ci && ci.term ? { term: ci.term } : {}) };
  if (/ไตรมาส|ครึ่งปี|ทศวรรษ/.test(t)) return { intent: 'period_unsupported', ...base };
  // ความเสี่ยงด้านกระแสเงิน (ก่อนภาพรวม เพราะ "วิเคราะห์ความเสี่ยง" มีคำว่าวิเคราะห์)
  if (/ความเสี่ยง|เสี่ยง(ไหม|มั้ย|อะไร|แค่ไหน|หรือเปล่า)|เงิน(จะ)?(พอ|ไม่พอ)(ใช้)?(ถึง)?\s*(สิ้นเดือน|ไหม|มั้ย|หรือเปล่า)|สิ้นเดือน.{0,12}(พอ|ไม่พอ|ติดลบ)|เงินสำรอง|เงินฉุกเฉิน|(ไม่มีรายได้|ขาดรายได้).{0,16}(อยู่ได้|ไหว|พอ)/.test(t) && !/ผ่อน|ซื้อ/.test(t) && !BUDGET_RE.test(t)) return { intent: 'risk', ...base };
  // วิเคราะห์ภาพรวม / สถานะการเงิน (รอบ 2)
  if (/วิเคราะห์|สถานการณ์(การ)?(เงิน|การเงิน)|สุขภาพ(ทาง)?การเงิน|ฐานะการเงิน|ภาพรวม(การเงิน|เดือนนี้)?$|สรุป(การเงิน|ภาพรวม)|การเงิน.{0,14}(เป็น(ยังไง|อย่างไร|ไง|ไงบ้าง)|โอเคไหม|โอเคมั้ย|ดีไหม|ดีมั้ย|ไหวไหม|เป็นไง)|เงิน.{0,10}(ตอนนี้|ช่วงนี้|เดือนนี้).{0,8}(เป็น(ยังไง|อย่างไร|ไง)|โอเคไหม|ดีไหม)/.test(t) && !/ผ่อน|ซื้อ/.test(t)) return { intent: 'health', ...base };
  // ถามความสามารถของแชต
  if (/(ช่วย|สามารถ|ทำ|จะ).{0,12}(บันทึก|จด|เพิ่มรายการ|ลงรายการ).{0,20}(ได้ไหม|ได้มั้ย|ได้ป่าว|ได้หรือเปล่า|ได้รึเปล่า|ได้ไม่|ยังไง|อย่างไร)/.test(t)) return { intent: 'help', ...base, help: 'record' };
  if (/(ทำ|ถาม|ช่วย)อะไรได้บ้าง|ทำอะไรได้|มีความสามารถ|ใช้งานยังไง|ใช้ยังไง|^ช่วยเหลือ$|^help$/.test(t)) return { intent: 'help', ...base, help: 'all' };
  if (/^(สวัสดี|หวัดดี|ดีจ้า|ดีค่ะ|ดีครับ|hello|hi(?![a-z]))|^(ขอบคุณ|ขอบใจ|thank)/.test(t)) return { intent: 'smalltalk', ...base, small: /^(ขอบ|thank)/.test(t) ? 'thanks' : 'hello' };
  if (/ผ่อน|ค่างวด/.test(t)) {
    // ถามถึงรายการผ่อนที่มีอยู่ (ต้องจ่ายเท่าไหร่ / หมดเมื่อไหร่ / ผ่อนอะไรอยู่) — นอกนั้นถือว่าอยากผ่อนของชิ้นใหม่ (ไม่บอกราคาจะถามกลับ)
    const existing = /ต้องจ่าย|จ่ายผ่อน|ค่าผ่อน|ค่างวด|งวดผ่อน|ยอดผ่อน|รายการผ่อน|เหลือกี่|เหลืออีก|เหลืออะไร|เหลือผ่อน|กี่งวด|อะไรบ้าง|มีอะไร|หมดเมื่อ|หมดเดือน|หมดตอน|จบเมื่อ|จบเดือน|จบตอน|ผ่อนอะไร|ผ่อนอยู่|กำลังผ่อน|มีผ่อน|มีรายการผ่อน|งวดหน้า|งวดถัดไป|ครบกำหนด/.test(t);
    return { intent: existing ? 'installments' : 'installment_new', ...base };
  }
  if (/(ซื้อ|อยากได้|จะเอา).{0,40}(ได้ไหม|ได้มั้ย|ได้ป่าว|ไหวไหม|ไหวมั้ย|ไหวป่าว|ดีไหม|ดีมั้ย|พอไหม|พอมั้ย)/.test(t)) return { intent: 'buy', ...base };
  if (/ควรลด|ต้องลด|ลดอะไร|ลดตรงไหน|ลดค่าใช้จ่าย|ประหยัด(อะไร|ตรงไหน|ยังไง|ได้ไง)/.test(t)) return { intent: 'reduce', ...base };
  if (/ทำไม|เพราะอะไร|เงินหมดไว|หมดไวจัง|ใช้เยอะกว่าปกติ|ใช้มากกว่าปกติ|ใช้เยอะผิดปกติ/.test(t)) return { intent: 'why', ...base };
  if (/เป้าหมาย|ออมเงิน|เก็บเงิน/.test(t)) return { intent: 'not_yet', ...base };
  // นับครั้ง: "กินชานมไปกี่ครั้ง" "ซื้อกาแฟกี่แก้ว" "เดือนนี้บันทึกรายจ่ายกี่รายการ"
  if (/กี่\s*(ครั้ง|แก้ว|รอบ|หน|ที|รายการ|มื้อ|ชิ้น|อัน)|บ่อยแค่ไหน|บ่อยไหม/.test(t) && !/รายรับ|รายได้|เงินเข้า|ผ่อน|งวด/.test(t)) {
    const item = category ? null : findItem(t);
    return { intent: 'count', ...base, ...(item ? { keyword: item } : {}) };
  }
  // ค่าเฉลี่ย: "เฉลี่ยค่าชานม" "ค่าอาหารวันละเท่าไหร่" "ตกเดือนละเท่าไหร่"
  if (/เฉลี่ย|ตก(วัน|สัปดาห์|อาทิตย์|เดือน|ครั้ง)ละ|(วัน|สัปดาห์|อาทิตย์|เดือน|ครั้ง)ละ\s*(เท่าไหร่|เท่าไร|กี่บาท)|ต่อ(วัน|สัปดาห์|อาทิตย์|เดือน|ครั้ง)\s*(เท่าไหร่|เท่าไร|กี่บาท)/.test(t) && !/ผ่อน|งวด/.test(t)) {
    const income = /รายรับ|รายได้|เงินเข้า|ได้เงิน/.test(t);
    const item = category || income ? null : findItem(t);
    const per = /วันละ|ต่อวัน|รายวัน/.test(t) ? 'day' : /(สัปดาห์|อาทิตย์)ละ|ต่อ(สัปดาห์|อาทิตย์)/.test(t) ? 'week' : /เดือนละ|ต่อเดือน|รายเดือน/.test(t) ? 'month' : /ครั้งละ|ต่อครั้ง/.test(t) ? 'time' : null;
    return { intent: 'average', ...base, ...(item ? { keyword: item } : {}), per, ...(income ? { flow: 'income' } : {}) };
  }
  if (!BUDGET_RE.test(t) && /เหลือเงิน|เงินเหลือ|เงินคงเหลือ|ยอดคงเหลือ|มีเงิน(อยู่)?\s*(เท่าไหร่|เท่าไร|กี่บาท)|เงินในบัญชี|ยอดเงินตอนนี้/.test(t)) return { intent: 'balance', ...base };
  if (BUDGET_RE.test(t) && !/งบ(?![่้๊๋]).{0,6}(ไหน|อะไร).{0,8}(เยอะ|มาก|สุด)/.test(t)) return { intent: 'budget', ...base };
  if (/เทียบ|เปรียบเทียบ|ต่างจาก|มากกว่าเดือน|น้อยกว่าเดือน|เพิ่มขึ้นไหม|ลดลงไหม|ใช้มากขึ้น|ใช้น้อยลง/.test(t)) {
    // "เทียบเดือนที่แล้ว" = เดือนนี้เทียบกับเดือนที่แล้ว (ช่วงที่พูดถึงคือช่วงที่ใช้เทียบ)
    const cur = { last_month: 'this_month', last_week: 'this_week', yesterday: 'today' }[base.period] || base.period;
    return { intent: 'compare', ...base, period: cur };
  }
  if (/แพงสุด|แพงที่สุด|รายการ.{0,10}(ใหญ่|เยอะ|มาก)(ที่)?สุด|จ่าย.{0,6}(เยอะ|มาก)(ที่)?สุด.{0,6}(ครั้ง|รายการ)/.test(t)) return { intent: 'top_items', ...base };
  // "มีค่าใช้จ่ายอะไรบ้าง" / "ใช้อะไรไปบ้าง" = ดูว่าเงินไปอยู่หมวดไหน → อันดับหมวด
  if (!/รายรับ|รายได้|เงินเข้า/.test(t) && /(ค่าใช้จ่าย|รายจ่าย|ใช้|จ่าย).{0,12}อะไร.{0,4}บ้าง/.test(t)) return { intent: 'rank', ...base };
  if (/หมวด.{0,10}(ไหน|อะไร).{0,12}(เยอะ|มาก|สุด)|อันดับ|ใช้.{0,6}(อะไร|ไหน).{0,6}(เยอะ|มาก)(ที่)?สุด|เงินหมดไปกับอะไร/.test(t)) return { intent: 'rank', ...base };
  if (/รายรับ|รายได้|ได้เงิน|เงินเข้า|เงินเดือน(ออก|เข้า|เท่า|กี่บาท)|รับเงินเดือน|ได้เงินเดือน/.test(t)) return { intent: 'income', ...base };
  if (/(ใช้|จ่าย|หมด|รายจ่าย|ค่า).{0,24}(เท่าไหร่|เท่าไร|กี่บาท|ไปแล้ว|ทั้งหมด|รวม)|^รายจ่าย|ยอดใช้จ่าย/.test(t)) {
    const keyword = category ? null : findKeyword(t);
    return { intent: 'spend', ...base, ...(keyword ? { keyword } : {}) };
  }
  if (category && /(เท่าไหร่|เท่าไร|กี่บาท)/.test(t)) return { intent: 'spend', ...base };
  // พิมพ์แค่ "ค่า<ของ>" (+ ช่วงเวลา) เช่น "ค่าชานม" "ค่าชานมอาทิตย์ก่อน" = ถามยอดใช้จ่าย
  const rest = t.replace(PERIOD_WORDS, ' ').replace(/\s+/g, '');
  if (/^ค่า[ก-๙a-z0-9]{2,20}$/.test(rest)) {
    if (category) return { intent: 'spend', ...base };
    const keyword = findKeyword(`${rest} `);
    if (keyword) return { intent: 'spend', ...base, keyword };
  }
  return null;
}

const SYSTEM = `คุณเป็นตัวแปลงคำถามภาษาไทยเรื่องการเงินส่วนตัวให้เป็นคำสั่ง JSON เท่านั้น ห้ามตอบคำถาม ห้ามเดาตัวเลข
ตอบเป็น JSON เดียว: {"intent": "...", "category": "...หรือ null", "period": "..."}
intent เลือก 1 อย่าง:
- balance = ถามว่าตอนนี้เหลือเงินเท่าไหร่ / เงินคงเหลือ (ไม่ได้พูดถึงงบ)
- budget = ถามงบคงเหลือ / งบพอไหม
- spend = ถามยอดใช้จ่าย (รวม หรือรายหมวด)
- income = ถามรายรับ
- compare = เทียบยอดใช้จ่ายกับช่วงก่อนหน้า
- rank = หมวดไหนใช้มากที่สุด / อันดับหมวด
- top_items = รายการที่แพงที่สุด
- buy = ถามว่าซื้อของราคาหนึ่งด้วยเงินสดได้ไหม / ไหวไหม
- installment_new = อยากผ่อนของชิ้นใหม่ / ถามว่าผ่อนได้ไหม (มีหรือไม่มีราคาก็ได้)
- installments = ถามเรื่องรายการผ่อนที่มีอยู่ (ต้องจ่ายผ่อนเท่าไหร่ ผ่อนหมดเมื่อไหร่)
- why = ทำไมเดือนนี้ใช้เยอะ / เงินหมดไว
- reduce = ควรลดอะไร / ประหยัดตรงไหน
- not_yet = เป้าหมายออม
- out_of_scope = เรื่องอื่นที่ไม่เกี่ยวกับรายรับรายจ่ายของผู้ใช้
category = ชื่อหมวดจากรายการที่ให้ (เขียนให้ตรงทุกตัวอักษร) หรือ null ถ้าไม่ได้ระบุหรือไม่ตรงหมวดไหน
period เลือก: today, yesterday, this_week, last_week, this_month, last_month, this_year หรือ YYYY-MM ถ้าระบุเดือน (ไม่ระบุ = this_month)`;

// ให้ AI แปลงคำถาม (ส่งเฉพาะคำถามที่ปิดข้อมูลแล้ว + ชื่อหมวด + วันที่วันนี้)
async function understandByAi(text, categories = [], { now = Date.now(), timeoutMs = 15000, chat = chatJSON } = {}) {
  const names = [...new Set(categories.map((c) => c.name))].slice(0, 60);
  const t = todayParts(now);
  const user = `วันนี้: ${t.y}-${String(t.m).padStart(2, '0')}-${String(t.d).padStart(2, '0')}\nหมวดของผู้ใช้: ${names.join(', ') || '-'}\nคำถาม: ${text}`;
  const { json, model } = await chat({ system: SYSTEM, user, temperature: 0, maxTokens: 120, timeoutMs });
  const intent = json && INTENTS.includes(json.intent) && json.intent !== 'smalltalk' ? json.intent : 'out_of_scope';
  const category = json && typeof json.category === 'string' && names.includes(json.category) ? json.category : null;
  const period = json && (KEYS.includes(json.period) || isMonthKey(json.period)) ? json.period : 'this_month';
  return { spec: { intent, category, period }, model };
}

// ถามต่อเนื่อง: เติมส่วนที่ไม่ได้พูดจากคำถามก่อนหน้า (ctx = สิ่งที่เข้าใจจากคำถามล่าสุด ภายใน 10 นาที)
//  ctx = { intent, category, period, purchase: { price, months, total, item }, awaiting: 'price' | null }
const FOLLOW_INTENTS = ['budget', 'spend', 'income', 'compare', 'rank', 'top_items', 'why', 'reduce', 'balance'];
const isFollowUp = (t) => /^(แล้ว|ส่วน|และ|ถ้า)/.test(t) || /(ล่ะ|หล่ะ|ละ|บ้าง|ด้วย)$/.test(t) || Array.from(t).length <= 14;

function understandFollowUp(text, ctx, categories = [], now = Date.now(), terms = [], readPurchase = null) {
  if (!ctx || !ctx.intent) return null;
  const t = clean(text);
  if (!t) return null;
  const q = readPurchase ? readPurchase(text) : {};
  const prev = ctx.purchase || {};
  const merged = { price: q.price || prev.price || null, months: q.months || (q.price ? null : prev.months) || null, total: q.total || null, item: prev.item || q.item || '' };
  // ระบบถามราคาไว้ แล้วผู้ใช้ตอบเป็นตัวเลข เช่น "45,000 10 งวด"
  if (ctx.awaiting === 'price' && q.price) return { intent: ctx.intent, category: ctx.category || null, period: 'this_month', purchase: merged };
  if (!isFollowUp(t)) return null;
  if (prev.price) {
    if (/เงินสด|จ่ายสด|ซื้อสด|ซื้อเลย|ไม่ผ่อน/.test(t)) return { intent: 'buy', category: ctx.category || null, period: 'this_month', purchase: { ...merged, months: null, total: null } };
    if (/ผ่อน/.test(t) || (q.months && !q.price)) return { intent: 'installment_new', category: ctx.category || null, period: 'this_month', purchase: { ...merged, total: q.total || (q.months ? null : prev.total) || null } };
  }
  if (!FOLLOW_INTENTS.includes(ctx.intent)) return null;
  const period = findPeriod(t, now);
  const ci = findCategoryInfo(t, categories, terms);
  if (!period && !ci) return null;
  // ถามต่อจริงต้องเหลือแต่ช่วงเวลา/หมวด/คำเชื่อม — "อากาศวันนี้เป็นไงบ้าง" มีคำอื่นเยอะ ไม่ใช่ถามต่อเรื่องเดิม
  let rest = t.replace(PERIOD_WORDS, ' ');
  if (ci) rest = rest.split((ci.term || ci.name).toLowerCase()).join(' ');
  rest = rest.replace(/แล้ว|ส่วน|และ|ถ้า|ล่ะ|หล่ะ|ละ|บ้าง|ด้วย|ของ|ค่า|หมวด|ใช้|ไป|เท่าไหร่|เท่าไร|กี่บาท|ไหม|มั้ย|ครับ|ค่ะ|คะ|นะ|\s/g, '');
  if (Array.from(rest).length > 6) return null;
  const keyword = !ci && !ctx.category && ctx.intent === 'spend' ? findKeyword(t) || ctx.keyword || null : null; // ถามต่อเรื่องเดิม เช่น "แล้วเดือนที่แล้วล่ะ" หลังถามค่ากาแฟ
  return { intent: ctx.intent, category: ci ? ci.name : ctx.category || null, period: period || ctx.period || 'this_month', ...(ci && ci.term ? { term: ci.term } : {}), ...(keyword ? { keyword } : {}) };
}

module.exports = { findPeriod, findCategoryInfo, findItem, PERIOD_WORDS, KW_END, findKeyword, understandByRules, understandByAi, understandFollowUp, isFollowUp, INTENTS, clean };

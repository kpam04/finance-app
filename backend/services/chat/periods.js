// ช่วงเวลาสำหรับผู้ช่วยแชต (ตามวันไทย) — รายการเก็บวันที่เป็นเที่ยงคืน UTC ของวันไทย จึงใช้ Date.UTC ได้ตรง
const TH_OFFSET_MS = 7 * 3600 * 1000;
const DAY_MS = 86400000;
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const KEYS = ['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'this_year'];
// ช่วงที่กฎจับคำสร้างเพิ่ม (AI ยังใช้แค่ KEYS): last_Nd = N วันล่าสุด (รวมวันนี้) / d_YYYY-MM-DD = วันที่ระบุ / last_year
const MAX_DAYS = 365;
const rangeKey = (k) => { const m = /^last_(\d{1,3})d$/.exec(String(k || '')); return m && Number(m[1]) >= 1 && Number(m[1]) <= MAX_DAYS ? Number(m[1]) : null; };
const dayKey = (k) => { const m = /^d_(\d{4})-(\d{2})-(\d{2})$/.exec(String(k || '')); return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null; };

function todayParts(now = Date.now()) {
  const d = new Date(new Date(now).getTime() + TH_OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), dow: (d.getUTCDay() + 6) % 7 }; // dow 0 = จันทร์
}
const utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const monthLabel = (y, m) => `${TH_MONTHS[m - 1]} ${y + 543}`;
const isMonthKey = (k) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(k || ''));
const ymd = (dt) => ({ y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() });
const dayText = (dt, withYear = false) => { const p = ymd(dt); return `${p.d} ${TH_MONTHS[p.m - 1]}${withYear ? ` ${p.y + 543}` : ''}`; };
// "24–30 ธ.ค." / "28 พ.ย.–5 ธ.ค."
function rangeText(from, last) {
  const a = ymd(from); const b = ymd(last);
  const yr = a.y !== b.y;
  return a.y === b.y && a.m === b.m ? `${a.d}–${dayText(last)}` : `${dayText(from, yr)}–${dayText(last, yr)}`;
}

// คืน { key, label, from, to (ไม่รวม), y?, m?, sameDays? }
function periodOf(key = 'this_month', now = Date.now()) {
  const t = todayParts(now);
  const today = utc(t.y, t.m, t.d);
  if (key === 'today') return { key, label: 'วันนี้', from: today, to: new Date(today.getTime() + DAY_MS) };
  if (key === 'yesterday') return { key, label: 'เมื่อวาน', from: new Date(today.getTime() - DAY_MS), to: today };
  if (key === 'this_week') { const mon = new Date(today.getTime() - t.dow * DAY_MS); return { key, label: 'สัปดาห์นี้', from: mon, to: new Date(today.getTime() + DAY_MS) }; }
  if (key === 'last_week') { const mon = new Date(today.getTime() - t.dow * DAY_MS); return { key, label: 'สัปดาห์ที่แล้ว', from: new Date(mon.getTime() - 7 * DAY_MS), to: mon }; }
  if (key === 'last_month') { const y = t.m === 1 ? t.y - 1 : t.y; const m = t.m === 1 ? 12 : t.m - 1; return { key, label: 'เดือนที่แล้ว', from: utc(y, m, 1), to: utc(t.y, t.m, 1), y, m }; }
  if (key === 'this_year') return { key, label: `ปี ${t.y + 543}`, from: utc(t.y, 1, 1), to: utc(t.y + 1, 1, 1) };
  if (key === 'last_year') return { key, label: `ปี ${t.y + 542}`, from: utc(t.y - 1, 1, 1), to: utc(t.y, 1, 1) };
  const n = rangeKey(key);
  if (n) {
    const from = new Date(today.getTime() - (n - 1) * DAY_MS);
    return { key, label: `ช่วง ${n} วันล่าสุด (${rangeText(from, today)})`, from, to: new Date(today.getTime() + DAY_MS), days: n };
  }
  const dk = dayKey(key);
  if (dk) {
    const day = utc(dk.y, dk.m, dk.d);
    const diff = Math.round((today - day) / DAY_MS);
    if (diff === 0) return periodOf('today', now);
    if (diff === 1) return periodOf('yesterday', now);
    return { key, label: `วันที่ ${dayText(day, dk.y !== t.y)}`, from: day, to: new Date(day.getTime() + DAY_MS) };
  }
  if (isMonthKey(key)) {
    const y = Number(key.slice(0, 4)); const m = Number(key.slice(5, 7));
    if (y === t.y && m === t.m) return periodOf('this_month', now);
    return { key, label: monthLabel(y, m), from: utc(y, m, 1), to: m === 12 ? utc(y + 1, 1, 1) : utc(y, m + 1, 1), y, m };
  }
  // this_month (ค่าเริ่มต้น): ทั้งเดือน ให้ตรงกับยอดในแดชบอร์ด
  return { key: 'this_month', label: 'เดือนนี้', from: utc(t.y, t.m, 1), to: t.m === 12 ? utc(t.y + 1, 1, 1) : utc(t.y, t.m + 1, 1), y: t.y, m: t.m, today: t.d };
}

// ช่วงก่อนหน้าสำหรับเทียบ: เดือน → เดือนก่อน (+ ช่วงวันเดียวกันถ้าเป็นเดือนนี้) / สัปดาห์ → สัปดาห์ก่อน / วัน → วันก่อน
function previousOf(p, now = Date.now()) {
  if (p.key === 'this_week') return { ...periodOf('last_week', now), sameDays: null };
  if (p.key === 'today') return periodOf('yesterday', now);
  if (p.days) { // N วันล่าสุด → N วันก่อนหน้านั้น
    const from = new Date(p.from.getTime() - p.days * DAY_MS);
    return { key: 'prev', label: `${p.days} วันก่อนหน้านั้น (${rangeText(from, new Date(p.from.getTime() - DAY_MS))})`, from, to: p.from };
  }
  if (p.to - p.from === DAY_MS) { const from = new Date(p.from.getTime() - DAY_MS); return { key: 'prev', label: `วันก่อนหน้า (${dayText(from)})`, from, to: p.from }; }
  if (p.key === 'last_year') { const y = ymd(p.from).y; return { key: 'prev', label: `ปี ${y + 542}`, from: utc(y - 1, 1, 1), to: p.from }; }
  if (p.y && p.m && p.key !== 'this_year') {
    const y = p.m === 1 ? p.y - 1 : p.y; const m = p.m === 1 ? 12 : p.m - 1;
    const prev = { key: `${y}-${String(m).padStart(2, '0')}`, label: p.key === 'this_month' ? 'เดือนที่แล้ว' : monthLabel(y, m), from: utc(y, m, 1), to: utc(p.y, p.m, 1), y, m };
    if (p.key === 'this_month' && p.today) {
      const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const d = Math.min(p.today, dim);
      prev.sameDays = { from: utc(y, m, 1), to: utc(y, m, d + 1), day: d };
    }
    return prev;
  }
  const len = p.to - p.from;
  return { key: 'prev', label: 'ช่วงก่อนหน้า', from: new Date(p.from.getTime() - len), to: p.from };
}

const daysLeftInMonth = (now = Date.now()) => {
  const t = todayParts(now);
  return new Date(Date.UTC(t.y, t.m, 0)).getUTCDate() - t.d;
};

module.exports = { periodOf, previousOf, todayParts, daysLeftInMonth, monthLabel, isMonthKey, rangeKey, dayKey, KEYS, TH_MONTHS, MAX_DAYS };

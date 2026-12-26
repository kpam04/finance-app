// ช่วงเวลาสำหรับผู้ช่วยแชต (ตามวันไทย) — รายการเก็บวันที่เป็นเที่ยงคืน UTC ของวันไทย จึงใช้ Date.UTC ได้ตรง
const TH_OFFSET_MS = 7 * 3600 * 1000;
const DAY_MS = 86400000;
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const KEYS = ['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'this_year'];

function todayParts(now = Date.now()) {
  const d = new Date(new Date(now).getTime() + TH_OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), dow: (d.getUTCDay() + 6) % 7 }; // dow 0 = จันทร์
}
const utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const monthLabel = (y, m) => `${TH_MONTHS[m - 1]} ${y + 543}`;
const isMonthKey = (k) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(k || ''));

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

module.exports = { periodOf, previousOf, todayParts, daysLeftInMonth, monthLabel, isMonthKey, KEYS, TH_MONTHS };

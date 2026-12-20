// ประกาศ: ตรวจข้อมูล + สถานะที่ผู้ใช้เห็น (ใช้ร่วมกันระหว่างหน้าแอดมินและฝั่งผู้ใช้)
const Announcement = require('../models/Announcement');

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const len = (s) => Array.from(String(s)).length;
const clean = (s) => String(s === undefined || s === null ? '' : s).replace(/\r\n/g, '\n').trim();

// วันที่ YYYY-MM-DD (เวลาไทย) → เวลาเริ่ม/สิ้นสุดของวันนั้น
const dayStart = (iso) => new Date(`${iso}T00:00:00.000+07:00`);
const dayEnd = (iso) => new Date(`${iso}T23:59:59.999+07:00`);
const isoOf = (d) => (d ? new Date(new Date(d).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10) : '');
const validIso = (s) => typeof s === 'string' && ISO.test(s) && !Number.isNaN(dayStart(s).getTime()) && isoOf(dayStart(s)) === s;

// ลิงก์: หน้าในแอป (/...) หรือ https:// เท่านั้น
function checkLink(url) {
  const u = clean(url);
  if (!u) return { value: '' };
  if (u.length > 300) return { error: 'ลิงก์ยาวเกินไป' };
  if (/^\/(?!\/)[^\s]*$/.test(u)) return { value: u };
  try {
    const p = new URL(u);
    if (p.protocol === 'https:') return { value: p.toString() };
  } catch { /* ไม่ใช่ URL */ }
  return { error: 'ลิงก์ต้องเป็นหน้าในแอป (ขึ้นต้นด้วย /) หรือขึ้นต้นด้วย https://' };
}

// ตรวจข้อมูลจากฟอร์ม → { value: {...ฟิลด์ของโมเดล} } หรือ { error, field }
function checkInput(b) {
  const title = clean(b.title);
  const body = clean(b.body);
  if (!title) return { error: 'กรุณากรอกหัวข้อ', field: 'title' };
  if (len(title) > 80) return { error: 'หัวข้อต้องไม่เกิน 80 ตัวอักษร', field: 'title' };
  if (!body) return { error: 'กรุณากรอกเนื้อหา', field: 'body' };
  if (len(body) > 500) return { error: 'เนื้อหาต้องไม่เกิน 500 ตัวอักษร', field: 'body' };
  const level = b.level === 'important' ? 'important' : 'info';
  const link = checkLink(b.link_url);
  if (link.error) return { error: link.error, field: 'link_url' };
  const label = clean(b.link_label);
  if (len(label) > 30) return { error: 'ข้อความปุ่มลิงก์ต้องไม่เกิน 30 ตัวอักษร', field: 'link_label' };
  if (!validIso(b.start_date)) return { error: 'วันเริ่มไม่ถูกต้อง', field: 'start_date' };
  let endAt = null;
  if (b.end_date) {
    if (!validIso(b.end_date)) return { error: 'วันสิ้นสุดไม่ถูกต้อง', field: 'end_date' };
    if (b.end_date < b.start_date) return { error: 'วันสิ้นสุดต้องไม่ก่อนวันเริ่ม', field: 'end_date' };
    endAt = dayEnd(b.end_date);
  }
  return {
    value: {
      title, body, level,
      linkUrl: link.value, linkLabel: link.value ? label : '',
      startAt: dayStart(b.start_date), endAt,
      showOnLogin: b.show_on_login === true,
    },
  };
}

// สถานะที่แสดง: draft / unpublished / scheduled (รอเริ่ม) / active (แสดงอยู่) / expired (หมดอายุ)
function stateOf(a, now = Date.now()) {
  if (a.status !== 'published') return a.status;
  if (new Date(a.startAt).getTime() > now) return 'scheduled';
  if (a.endAt && new Date(a.endAt).getTime() < now) return 'expired';
  return 'active';
}

// เงื่อนไขค้นประกาศที่แสดงอยู่ตอนนี้
const activeQuery = (now = new Date()) => ({ status: 'published', startAt: { $lte: now }, $or: [{ endAt: null }, { endAt: { $gte: now } }] });
// สำคัญก่อน แล้วใหม่ก่อน
const sortActive = (list) => list.sort((a, b) => (a.level === b.level ? new Date(b.publishedAt || b.startAt) - new Date(a.publishedAt || a.startAt) : a.level === 'important' ? -1 : 1));

const publicDto = (a) => ({
  announcement_id: a._id,
  title: a.title,
  body: a.body,
  level: a.level,
  link_url: a.linkUrl || '',
  link_label: a.linkLabel || '',
  date: a.publishedAt || a.startAt,
});

async function activeList({ loginOnly = false, now = new Date() } = {}) {
  const q = activeQuery(now);
  if (loginOnly) q.showOnLogin = true;
  return sortActive(await Announcement.find(q).limit(20).lean());
}

module.exports = { checkInput, checkLink, stateOf, activeQuery, activeList, publicDto, sortActive, isoOf, dayStart, dayEnd };

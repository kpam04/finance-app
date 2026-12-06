// ข้อความ/สี ของหน้า "ติดต่อเรา" และ "คำร้อง" ใช้ร่วมกันทั้งฝั่งผู้ใช้และแอดมิน
export const TYPE_TH = { problem: 'แจ้งปัญหา', suggestion: 'ข้อเสนอแนะ', other: 'อื่น ๆ' };
export const STATUS_TH = { pending: 'รอตรวจสอบ', in_progress: 'กำลังดำเนินการ', resolved: 'แก้แล้ว', closed: 'ปิดแล้ว' };
export const STATUS_CLASS = { pending: 'pend', in_progress: 'prog', resolved: 'res', closed: 'closed' };
export const CATEGORY_TH = { ai_misread: 'AI อ่านผิด', bug: 'บั๊ก', ux: 'ใช้งานยาก', feature: 'ฟีเจอร์ใหม่', other: 'อื่น ๆ' };
export const CATEGORY_CLASS = { ai_misread: 'c-ai', bug: 'c-bug', ux: 'c-ux', feature: 'c-feat', other: 'c-other' };
// นิยามหมวดปัญหา (ปุ่ม i ในหน้าคำร้องของแอดมิน)
export const CATEGORY_DEF = [
  ['AI อ่านผิด', 'ระบบทำงานปกติ แต่ผลจาก AI ผิด เช่น สแกนใบเสร็จแล้ววันที่ผิด, "กาแฟ 65" ได้หมวดผิด'],
  ['บั๊ก', 'ระบบทำงานผิดพลาด เช่น หน้าโหลดไม่ขึ้น, กดบันทึกแล้ว error, ยอดคำนวณผิด'],
  ['ใช้งานยาก', 'ระบบทำงานถูก แต่ผู้ใช้หาไม่เจอ งง หรือขั้นตอนเยอะ'],
  ['ฟีเจอร์ใหม่', 'อยากได้สิ่งที่ยังไม่มี'],
  ['อื่น ๆ', 'ไม่เข้าหมวดไหน เช่น คำชม ถามวิธีใช้ทั่วไป'],
];

// 2026-12-06T08:40 -> "6 ธ.ค. 08:40"
export function thDateTime(v) {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });
  const time = d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Bangkok' });
  return `${date} ${time}`;
}

// ข้อมูลประกอบอัตโนมัติของ "แจ้งปัญหา": หน้าที่ใช้อยู่ก่อนมาหน้าติดต่อเรา ประเภทอุปกรณ์ เบราว์เซอร์ (ไม่มีข้อมูลการเงิน)
const LAST_PAGE_KEY = 'finance_last_page';
export function rememberPage(path) {
  if (!path || path.startsWith('/contact') || path.startsWith('/login')) return;
  try { sessionStorage.setItem(LAST_PAGE_KEY, path); } catch { /* ignore */ }
}
export function deviceContext(ua = (typeof navigator !== 'undefined' ? navigator.userAgent : ''), width = (typeof window !== 'undefined' ? window.innerWidth : 1200)) {
  let page = '';
  try { page = sessionStorage.getItem(LAST_PAGE_KEY) || ''; } catch { /* ignore */ }
  const tablet = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));
  const device = tablet ? 'แท็บเล็ต' : /Mobi|iPhone|Android/i.test(ua) || width < 600 ? 'มือถือ' : 'คอมพิวเตอร์';
  const m = ua.match(/(Edg|OPR|SamsungBrowser|Firefox|Chrome|CriOS|FxiOS)\/(\d+)/) || ua.match(/Version\/(\d+).*Safari/);
  let browser = '';
  if (m && m.length === 3) browser = `${{ Edg: 'Edge', OPR: 'Opera', SamsungBrowser: 'Samsung Internet', CriOS: 'Chrome', FxiOS: 'Firefox' }[m[1]] || m[1]} ${m[2]}`;
  else if (m) browser = `Safari ${m[1]}`;
  return { page, device, browser };
}

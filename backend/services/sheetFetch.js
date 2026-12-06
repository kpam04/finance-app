// ดึงข้อมูลจากลิงก์ Google Sheets ที่แชร์แบบ "ทุกคนที่มีลิงก์ดูได้"
// ดึงทั้งไฟล์เป็น Excel (.xlsx ได้ทุกแท็บพร้อมชื่อ) ให้หน้าเว็บเลือกแท็บ + CSV ของแท็บในลิงก์ (ถ้ามีเลขแท็บ) ไว้เลือกแท็บนั้นไว้ก่อน
// ถ้าดึงแบบ Excel ไม่ได้ ใช้ CSV แท็บเดียวแทน
// เซิร์ฟเวอร์เป็นตัวดึงแทนเบราว์เซอร์ (Google ไม่อนุญาตให้หน้าเว็บอื่นดึงตรง) ข้อมูลส่งต่อให้หน้าเว็บทันที ไม่เก็บไว้
// ดึงได้เฉพาะ docs.google.com ตามรูปแบบที่สร้างเองจากรหัสชีต (ไม่ดึงที่อยู่ที่ผู้ใช้ส่งมาตรง ๆ)

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 10000;

class SheetError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const MSG = {
  bad_url: 'ลิงก์นี้ไม่ใช่ Google Sheets (ลิงก์ต้องขึ้นต้นด้วย docs.google.com/spreadsheets)',
  drive_file: 'ลิงก์นี้เป็นไฟล์ใน Google Drive ไม่ใช่ Google Sheets ให้เปิดไฟล์ด้วย Google Sheets แล้วคัดลอกลิงก์ใหม่ หรือดาวน์โหลดไฟล์แล้วอัปโหลดแทน',
  not_shared: 'เปิดชีตนี้ไม่ได้ ชีตอาจยังไม่ได้ตั้งแชร์เป็น "ทุกคนที่มีลิงก์ดูได้"',
  too_big: 'ชีตนี้ใหญ่เกิน 5 MB',
  empty: 'ชีตนี้ไม่มีข้อมูล',
  failed: 'ดึงข้อมูลจากชีตไม่สำเร็จ ลองอีกครั้ง',
};

// ลิงก์ → { id, published, gid } หรือ null
// รองรับ /spreadsheets/d/<id>/edit#gid=123, ?usp=sharing (ปุ่มแชร์), /spreadsheets/u/1/d/<id> (ล็อกอินหลายบัญชี)
// และลิงก์ "เผยแพร่ไปยังเว็บ" /spreadsheets/d/e/<id>/pubhtml
function parseSheetUrl(raw) {
  if (typeof raw !== 'string' || raw.length > 2000) return null;
  let u;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== 'docs.google.com') return null;
  const m = u.pathname.match(/^\/spreadsheets\/(?:u\/\d{1,2}\/)?d\/(e\/)?([A-Za-z0-9_-]{20,200})(\/|$)/);
  if (!m) return null;
  const fromHash = (u.hash.match(/gid=(\d{1,12})/) || [])[1];
  const fromQuery = u.searchParams.get('gid');
  const gid = fromHash || (fromQuery && /^\d{1,12}$/.test(fromQuery) ? fromQuery : null);
  return { id: m[2], published: !!m[1], gid };
}

// ลิงก์ไฟล์ใน Google Drive (เช่น ไฟล์ Excel ที่อัปไว้) ไม่ใช่ Google Sheets
function isDriveFile(raw) {
  try {
    const u = new URL(String(raw).trim());
    return (u.hostname === 'drive.google.com' && /^\/(file\/d|open)/.test(u.pathname)) || (u.hostname === 'docs.google.com' && /^\/(document|presentation|file)\//.test(u.pathname));
  } catch {
    return false;
  }
}

function exportUrl({ id, published, gid }, format = 'csv') {
  const g = gid && format === 'csv' ? `&gid=${gid}` : '';
  return published
    ? `https://docs.google.com/spreadsheets/d/e/${id}/pub?output=${format}${g}`
    : `https://docs.google.com/spreadsheets/d/${id}/export?format=${format}${g}`;
}

// ปลายทางหลังเปลี่ยนเส้นทางต้องเป็นของ Google ที่ให้ไฟล์ ถ้าไปหน้าเข้าสู่ระบบ = ชีตไม่ได้แชร์
const okHost = (h) => h === 'docs.google.com' || /\.googleusercontent\.com$/.test(h);

async function readLimited(res) {
  if (!res.body || !res.body.getReader) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new SheetError('too_big', MSG.too_big);
    return buf;
  }
  const reader = res.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      try { await reader.cancel(); } catch { /* ignore */ }
      throw new SheetError('too_big', MSG.too_big);
    }
    parts.push(Buffer.from(value));
  }
  return Buffer.concat(parts);
}

// ดึงไฟล์ 1 ครั้ง คืน Buffer (ตรวจปลายทาง / สถานะ / ชนิด / ขนาด)
async function fetchOne(url, { fetchImpl, timeoutMs }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let res;
    try {
      res = await fetchImpl(url, { redirect: 'follow', signal: ctrl.signal });
    } catch {
      throw new SheetError('failed', MSG.failed, 502);
    }
    let host = 'docs.google.com';
    try { if (res.url) host = new URL(res.url).hostname; } catch { /* ignore */ }
    if (!okHost(host)) throw new SheetError('not_shared', MSG.not_shared);
    if (res.status === 401 || res.status === 403 || res.status === 404) throw new SheetError('not_shared', MSG.not_shared);
    if (!res.ok) throw new SheetError('failed', MSG.failed, 502);
    if (/text\/html/i.test(res.headers.get('content-type') || '')) throw new SheetError('not_shared', MSG.not_shared);
    try {
      return await readLimited(res);
    } catch (e) {
      if (e instanceof SheetError) throw e;
      throw new SheetError('failed', MSG.failed, 502);
    }
  } finally {
    clearTimeout(timer);
  }
}

const csvText = (buf) => buf.toString('utf8').replace(/^\uFEFF/, '');

// คืน { xlsx: base64, text?: CSV ของแท็บในลิงก์, gid } หรือ { text } เมื่อดึงแบบ Excel ไม่ได้
async function fetchSheet(raw, { fetchImpl = globalThis.fetch, timeoutMs = TIMEOUT_MS } = {}) {
  const p = parseSheetUrl(raw);
  if (!p) throw new SheetError(isDriveFile(raw) ? 'drive_file' : 'bad_url', isDriveFile(raw) ? MSG.drive_file : MSG.bad_url);
  const opts = { fetchImpl, timeoutMs };
  let xlsx = null;
  try {
    xlsx = await fetchOne(exportUrl(p, 'xlsx'), opts);
  } catch (e) {
    if (e.code === 'not_shared' || e.code === 'too_big') throw e; // ไม่ได้แชร์ / ใหญ่เกิน: ลองแบบ CSV ก็ไม่ได้เหมือนกัน
  }
  if (xlsx && xlsx.length >= 4 && xlsx[0] === 0x50 && xlsx[1] === 0x4b) { // ไฟล์ zip (xlsx) ขึ้นต้นด้วย PK
    const out = { xlsx: xlsx.toString('base64'), gid: p.gid };
    if (p.gid) {
      try { out.text = csvText(await fetchOne(exportUrl(p, 'csv'), opts)); } catch { /* เลือกแท็บไว้ก่อนไม่ได้ ไม่เป็นไร */ }
    }
    return out;
  }
  const text = csvText(await fetchOne(exportUrl(p, 'csv'), opts));
  if (!text.trim()) throw new SheetError('empty', MSG.empty);
  return { text, gid: p.gid };
}

// แบบเดิม: CSV แท็บเดียว
async function fetchSheetCsv(raw, opts = {}) {
  const p = parseSheetUrl(raw);
  if (!p) throw new SheetError('bad_url', MSG.bad_url);
  const text = csvText(await fetchOne(exportUrl(p, 'csv'), { fetchImpl: opts.fetchImpl || globalThis.fetch, timeoutMs: opts.timeoutMs || TIMEOUT_MS }));
  if (!text.trim()) throw new SheetError('empty', MSG.empty);
  return { text };
}

module.exports = { fetchSheet, fetchSheetCsv, parseSheetUrl, exportUrl, isDriveFile, SheetError, MAX_BYTES };

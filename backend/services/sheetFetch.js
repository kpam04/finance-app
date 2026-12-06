// ดึงข้อมูลจากลิงก์ Google Sheets ที่แชร์แบบ "ทุกคนที่มีลิงก์ดูได้" เป็นข้อความ CSV
// เซิร์ฟเวอร์เป็นตัวดึงแทนเบราว์เซอร์ (Google ไม่อนุญาตให้หน้าเว็บอื่นดึงตรง) ข้อมูลส่งต่อให้หน้าเว็บทันที ไม่เก็บไว้
// ดึงได้เฉพาะ docs.google.com ตามรูปแบบที่สร้างเองจากรหัสชีต (ไม่ดึงที่อยู่ที่ผู้ใช้ส่งมาตรง ๆ)

const MAX_BYTES = 2 * 1024 * 1024;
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
  not_shared: 'เปิดชีตนี้ไม่ได้ ชีตอาจยังไม่ได้ตั้งแชร์เป็น "ทุกคนที่มีลิงก์ดูได้"',
  too_big: 'ชีตนี้ใหญ่เกิน 2 MB',
  empty: 'ชีตนี้ไม่มีข้อมูล',
  failed: 'ดึงข้อมูลจากชีตไม่สำเร็จ ลองอีกครั้ง',
};

// ลิงก์ → { id, published, gid } หรือ null
// รองรับ /spreadsheets/d/<id>/edit#gid=123 และลิงก์ "เผยแพร่ไปยังเว็บ" /spreadsheets/d/e/<id>/pubhtml
function parseSheetUrl(raw) {
  if (typeof raw !== 'string' || raw.length > 2000) return null;
  let u;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== 'docs.google.com') return null;
  const m = u.pathname.match(/^\/spreadsheets\/d\/(e\/)?([A-Za-z0-9_-]{20,200})(\/|$)/);
  if (!m) return null;
  const fromHash = (u.hash.match(/gid=(\d{1,12})/) || [])[1];
  const fromQuery = u.searchParams.get('gid');
  const gid = fromHash || (fromQuery && /^\d{1,12}$/.test(fromQuery) ? fromQuery : null);
  return { id: m[2], published: !!m[1], gid };
}

function exportUrl({ id, published, gid }) {
  const g = gid ? `&gid=${gid}` : '';
  return published
    ? `https://docs.google.com/spreadsheets/d/e/${id}/pub?output=csv${g}`
    : `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${g}`;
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

async function fetchSheetCsv(raw, { fetchImpl = globalThis.fetch, timeoutMs = TIMEOUT_MS } = {}) {
  const p = parseSheetUrl(raw);
  if (!p) throw new SheetError('bad_url', MSG.bad_url);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let res;
    try {
      res = await fetchImpl(exportUrl(p), { redirect: 'follow', signal: ctrl.signal, headers: { Accept: 'text/csv' } });
    } catch {
      throw new SheetError('failed', MSG.failed, 502);
    }
    let host = 'docs.google.com';
    try { if (res.url) host = new URL(res.url).hostname; } catch { /* ignore */ }
    if (!okHost(host)) throw new SheetError('not_shared', MSG.not_shared);
    if (res.status === 401 || res.status === 403 || res.status === 404) throw new SheetError('not_shared', MSG.not_shared);
    if (!res.ok) throw new SheetError('failed', MSG.failed, 502);
    if (/text\/html/i.test(res.headers.get('content-type') || '')) throw new SheetError('not_shared', MSG.not_shared);
    let buf;
    try {
      buf = await readLimited(res);
    } catch (e) {
      if (e instanceof SheetError) throw e;
      throw new SheetError('failed', MSG.failed, 502);
    }
    const text = buf.toString('utf8').replace(/^﻿/, '');
    if (!text.trim()) throw new SheetError('empty', MSG.empty);
    return { text };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { fetchSheetCsv, parseSheetUrl, exportUrl, SheetError, MAX_BYTES };

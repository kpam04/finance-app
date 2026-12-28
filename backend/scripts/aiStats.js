/* eslint-disable no-console */
// สรุปสถิติการใช้ AI / กฎ จาก AiEvent (ไม่มีข้อความหรือยอดเงิน) ใช้เป็นตัวเลขในรายงานบทที่ 4
// ใช้: node scripts/aiStats.js              ทั้งหมด (ข้อมูลเก็บย้อนหลังสูงสุด 1 ปี)
//      node scripts/aiStats.js --days=30    เฉพาะ 30 วันล่าสุด
//      node scripts/aiStats.js --json       ผลแบบ JSON (เอาไปทำตาราง/กราฟต่อ)
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const dns = require('node:dns');
const mongoose = require('mongoose');
const { dnsServersFor } = require('../utils/runtimeConfig');
const AiEvent = require('../models/AiEvent');
const { summarize } = require('../services/aiStatsReport');

const arg = (name) => {
  const a = process.argv.find((x) => x.startsWith(`--${name}`));
  if (!a) return null;
  const [, v] = a.split('=');
  return v === undefined ? true : v;
};

const pct = (n, d) => (d > 0 ? `${((n / d) * 100).toFixed(1)}%` : '-');
const ms = (v) => (v == null ? '-' : v >= 1000 ? `${(v / 1000).toFixed(2)} วิ` : `${Math.round(v)} มิลลิวิ`);

function table(title, head, rows) {
  console.log(`\n${title}`);
  const all = [head, ...rows].map((r) => r.map((c) => String(c)));
  const w = head.map((_, i) => Math.max(...all.map((r) => [...r[i]].length)));
  const line = (r) => r.map((c, i) => c + ' '.repeat(w[i] - [...c].length)).join(' | ');
  console.log(line(all[0]));
  console.log(w.map((n) => '-'.repeat(n)).join('-+-'));
  all.slice(1).forEach((r) => console.log(line(r)));
}

const KIND_TH = { 'parse-text': 'แปลงข้อความ (AI)', 'parse-receipt': 'อ่านใบเสร็จ (AI)', 'plan-advice': 'คำแนะนำแผน (AI)', 'rules-text': 'แปลงข้อความ (กฎ)' };
const DETAIL_TH = { timeout: 'ตอบช้าเกินเวลาที่รอ', network: 'เชื่อมต่อผู้ให้บริการไม่ได้', bad_json: 'ตอบกลับมาอ่านไม่ได้', http_429: 'ผู้ให้บริการแจ้งว่าหนาแน่น (429)' };
const detailTh = (d) => (!d ? '-' : DETAIL_TH[d] || (/^http_5/.test(d) ? `ผู้ให้บริการขัดข้อง (${d.slice(5)})` : d));
const REASON_TH = { consent_off: 'ไม่ได้เปิดใช้ AI', quota: 'โควตาหมด', rate: 'ใช้ถี่เกิน', busy: 'ระบบหนาแน่น', timeout: 'AI ตอบช้าเกินเวลาที่หน้าเว็บรอ', cancel: 'ผู้ใช้ยกเลิกการรอ', empty: 'AI ไม่พบรายการ', policy: 'ยังไม่ยอมรับนโยบาย', unavailable: 'ระบบ AI ไม่พร้อม', error: 'AI ผิดพลาด' };

async function main() {
  const days = Number(arg('days')) || 0;
  const servers = dnsServersFor(process.env);
  if (servers) dns.setServers(servers);
  await mongoose.connect(process.env.MONGO_URI);
  const q = days ? { createdAt: { $gte: new Date(Date.now() - days * 86400000) } } : {};
  const events = await AiEvent.find(q).lean();
  const r = summarize(events);

  if (arg('json')) {
    console.log(JSON.stringify({ days: days || 'all', ...r }, null, 2));
    return;
  }

  console.log(`สถิติ AI ${days ? `${days} วันล่าสุด` : 'ทั้งหมด'} — ${events.length} บันทึก, ผู้ใช้ ${r.users} คน`);

  table('1) การเรียก AI', ['งาน', 'ครั้ง', 'สำเร็จ', 'ปฏิเสธก่อนเรียก', 'ล้มเหลว', 'เวลาเฉลี่ย', 'เวลา p90', 'ใช้ตัวสำรอง', 'ไม่ได้ใช้ผล (หมดเวลา / ยกเลิก)'],
    r.calls.map((c) => [KIND_TH[c.kind] || c.kind, c.total, pct(c.ok, c.total - c.rejected), c.rejected, c.failed, ms(c.avgMs), ms(c.p90Ms), c.kind === 'parse-receipt' ? pct(c.fallback, c.ok) : '-', c.kind === 'parse-text' ? `${c.clientTimeout} / ${c.clientCancel}` : '-']));
  console.log('   สำเร็จ % คิดจากครั้งที่เรียก AI จริง (ไม่รวมครั้งที่ถูกปฏิเสธก่อนเรียกเพราะโควตาหมด/หนาแน่น)');
  console.log('   ไม่ได้ใช้ผล = AI ตอบสำเร็จแต่หน้าเว็บรอเกินเวลา (15 วิ ตั้งแต่ 28 ธ.ค. เดิม 10 วิ) หรือผู้ใช้กดยกเลิกการรอ จึงใช้กฎแทน (นับเฉพาะข้อมูลตั้งแต่รอบนี้)');
  if (r.errors.length) table('   รหัสข้อผิดพลาด', ['งาน', 'รหัส', 'สาเหตุ', 'ครั้ง'], r.errors.map((e) => [KIND_TH[e.kind] || e.kind, e.code, detailTh(e.detail), e.count]));
  console.log('   สาเหตุ "-" = ข้อมูลก่อนเริ่มเก็บสาเหตุละเอียด');

  table('2) ใช้กฎแทน AI (แยกตามเหตุผล)', ['เหตุผล', 'ครั้ง'], r.rulesReasons.map((x) => [REASON_TH[x.reason] || x.reason, x.count]));

  table('3) ผลในการ์ดยืนยัน (ต่อรายการ)', ['ที่มา', 'รายการ', 'ยืนยัน', 'ข้าม', 'ยกเลิก', 'แก้ยอด', 'แก้วันที่', 'แก้หมวด', '(เป็นหมวดที่สร้างเอง)', 'แก้ประเภท', 'แก้หมายเหตุ', 'ไม่แก้เลย*', 'ยืนยันเร็ว <2 วิ', 'เวลาเฉลี่ยในการ์ด'],
    r.confirm.map((c) => [KIND_TH[c.kind] || c.kind, c.decided, c.confirmed, c.skipped, c.cancelled,
      pct(c.editedAmount, c.confirmed), pct(c.editedDate, c.confirmed), pct(c.editedCategory, c.confirmed), c.editedCategoryCustom, pct(c.editedType, c.confirmed), pct(c.editedNote, c.confirmed),
      pct(c.unedited, c.confirmed), pct(c.quick, c.timed), ms(c.avgConfirmMs)]));
  console.log('   % แก้ = จำนวนรายการที่แก้ช่องนั้น ÷ รายการที่ยืนยัน / *ไม่แก้เลย นับเฉพาะข้อมูลตั้งแต่รอบ ai-stats');

  table('4) แก้ทีหลังในหน้ารายการ (ภายใน 7 วัน)', ['ที่มา', 'รายการที่ถูกแก้', 'แก้ยอด', 'แก้วันที่', 'แก้หมวด', 'แก้หมายเหตุ'],
    r.late.map((c) => [KIND_TH[c.kind] || c.kind, c.lateEdits, c.lateEditedAmount, c.lateEditedDate, c.lateEditedCategory, c.lateEditedNote]));

  if (r.receiptRules) {
    const x = r.receiptRules;
    table('6) อ่านใบเสร็จ: กฎตรวจซ้ำผลของ AI', ['ใบที่สแกนสำเร็จ', 'กฎหายอดเจอ', 'ยอดตรงกัน', 'ไม่ตรง ใช้ยอดของกฎ', 'AI ไม่ให้ยอด ใช้ของกฎ', 'วันที่ไม่ตรง', 'ใช้วันที่ของกฎ'],
      [[x.scans, pct(x.ruleTotalFound, x.scans), pct(x.totalChecked, x.scans), x.totalConflict, x.amountFromRules, x.dateConflict, x.dateFromRules]]);
    console.log('   ดูคู่กับตาราง 3 (% ที่ผู้ใช้แก้ยอด/วันที่ของใบเสร็จ) เพื่อดูว่ากฎแก้ถูกหรือไม่');
  }

  if (r.advice) {
    table('5) คำแนะนำแผนจาก AI', ['ตัวเลขที่ตรวจ', 'ตรงกับที่ระบบคำนวณ', 'ข้อที่ถูกตัดทิ้ง', 'ชอบ', 'ไม่ชอบ', 'ชอบ %'],
      [[r.advice.numbersChecked, pct(r.advice.numbersOk, r.advice.numbersChecked), r.advice.itemsDropped, r.advice.up, r.advice.down, pct(r.advice.up, r.advice.up + r.advice.down)]]);
  }
}

main()
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => mongoose.connection.close());

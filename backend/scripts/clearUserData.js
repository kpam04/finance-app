// ล้างข้อมูลการเงินทั้งหมดของ 1 บัญชี แต่เก็บบัญชีไว้ (ลบถาวร กู้คืนไม่ได้) รันได้เฉพาะในเครื่องที่มีไฟล์ .env
// วิธีใช้ (ในโฟลเดอร์ backend):  node scripts/clearUserData.js <อีเมลหรือชื่อผู้ใช้>
// ลบ: รายการทั้งหมด (รวมออม/ถอน) งบประมาณ เป้าหมาย รายการประจำ งวดผ่อน หมวดที่สร้างเอง คำแนะนำแผน ประวัติการนำเข้า
//     และการแจ้งเตือนเรื่องการเงิน
// เก็บ: บัญชี/โปรไฟล์ รหัสผ่าน บทบาท คำร้อง (ติดต่อเรา) + การแจ้งเตือนของคำร้องและเรื่องบัญชี สถิติ AI โควตา AI
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const dns = require('node:dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const readline = require('node:readline');
const mongoose = require('mongoose');
const User = require('../models/User');

const M = {
  Transaction: require('../models/Transaction'),
  Budget: require('../models/Budget'),
  Goal: require('../models/Goal'),
  Recurring: require('../models/Recurring'),
  RecurringDismiss: require('../models/RecurringDismiss'),
  Installment: require('../models/Installment'),
  Category: require('../models/Category'),
  PlanAdvice: require('../models/PlanAdvice'),
  ImportBatch: require('../models/ImportBatch'),
  Notification: require('../models/Notification'),
};
// ลำดับการลบ + ชื่อที่แสดง (หมวดของผู้ใช้เอง: หมวดมาตรฐานมี user = null จึงไม่โดนลบ)
const PARTS = [
  ['Transaction', 'รายการ (รวมออม/ถอน)'],
  ['Budget', 'งบประมาณ'],
  ['Goal', 'เป้าหมาย'],
  ['Recurring', 'รายการประจำ'],
  ['RecurringDismiss', 'รายการประจำที่เคยปิดคำแนะนำ'],
  ['Installment', 'รายการผ่อน'],
  ['Category', 'หมวดที่สร้างเอง'],
  ['PlanAdvice', 'คำแนะนำแผน'],
  ['ImportBatch', 'ประวัติการนำเข้า'],
  ['Notification', 'การแจ้งเตือนเรื่องการเงิน'],
];
const KEEP_NOTIFY = ['support', 'account'];
const filterFor = (name, userId) => (name === 'Notification' ? { user: userId, kind: { $nin: KEEP_NOTIFY } } : { user: userId });

function ask(q) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    let done = false;
    rl.question(q, (a) => { done = true; rl.close(); resolve(a.trim()); });
    rl.on('close', () => { if (!done) resolve(null); });
  });
}

async function run() {
  let id = process.argv[2];
  if (!id) id = await ask('อีเมลหรือชื่อผู้ใช้ของบัญชีที่จะล้างข้อมูล: ');
  id = String(id || '').trim().toLowerCase();
  if (!id) return 1;
  const u = await User.findOne(id.includes('@') ? { email: id } : { username: id });
  if (!u) {
    console.error(`ไม่พบบัญชี ${id}`);
    return 1;
  }
  const counts = {};
  for (const [name] of PARTS) counts[name] = await M[name].countDocuments(filterFor(name, u._id));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log('บัญชี');
  console.log(`  ชื่อ        : ${u.fullName || [u.firstName, u.lastName].filter(Boolean).join(' ') || '-'}`);
  console.log(`  อีเมล       : ${u.email}`);
  console.log(`  ชื่อผู้ใช้    : ${u.username || '-'}`);
  console.log(`  บทบาท       : ${u.role}`);
  console.log('');
  console.log('ข้อมูลที่จะถูกลบ');
  for (const [name, label] of PARTS) console.log(`  ${label.padEnd(30)} ${counts[name]}`);
  console.log('');
  if (total === 0) {
    console.log('บัญชีนี้ไม่มีข้อมูลการเงินให้ลบ');
    return 0;
  }
  console.log('บัญชี โปรไฟล์ รหัสผ่าน และคำร้องยังอยู่ · ลบแล้วกู้คืนไม่ได้');
  const confirm = await ask('พิมพ์อีเมลของบัญชีนี้อีกครั้งเพื่อยืนยัน (Enter เพื่อยกเลิก): ');
  if (!confirm || confirm.toLowerCase() !== u.email) {
    console.log('ยกเลิก ไม่มีการเปลี่ยนแปลง');
    return 0;
  }
  for (const [name, label] of PARTS) {
    const r = await M[name].deleteMany(filterFor(name, u._id));
    console.log(`  ลบ${label} ${r.deletedCount}`);
  }
  console.log(`ล้างข้อมูลการเงินของ ${u.email} เรียบร้อย`);
  return 0;
}

(async () => {
  let code = 1;
  try {
    await mongoose.connect(process.env.MONGO_URI);
    code = await run();
  } catch (e) {
    console.error(e.message || e);
  } finally {
    await mongoose.disconnect();
  }
  process.exitCode = code;
})();

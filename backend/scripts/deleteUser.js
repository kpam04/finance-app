// ลบบัญชีผู้ใช้/แอดมิน 1 บัญชีพร้อมข้อมูลทั้งหมด (ลบถาวร กู้คืนไม่ได้) รันได้เฉพาะในเครื่องที่มีไฟล์ .env
// วิธีใช้ (ในโฟลเดอร์ backend):  node scripts/deleteUser.js <อีเมล>
//  1) แสดงข้อมูลบัญชี + จำนวนข้อมูลที่จะถูกลบ (ไม่ลบบัญชีเจ้าของ)
//  2) ต้องพิมพ์อีเมลของบัญชีนั้นซ้ำเพื่อยืนยัน
//  3) บันทึกลงบันทึกกิจกรรม (ลบบัญชีผู้ใช้) แล้วลบด้วยขั้นตอนเดียวกับการลบบัญชีในแอป (services/accountDeletion.js)
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const dns = require('node:dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const readline = require('node:readline');
const mongoose = require('mongoose');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const Budget = require('../models/Budget');
const Goal = require('../models/Goal');
const Ticket = require('../models/Ticket');
const { recordAudit } = require('../services/audit');
const { deleteUserData } = require('../services/accountDeletion');

const ROLE_TH = { owner: 'เจ้าของ', admin: 'แอดมิน', user: 'ผู้ใช้' };

function ask(q) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    let done = false;
    rl.question(q, (a) => { done = true; rl.close(); resolve(a.trim()); });
    rl.on('close', () => { if (!done) resolve(null); });
  });
}

async function run() {
  let email = process.argv[2];
  if (!email) email = await ask('อีเมลของบัญชีที่จะลบ: ');
  email = String(email || '').trim().toLowerCase();
  if (!email) return 1;
  const u = await User.findOne({ email });
  if (!u) {
    console.error(`ไม่พบบัญชีที่ใช้อีเมล ${email}`);
    return 1;
  }
  if (u.role === 'owner') {
    console.error('ลบบัญชีเจ้าของระบบไม่ได้');
    return 1;
  }
  const [tx, budgets, goals, tickets] = await Promise.all([
    Transaction.countDocuments({ user: u._id }),
    Budget.countDocuments({ user: u._id }),
    Goal.countDocuments({ user: u._id }),
    Ticket.countDocuments({ user: u._id }),
  ]);
  console.log('บัญชีที่จะลบ');
  console.log(`  ชื่อ        : ${u.fullName || [u.firstName, u.lastName].filter(Boolean).join(' ') || '-'}`);
  console.log(`  อีเมล       : ${u.email}`);
  console.log(`  ชื่อผู้ใช้    : ${u.username || '-'}`);
  console.log(`  บทบาท       : ${ROLE_TH[u.role] || u.role}`);
  console.log(`  ข้อมูลที่จะถูกลบด้วย: รายการ ${tx} · งบประมาณ ${budgets} · เป้าหมาย ${goals} · คำร้อง ${tickets} (รวมหมวดที่สร้างเอง รายการประจำ การแจ้งเตือน ฯลฯ)`);
  console.log('');
  console.log('ลบแล้วกู้คืนไม่ได้');
  const confirm = await ask('พิมพ์อีเมลของบัญชีนี้อีกครั้งเพื่อยืนยันการลบ (Enter เพื่อยกเลิก): ');
  if (!confirm || confirm.toLowerCase() !== u.email) {
    console.log('ยกเลิก ไม่มีการเปลี่ยนแปลง');
    return 0;
  }
  await recordAudit({ actor: null, action: 'delete_user', target: u, reason: `ลบด้วยสคริปต์ในเครื่อง (${ROLE_TH[u.role] || u.role})` });
  await deleteUserData(u._id);
  console.log(`ลบบัญชี ${u.email} และข้อมูลทั้งหมดเรียบร้อย`);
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

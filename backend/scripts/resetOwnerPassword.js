// จัดการบัญชี "เจ้าของระบบ" (owner) ในเครื่อง: ดูอีเมล / ตั้งรหัสผ่านใหม่ / เปลี่ยนอีเมล รันได้เฉพาะในเครื่องที่มีไฟล์ .env เท่านั้น
// วิธีใช้ (ในโฟลเดอร์ backend):  node scripts/resetOwnerPassword.js
//  1) แสดงอีเมลและชื่อผู้ใช้ของบัญชีเจ้าของบนหน้าจอเครื่องนี้ (ถ้าแค่อยากรู้อีเมล กด Enter เพื่อออกได้เลย)
//  2) เลือก 1 = ตั้งรหัสผ่านใหม่ (พิมพ์ 2 ครั้ง ตัวอักษรไม่แสดงบนจอ ตรวจกฎเดียวกับตอนสมัคร)
//          ทุกเครื่องที่เคยเข้าสู่ระบบบัญชีนี้ต้องเข้าสู่ระบบใหม่
//     เลือก 2 = เปลี่ยนอีเมล (พิมพ์ 2 ครั้ง ต้องไม่ซ้ำกับบัญชีอื่น) ยังเข้าสู่ระบบอยู่ได้ตามเดิม
//  3) ทุกการเปลี่ยนบันทึกลงบันทึกกิจกรรม (เห็นเฉพาะเจ้าของ ไม่เก็บรหัสผ่าน)
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const dns = require('node:dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const readline = require('node:readline');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const User = require('../models/User');
const v = require('../utils/userValidation');
const { recordAudit, maskEmail } = require('../services/audit');

// ถาม-ตอบทางหน้าจอ รองรับทั้งพิมพ์เองและส่งข้อความผ่านท่อ (pipe) ช่องรหัสผ่านไม่แสดงตัวอักษรที่พิมพ์
function makePrompter() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
  const queue = [];
  const waiters = [];
  let closed = false;
  rl.on('line', (l) => (waiters.length ? waiters.shift()(l) : queue.push(l)));
  rl.on('close', () => {
    closed = true;
    while (waiters.length) waiters.shift()(null);
  });
  rl.muted = false;
  rl._writeToOutput = function (s) {
    if (!rl.muted) rl.output.write(s);
  };
  const next = () =>
    queue.length ? Promise.resolve(queue.shift()) : closed ? Promise.resolve(null) : new Promise((r) => waiters.push(r));
  return {
    async ask(q) {
      process.stdout.write(q);
      const a = await next();
      return a === null ? null : a.trim();
    },
    async askHidden(q) {
      process.stdout.write(q);
      rl.muted = true;
      const a = await next();
      rl.muted = false;
      process.stdout.write('\n');
      return a;
    },
    close: () => rl.close(),
  };
}

// เปลี่ยนอีเมลของเจ้าของ: ตรวจรูปแบบ (ไม่จำกัดโดเมนแบบตอนสมัคร) + ไม่ซ้ำกับบัญชีอื่น + ยืนยันก่อนบันทึก
async function changeEmail(p, owner) {
  const e1 = await p.ask('อีเมลใหม่: ');
  if (e1 === null) return 1;
  const em = v.checkEmail(e1);
  if (em.error) {
    console.error(em.error);
    return 1;
  }
  const e2 = await p.ask('พิมพ์อีเมลใหม่อีกครั้ง: ');
  if (e2 === null) return 1;
  if (v.cleanText(e2).toLowerCase() !== em.value) {
    console.error('อีเมลทั้งสองครั้งไม่ตรงกัน ไม่มีการเปลี่ยนแปลง');
    return 1;
  }
  if (em.value === owner.email) {
    console.log('เป็นอีเมลเดิมอยู่แล้ว ไม่มีการเปลี่ยนแปลง');
    return 0;
  }
  if (await User.findOne({ email: em.value, _id: { $ne: owner._id } })) {
    console.error('อีเมลนี้มีบัญชีอื่นใช้อยู่แล้ว ไม่มีการเปลี่ยนแปลง');
    return 1;
  }
  const ok = await p.ask(`เปลี่ยนอีเมลจาก ${owner.email} เป็น ${em.value}? (พิมพ์ yes เพื่อยืนยัน): `);
  if (ok !== 'yes') {
    console.log('ไม่มีการเปลี่ยนแปลง');
    return 0;
  }
  await recordAudit({ actor: null, action: 'owner_email_change', target: owner, reason: `อีเมลใหม่ ${maskEmail(em.value)} (สคริปต์ในเครื่อง)` });
  await User.updateOne({ _id: owner._id }, { $set: { email: em.value } });
  console.log(`เปลี่ยนอีเมลเรียบร้อย ครั้งต่อไปเข้าสู่ระบบด้วย ${em.value}${owner.username ? ` หรือชื่อผู้ใช้ ${owner.username}` : ''} และรหัสผ่านเดิม`);
  return 0;
}

async function run(p) {
  const owner = await User.findOne({ role: 'owner' });
  if (!owner) {
    console.error('ยังไม่มีบัญชีเจ้าของระบบ ใช้ node scripts/makeOwner.js เพื่อสร้าง');
    return 1;
  }
  console.log('บัญชีเจ้าของระบบ');
  console.log(`  ชื่อ        : ${owner.fullName || [owner.firstName, owner.lastName].filter(Boolean).join(' ') || '-'}`);
  console.log(`  อีเมล       : ${owner.email}`);
  console.log(`  ชื่อผู้ใช้    : ${owner.username ? owner.username : '(ยังไม่ได้ตั้ง)'}`);
  console.log(`  สถานะ       : ${owner.status === 'suspended' ? 'ถูกระงับ' : 'ใช้งานได้'}`);
  console.log('');

  console.log('ต้องการทำอะไร');
  console.log('  1 = ตั้งรหัสผ่านใหม่');
  console.log('  2 = เปลี่ยนอีเมล');
  const choice = await p.ask('พิมพ์ 1 หรือ 2 (Enter เพื่อออก): ');
  if (choice === '2') return changeEmail(p, owner);
  if (choice !== '1' && choice !== 'yes') {
    console.log('ไม่มีการเปลี่ยนแปลง');
    return 0;
  }

  const pw1 = await p.askHidden('รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร): ');
  const pw2 = await p.askHidden('ยืนยันรหัสผ่านใหม่: ');
  if (pw1 === null || pw2 === null) return 1;
  const pw = v.checkPassword(pw1);
  if (pw.error) {
    console.error(pw.error);
    return 1;
  }
  if (pw1 !== pw2) {
    console.error('รหัสผ่านและการยืนยันไม่ตรงกัน ไม่มีการเปลี่ยนแปลง');
    return 1;
  }

  await recordAudit({ actor: null, action: 'owner_password_reset', target: owner, reason: 'รีเซ็ตรหัสผ่านด้วยสคริปต์ในเครื่อง' });
  await User.updateOne({ _id: owner._id }, { $set: { passwordHash: await bcrypt.hash(pw.value, 10) }, $inc: { tokenVersion: 1 } });
  console.log('ตั้งรหัสผ่านใหม่เรียบร้อย เข้าสู่ระบบด้วยอีเมล' + (owner.username ? 'หรือชื่อผู้ใช้' : '') + 'ด้านบนและรหัสผ่านใหม่ได้เลย');
  return 0;
}

(async () => {
  const p = makePrompter();
  let code = 1;
  try {
    await mongoose.connect(process.env.MONGO_URI);
    code = await run(p);
  } catch (e) {
    console.error(e.message || e);
  } finally {
    p.close();
    await mongoose.disconnect();
  }
  process.exitCode = code;
})();

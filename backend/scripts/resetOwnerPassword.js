// รีเซ็ตรหัสผ่านของ "เจ้าของระบบ" (owner) กรณีลืมอีเมลหรือรหัสผ่าน รันได้เฉพาะในเครื่องที่มีไฟล์ .env เท่านั้น
// วิธีใช้ (ในโฟลเดอร์ backend):  node scripts/resetOwnerPassword.js
//  1) แสดงอีเมลและชื่อผู้ใช้ของบัญชีเจ้าของบนหน้าจอเครื่องนี้ (ถ้าแค่อยากรู้อีเมล ตอบ no ได้เลย)
//  2) พิมพ์ yes เพื่อตั้งรหัสผ่านใหม่ (พิมพ์ 2 ครั้ง ตัวอักษรไม่แสดงบนจอ ตรวจกฎเดียวกับตอนสมัคร)
//  3) บันทึกรหัสใหม่แบบเข้ารหัส ทุกเครื่องที่เคยเข้าสู่ระบบบัญชีนี้ต้องเข้าสู่ระบบใหม่ และบันทึกลงบันทึกกิจกรรม (ไม่เก็บรหัสผ่าน)
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const dns = require('node:dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const readline = require('node:readline');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const User = require('../models/User');
const v = require('../utils/userValidation');
const { recordAudit } = require('../services/audit');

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

  const ok = await p.ask('ตั้งรหัสผ่านใหม่ให้บัญชีนี้? (พิมพ์ yes เพื่อยืนยัน หรือ Enter เพื่อออก): ');
  if (ok !== 'yes') {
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

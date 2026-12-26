// ดูรายชื่อเจ้าของ + แอดมิน (อีเมลเต็ม) และจำนวนบัญชีทั้งหมด — อ่านอย่างเดียว ไม่แก้ข้อมูล
// รันได้เฉพาะในเครื่องที่มีไฟล์ .env วิธีใช้ (ในโฟลเดอร์ backend):  node scripts/listStaff.js
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const dns = require('node:dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const mongoose = require('mongoose');
const User = require('../models/User');

const ROLE_TH = { owner: 'เจ้าของ', admin: 'แอดมิน', user: 'ผู้ใช้' };

(async () => {
  let code = 1;
  try {
    await mongoose.connect(process.env.MONGO_URI);
    const staff = await User.find({ role: { $in: ['owner', 'admin'] } })
      .select('role email username firstName lastName fullName status createdAt').sort({ role: -1, createdAt: 1 }).lean();
    console.log(`เจ้าของ + แอดมิน (${staff.length} บัญชี)`);
    console.table(staff.map((u) => ({
      บทบาท: ROLE_TH[u.role] || u.role,
      อีเมล: u.email,
      ชื่อผู้ใช้: u.username || '-',
      ชื่อ: u.fullName || [u.firstName, u.lastName].filter(Boolean).join(' ') || '-',
      สถานะ: u.status === 'suspended' ? 'ถูกระงับ' : 'ใช้งานได้',
      สมัครเมื่อ: u.createdAt ? new Date(u.createdAt).toISOString().slice(0, 10) : '-',
    })));
    const [total, owners, admins, users, suspended] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ role: 'owner' }),
      User.countDocuments({ role: 'admin' }),
      User.countDocuments({ role: 'user' }),
      User.countDocuments({ status: 'suspended' }),
    ]);
    console.log(`บัญชีทั้งหมด ${total} · เจ้าของ ${owners} · แอดมิน ${admins} · ผู้ใช้ทั่วไป ${users} · ถูกระงับ ${suspended}`);
    code = 0;
  } catch (e) {
    console.error(e.message || e);
  } finally {
    await mongoose.disconnect();
  }
  process.exitCode = code;
})();

const mongoose = require('mongoose');
const AiEvent = require('../models/AiEvent');

// สถิติการใช้ AI / กฎ สำหรับวัดผลในรายงาน (ไม่เก็บข้อความ รูป หรือยอดเงิน)
// เป็นส่วนเสริมแยกขาด: ไม่มีฟีเจอร์ไหนอ่านค่าไปใช้ บันทึกไม่สำเร็จก็ไม่กระทบการใช้งาน
// ปิดได้ด้วย AI_STATS_ENABLED=false ใน .env (ค่าเริ่มต้น = เปิด)

const LATE_EDIT_DAYS = 7; // แก้รายการในหน้ารายการภายในกี่วันหลังบันทึก ถึงนับเป็น "แก้ทีหลัง"
const QUICK_CONFIRM_MS = 2000; // กดยืนยันเร็วกว่านี้ = อาจไม่ได้ตรวจ (รายงานแยก)

const enabled = () => !/^(0|false|off|no)$/i.test(String(process.env.AI_STATS_ENABLED ?? '').trim());

// สร้างบันทึก 1 แถว: คืนแถวที่สร้าง หรือ null (ปิดอยู่ / บันทึกไม่สำเร็จ)
async function logEvent(data) {
  if (!enabled()) return null;
  try {
    return await AiEvent.create(data);
  } catch (e) {
    console.error('[aiStats]', e.message);
    return null;
  }
}

// รหัสบันทึกที่หน้าเว็บแนบมากับรายการ: ต้องเป็นของผู้ใช้คนนี้ ไม่ใช่ก็ไม่ผูก (ไม่ error)
async function ownEventId(userId, id) {
  if (!enabled() || !id || !mongoose.isValidObjectId(id)) return null;
  try {
    return (await AiEvent.exists({ _id: id, user: userId })) ? id : null;
  } catch {
    return null;
  }
}

// รายการที่มาจาก AI/กฎ ถูกแก้ในหน้ารายการภายหลัง: นับว่าแก้ช่องไหน (ไม่รอผล ล้มเหลวเงียบ)
//  before / after: { amount, category, date, note } ของรายการก่อน/หลังแก้
function lateEdit(userId, tx, before, after) {
  if (!enabled() || !tx || !tx.ai_event) return;
  const created = tx.createdAt ? new Date(tx.createdAt).getTime() : 0;
  if (!created || Date.now() - created > LATE_EDIT_DAYS * 86400000) return;
  const inc = {};
  if (Number(before.amount) !== Number(after.amount)) inc.lateEditedAmount = 1;
  if (String(before.category) !== String(after.category)) inc.lateEditedCategory = 1;
  if (new Date(before.date).getTime() !== new Date(after.date).getTime()) inc.lateEditedDate = 1;
  if (String(before.note || '').trim() !== String(after.note || '').trim()) inc.lateEditedNote = 1;
  if (!Object.keys(inc).length) return;
  inc.lateEdits = 1;
  AiEvent.updateOne({ _id: tx.ai_event, user: userId }, { $inc: inc }).catch(() => {});
}

module.exports = { enabled, logEvent, ownEventId, lateEdit, LATE_EDIT_DAYS, QUICK_CONFIRM_MS };

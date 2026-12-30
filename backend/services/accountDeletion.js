const User = require('../models/User');
const Transaction = require('../models/Transaction');
const Budget = require('../models/Budget');
const Recurring = require('../models/Recurring');
const Category = require('../models/Category');
const Notification = require('../models/Notification');
const AiUsage = require('../models/AiUsage');
const AiEvent = require('../models/AiEvent');
const Goal = require('../models/Goal');
const PlanAdvice = require('../models/PlanAdvice');
const RecurringDismiss = require('../models/RecurringDismiss');
const FreqAlert = require('../models/FreqAlert');
const TermUse = require('../models/TermUse');
const Installment = require('../models/Installment');
const UsernameRequest = require('../models/UsernameRequest');
const Ticket = require('../models/Ticket');
const TicketMessage = require('../models/TicketMessage');
const ImportBatch = require('../models/ImportBatch');
const AnnouncementSeen = require('../models/AnnouncementSeen');
const ChatMessage = require('../models/ChatMessage');
const UserTerm = require('../models/UserTerm');
const ChatPhrase = require('../models/ChatPhrase');

// ลบข้อมูลทั้งหมดของผู้ใช้ แล้วลบบัญชีเป็นขั้นสุดท้าย (ถ้าขัดข้องกลางทาง สั่งซ้ำได้)
// ใช้ร่วมกันระหว่าง "ผู้ใช้ลบบัญชีตัวเอง" และ "admin ลบบัญชี" ส่วนที่เพิ่มในอนาคต (เช่น เรื่องร้องเรียน) ให้เพิ่มที่นี่ที่เดียว
async function deleteUserData(userId) {
  await Notification.deleteMany({ user: userId });
  await Transaction.deleteMany({ user: userId });
  await Recurring.deleteMany({ user: userId });
  await Budget.deleteMany({ user: userId });
  await Category.deleteMany({ user: userId }); // เฉพาะหมวดของผู้ใช้เอง (หมวดมาตรฐานมี user = null)
  await AiUsage.deleteMany({ user: userId });
  await ChatMessage.deleteMany({ user: userId });
  await UserTerm.deleteMany({ user: userId });
  await ChatPhrase.deleteMany({ user: userId });
  await AiEvent.deleteMany({ user: userId });
  await Goal.deleteMany({ user: userId });
  await PlanAdvice.deleteMany({ user: userId });
  await RecurringDismiss.deleteMany({ user: userId });
  await FreqAlert.deleteMany({ user: userId });
  await TermUse.deleteMany({ user: userId });
  await Installment.deleteMany({ user: userId });
  await UsernameRequest.deleteMany({ user: userId });
  const tickets = await Ticket.find({ user: userId }).select('_id').lean(); // คำร้อง (ติดต่อเรา) + ข้อความและรูปที่แนบ
  await TicketMessage.deleteMany({ ticket: { $in: tickets.map((t) => t._id) } });
  await Ticket.deleteMany({ user: userId });
  await ImportBatch.deleteMany({ user: userId });
  await AnnouncementSeen.deleteMany({ user: userId });
  await User.deleteOne({ _id: userId });
}

module.exports = { deleteUserData };

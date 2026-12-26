const express = require('express');
const AuditLog = require('../models/AuditLog');
const Ticket = require('../models/Ticket');
const Announcement = require('../models/Announcement');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const { GROUPS, LABEL_TH, ROLE_TH, hiddenGroupsFor, buildAuditFilter, detailText, roleOf } = require('../services/auditView');

// บันทึกกิจกรรมของผู้ดูแล (เจ้าของและแอดมินดูได้อย่างเดียว ไม่มีการแก้หรือลบ) ไม่มีข้อมูลการเงินของผู้ใช้
// แอดมินไม่เห็นการเปลี่ยนบทบาทและเรื่องของบัญชีเจ้าของ (ทั้งรายการ ตัวเลข รายชื่อผู้ทำ และ CSV)
const router = express.Router();
router.use(auth, requireRole('admin', 'owner'));

const PAGE_SIZE = 20;
const EXPORT_MAX = 5000;
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(e);
  res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดของระบบ' });
});
const bad = (res, message) => res.status(400).json({ success: false, message });
const sortNewest = { createdAt: -1, _id: -1 };

// ลิงก์ไปหน้าที่เกี่ยวข้อง: คำร้อง (ถ้ายังมีอยู่) / ประกาศ (ถ้ายังไม่ถูกลบ) / อื่น ๆ ไม่มีลิงก์
async function linksFor(rows) {
  const ticketIds = rows.filter((r) => GROUPS.ticket.includes(r.action) && r.ref).map((r) => r.ref);
  const annIds = rows.filter((r) => GROUPS.announcement.includes(r.action) && r.target).map((r) => r.target);
  const [tickets, anns] = await Promise.all([
    ticketIds.length ? Ticket.find({ _id: { $in: ticketIds } }).select('_id').lean() : [],
    annIds.length ? Announcement.find({ _id: { $in: annIds } }).select('_id').lean() : [],
  ]);
  const tSet = new Set(tickets.map((t) => String(t._id)));
  const aSet = new Set(anns.map((a) => String(a._id)));
  return (r) => {
    if (GROUPS.ticket.includes(r.action) && r.ref && tSet.has(String(r.ref))) return { to: `/admin/tickets/${r.ref}`, label: 'เปิดคำร้อง' };
    if (GROUPS.announcement.includes(r.action) && r.target && aSet.has(String(r.target))) return { to: '/admin/announcements', label: 'ไปหน้าประกาศ' };
    return null;
  };
}

// รายชื่อผู้ทำสำหรับตัวกรอง (ทุกคนที่เคยมีบันทึก ใช้อีเมลและบทบาทล่าสุด) + สคริปต์ในเครื่องถ้าเคยมี
async function actorList(match) {
  const rows = await AuditLog.aggregate([
    { $match: match },
    { $sort: { createdAt: -1 } },
    { $group: { _id: '$actor', email: { $first: '$actorEmailMasked' }, role: { $first: '$actorRole' } } },
  ]);
  return rows
    .map((a) => (a._id ? { id: String(a._id), email: a.email || '', role: a.role || '' } : { id: 'script', email: '', role: 'script' }))
    .sort((x, y) => (x.id === 'script') - (y.id === 'script') || (x.role === 'owner' ? -1 : 0) - (y.role === 'owner' ? -1 : 0) || x.email.localeCompare(y.email));
}

router.get('/', wrap(async (req, res) => {
  const hidden = hiddenGroupsFor(req.userRole);
  const f = buildAuditFilter(req.query, Date.now(), hidden);
  if (f.error) return bad(res, f.error);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const groupKeys = Object.keys(GROUPS).filter((g) => !hidden.includes(g));
  const visible = hidden.length ? { action: f.base.action } : {};
  const [total, rows, all, perGroup, actors] = await Promise.all([
    AuditLog.countDocuments(f.filter),
    AuditLog.find(f.filter).sort(sortNewest).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
    AuditLog.countDocuments(f.base),
    Promise.all(groupKeys.map((g) => AuditLog.countDocuments({ ...f.base, action: { $in: GROUPS[g] } }))),
    actorList(visible),
  ]);
  const link = await linksFor(rows);
  const counts = { all };
  groupKeys.forEach((g, i) => { counts[g] = perGroup[i]; });
  res.json({
    success: true,
    data: rows.map((r) => ({
      audit_id: r._id,
      action: r.action,
      actor_role: roleOf(r),
      actor_email: r.actorEmailMasked || '',
      target_email: r.targetEmailMasked || '',
      reason: r.reason || '',
      created_at: r.createdAt,
      link: link(r),
    })),
    counts,
    actors,
    pagination: { page, limit: PAGE_SIZE, total },
  });
}));

const csvCell = (v) => {
  let s = String(v === undefined || v === null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
};

// ดาวน์โหลด CSV ตามตัวกรองเดียวกับหน้ารายการ (เวลาไทย, UTF-8 + BOM ให้ Excel อ่านภาษาไทยถูก)
router.get('/export', wrap(async (req, res) => {
  const f = buildAuditFilter(req.query, Date.now(), hiddenGroupsFor(req.userRole));
  if (f.error) return bad(res, f.error);
  const total = await AuditLog.countDocuments(f.filter);
  if (total > EXPORT_MAX) return bad(res, `มี ${total.toLocaleString('en-US')} รายการ เกิน ${EXPORT_MAX.toLocaleString('en-US')} รายการต่อไฟล์ กรุณาเลือกช่วงเวลาให้แคบลง`);
  const rows = await AuditLog.find(f.filter).sort(sortNewest).lean();
  const lines = [['วันที่', 'เวลา', 'การกระทำ', 'ผู้ทำ', 'บทบาท', 'รายละเอียด'].map(csvCell).join(',')];
  for (const r of rows) {
    const th = new Date(new Date(r.createdAt).getTime() + 7 * 3600 * 1000).toISOString();
    const role = roleOf(r);
    lines.push([
      th.slice(0, 10),
      th.slice(11, 16),
      LABEL_TH[r.action] || r.action,
      role === 'script' ? ROLE_TH.script : r.actorEmailMasked || '',
      role === 'script' ? '' : ROLE_TH[role] || role,
      detailText(r),
    ].map(csvCell).join(','));
  }
  const day = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="activity_log_${day}.csv"; filename*=UTF-8''${encodeURIComponent(`บันทึกกิจกรรม_${day}.csv`)}`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(`\uFEFF${lines.join('\r\n')}\r\n`);
}));

module.exports = router;

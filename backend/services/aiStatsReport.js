// คำนวณสรุปสถิติจากแถว AiEvent (ฟังก์ชันล้วน ไม่แตะฐานข้อมูล) ใช้ร่วมกับ scripts/aiStats.js และหน้าสถิติ AI ฝั่งแอดมินในอนาคต
const AI_KINDS = ['parse-text', 'parse-receipt', 'plan-advice'];
const CONFIRM_KINDS = ['parse-text', 'parse-receipt', 'rules-text'];
const REJECT_CODES = ['QUOTA', 'BUSY_LOCAL']; // ถูกปฏิเสธก่อนเรียกบริการ AI

const sum = (rows, k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
const kindOf = (e) => e.kind || 'parse-text';

function percentile(values, p) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}

function summarize(events) {
  const users = new Set(events.map((e) => String(e.user))).size;

  // คำขอ AI ที่ผู้ใช้ไม่ได้ใช้ผล เพราะหน้าเว็บรอเกินเวลา หรือผู้ใช้กดยกเลิกการรอ แล้วใช้กฎแทน (จับคู่ด้วยรหัสอ้างอิง)
  const refsOf = (reason) => new Set(events.filter((e) => kindOf(e) === 'rules-text' && e.timeoutRef && (e.fallbackReason || 'timeout') === reason).map((e) => e.timeoutRef));
  const timeoutRefs = refsOf('timeout');
  const cancelRefs = refsOf('cancel');

  const calls = AI_KINDS.map((kind) => {
    const rows = events.filter((e) => kindOf(e) === kind);
    const rejected = rows.filter((e) => !e.ok && REJECT_CODES.includes(e.errorCode)).length;
    const okRows = rows.filter((e) => e.ok);
    const lat = okRows.map((e) => e.latencyMs || 0);
    return {
      kind,
      total: rows.length,
      ok: okRows.length,
      rejected,
      failed: rows.length - okRows.length - rejected,
      avgMs: lat.length ? lat.reduce((a, b) => a + b, 0) / lat.length : null,
      p90Ms: percentile(lat, 90),
      fallback: okRows.filter((e) => e.fallbackUsed).length,
      clientTimeout: rows.filter((e) => e.clientRef && timeoutRefs.has(e.clientRef)).length,
      clientCancel: rows.filter((e) => e.clientRef && cancelRefs.has(e.clientRef)).length,
    };
  }).filter((c) => c.total > 0);

  const errMap = new Map();
  events.filter((e) => AI_KINDS.includes(kindOf(e)) && !e.ok).forEach((e) => {
    const key = `${kindOf(e)}|${e.errorCode || 'UNKNOWN'}|${e.errorDetail || ''}`;
    errMap.set(key, (errMap.get(key) || 0) + 1);
  });
  const errors = [...errMap].map(([k, count]) => { const [kind, code, detail] = k.split('|'); return { kind, code, detail, count }; }).sort((a, b) => b.count - a.count);

  const reasonMap = new Map();
  events.filter((e) => kindOf(e) === 'rules-text').forEach((e) => reasonMap.set(e.fallbackReason || 'error', (reasonMap.get(e.fallbackReason || 'error') || 0) + 1));
  const rulesReasons = [...reasonMap].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);

  const confirm = CONFIRM_KINDS.map((kind) => {
    const rows = events.filter((e) => kindOf(e) === kind && e.ok !== false);
    const confirmed = sum(rows, 'confirmed');
    const ed = (k) => sum(rows, k);
    const timed = rows.filter((e) => (e.confirmMsTotal || 0) > 0 || (e.quickConfirms || 0) > 0);
    const timedConfirms = sum(timed, 'confirmed');
    return {
      kind,
      decided: confirmed + sum(rows, 'skipped') + sum(rows, 'cancelled'),
      confirmed,
      skipped: sum(rows, 'skipped'),
      cancelled: sum(rows, 'cancelled'),
      editedAmount: ed('editedAmount'),
      editedDate: ed('editedDate'),
      editedCategory: ed('editedCategory'),
      editedCategoryCustom: ed('editedCategoryCustom'),
      editedType: ed('editedType'),
      editedNote: ed('editedNote'),
      unedited: sum(rows, 'confirmedUnedited'),
      quick: sum(rows, 'quickConfirms'),
      timed: timedConfirms,
      avgConfirmMs: timedConfirms ? sum(timed, 'confirmMsTotal') / timedConfirms : null,
    };
  }).filter((c) => c.decided > 0);

  const late = CONFIRM_KINDS.map((kind) => {
    const rows = events.filter((e) => kindOf(e) === kind);
    return { kind, lateEdits: sum(rows, 'lateEdits'), lateEditedAmount: sum(rows, 'lateEditedAmount'), lateEditedDate: sum(rows, 'lateEditedDate'), lateEditedCategory: sum(rows, 'lateEditedCategory'), lateEditedNote: sum(rows, 'lateEditedNote') };
  }).filter((c) => c.lateEdits > 0);

  const adv = events.filter((e) => kindOf(e) === 'plan-advice' && e.ok);
  const advice = adv.length ? { numbersChecked: sum(adv, 'numbersChecked'), numbersOk: sum(adv, 'numbersOk'), itemsDropped: sum(adv, 'itemsDropped'), up: sum(adv, 'ratedUp'), down: sum(adv, 'ratedDown') } : null;

  // อ่านใบเสร็จ: กฎตรวจซ้ำยอด/วันที่ได้บ่อยแค่ไหน (นับเฉพาะข้อมูลตั้งแต่มีช่องเหล่านี้)
  const rec = events.filter((e) => kindOf(e) === 'parse-receipt' && e.ok && typeof e.ruleTotalFound === 'boolean' && ('totalChecked' in e));
  const cnt = (k) => rec.filter((e) => e[k]).length;
  const receiptRules = rec.length ? {
    scans: rec.length, ruleTotalFound: cnt('ruleTotalFound'), totalChecked: cnt('totalChecked'), totalConflict: cnt('totalConflict'),
    amountFromRules: cnt('amountFromRules'), dateConflict: cnt('dateConflict'), dateFromRules: cnt('dateFromRules'),
  } : null;

  return { users, calls, errors, rulesReasons, confirm, late, advice, receiptRules };
}

module.exports = { summarize, percentile };

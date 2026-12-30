// หน้าสถิติฝั่งแอดมิน: สรุปตัวเลขรวมทั้งระบบจาก AiEvent และ Ticket (ฟังก์ชันล้วน ไม่แตะฐานข้อมูล ทดสอบได้)
// ไม่มีข้อมูลการเงิน ข้อความ หรือตัวตนของผู้ใช้ในผลลัพธ์ (นับจำนวนผู้ใช้แบบไม่ระบุตัว)

const TH_OFFSET_MS = 7 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;
const RANGES = { 7: 7, 30: 30 };
const AI_TASKS = ['parse-text', 'parse-receipt', 'plan-advice', 'ticket-classify', 'chat'];
const PARSE_TASKS = ['parse-text', 'parse-receipt'];
const REJECT_CODES = ['QUOTA', 'BUSY_LOCAL']; // ถูกปฏิเสธก่อนเรียกบริการ AI (โควตา/คิวเต็ม) ไม่นับเป็นการเรียกที่ล้มเหลว
// rules-text ที่ไม่ได้เรียก AI เลย (ไม่ใช่ใช้แทนหลัง AI ช้า/ล้ม) ใช้คิด "ใช้ AI กี่ % ของงานทั้งหมด"
const NO_CALL_REASONS = ['consent_off', 'quota', 'rate', 'busy', 'policy', 'unavailable'];
const RULE_KIND = { 'parse-text': 'rules-text', chat: 'chat-rules' }; // งานที่มีกฎทำแทน/ทำเอง
const EDIT_FIELDS = [['category', 'editedCategory'], ['note', 'editedNote'], ['amount', 'editedAmount'], ['date', 'editedDate']];
const OPEN = ['pending', 'in_progress'];
const CATS = ['ai_misread', 'bug', 'ux', 'feature', 'other'];

const sum = (rows, k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const kindOf = (e) => e.kind || 'parse-text';
const row_ml = (events) => events.filter((e) => kindOf(e) === 'chat-ml').length;
const thDay = (d) => new Date(new Date(d).getTime() + TH_OFFSET_MS).toISOString().slice(0, 10);

function percentile(values, p) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}

// ช่วงเวลา: '7' | '30' | 'all' -> { since: Date|null, days }
function rangeOf(value, now = Date.now()) {
  const r = String(value || '30');
  if (r === 'all') return { key: 'all', since: null };
  if (!RANGES[r]) return { error: 'ช่วงเวลาไม่ถูกต้อง' };
  // นับตามวันไทย: 7 วัน = วันนี้ + 6 วันก่อนหน้า
  const todayTh = thDay(now);
  const since = new Date(new Date(`${todayTh}T00:00:00+07:00`).getTime() - (RANGES[r] - 1) * DAY_MS);
  return { key: r, since };
}

// ช่องกราฟ: ช่วง ≤ 92 วันเป็นรายวัน ไม่งั้นรายสัปดาห์ (เริ่มวันจันทร์) — คืน [{ key, from }]
function buckets(since, now = Date.now(), { weeklyOnly = false } = {}) {
  const start = new Date(`${thDay(since)}T00:00:00+07:00`).getTime();
  const end = new Date(`${thDay(now)}T00:00:00+07:00`).getTime();
  const days = Math.round((end - start) / DAY_MS) + 1;
  const weekly = weeklyOnly ? days > 14 : days > 92;
  const out = [];
  if (!weekly) {
    for (let t = start; t <= end; t += DAY_MS) out.push({ key: thDay(t), from: t, unit: 'day' });
    return out;
  }
  const dow = (new Date(start + TH_OFFSET_MS).getUTCDay() + 6) % 7; // 0 = จันทร์
  for (let t = start - dow * DAY_MS; t <= end; t += 7 * DAY_MS) out.push({ key: thDay(t), from: t, unit: 'week' });
  return out;
}
const bucketIndex = (bs, d) => {
  const t = new Date(d).getTime();
  for (let i = bs.length - 1; i >= 0; i -= 1) if (t >= bs[i].from) return i;
  return -1;
};

// ผู้ตอบของคำขอที่สำเร็จ: อ่านใบเสร็จดูจาก engine / อื่น ๆ ดูจากชื่อโมเดล (ค่าเริ่มต้น Typhoon) / rules-text = กฎ
const responderOf = (e) => {
  if (kindOf(e) === 'rules-text' || kindOf(e) === 'chat-rules') return 'rules';
  if (kindOf(e) === 'chat-ml') return 'ml';
  const name = `${e.engine || ''} ${e.model || ''}`.toLowerCase();
  return name.includes('gemini') ? 'gemini' : 'typhoon';
};

/**
 * สรุปแท็บ AI
 * events = AiEvent ในช่วง / tickets = คำร้องในช่วง (ใช้วัดความแม่นของจำแนกคำร้อง)
 */
function aiSummary(events, tickets, { since = null, now = Date.now() } = {}) {
  const ai = events.filter((e) => AI_TASKS.includes(kindOf(e)));
  const rejected = ai.filter((e) => !e.ok && REJECT_CODES.includes(e.errorCode));
  const called = ai.filter((e) => !rejected.includes(e));
  const okRows = called.filter((e) => e.ok);
  const lat = okRows.map((e) => e.latencyMs || 0).filter((x) => x > 0);
  const parseOk = okRows.filter((e) => PARSE_TASKS.includes(kindOf(e)));
  const confirmed = sum(parseOk, 'confirmed');

  // ความแม่นของจำแนกคำร้อง: คำร้องที่ AI ติดป้าย แล้วแอดมินเปลี่ยนหรือไม่
  const aiTickets = tickets.filter((t) => t.aiCategory && (t.categoryBy === 'ai' || t.categoryBy === 'admin'));
  const ticketMatch = aiTickets.filter((t) => t.aiCategory === t.category).length;

  const tasks = AI_TASKS.map((kind) => {
    const rows = called.filter((e) => kindOf(e) === kind);
    const ok = rows.filter((e) => e.ok);
    const l = ok.map((e) => e.latencyMs || 0).filter((x) => x > 0);
    const row = {
      kind,
      total: rows.length,
      ok: ok.length,
      ok_pct: pct(ok.length, rows.length),
      fallback: ok.filter((e) => e.fallbackUsed).length,
      avg_ms: avg(l),
      accuracy: null, // { pct, basis: 'unedited'|'liked'|'match', n }
    };
    // ใครทำงาน (แถบแยกตามงาน): AI สำเร็จ (Typhoon/Gemini) · กฎ · AI ไม่สำเร็จ
    const ruleRows = RULE_KIND[kind] ? events.filter((e) => kindOf(e) === RULE_KIND[kind]) : [];
    row.by = {
      typhoon: ok.filter((e) => responderOf(e) === 'typhoon').length,
      gemini: ok.filter((e) => responderOf(e) === 'gemini').length,
      rules: ruleRows.length,
      ml: kind === 'chat' ? events.filter((e) => kindOf(e) === 'chat-ml').length : 0, // โมเดล ML จำแนกประเภทคำถาม (ไม่ใช่ AI ภายนอก)
      // แปลงข้อความ: ล้มแล้วกฎทำแทน (อยู่ในส่วน "กฎ" แล้ว) จึงไม่นับซ้ำเป็นส่วนไม่สำเร็จ
      failed: kind === 'parse-text' ? 0 : rows.length - ok.length,
    };
    // ใช้ AI กี่ครั้งจากงานทั้งหมดของประเภทนี้ (แชต: คำถามทั้งหมด = กฎตอบ + ส่งให้ AI + ติดโควตา/คิว)
    const rej = rejected.filter((e) => kindOf(e) === kind).length;
    const noCall = kind === 'parse-text' ? ruleRows.filter((e) => NO_CALL_REASONS.includes(e.fallbackReason)).length : kind === 'chat' ? ruleRows.length + row_ml(events) : 0;
    row.use_ai = { sent: rows.length, all: rows.length + rej + noCall };
    if (kind === 'parse-text') {
      row.typed = rows.filter((e) => e.inputSource !== 'voice').length;
      row.voice = rows.filter((e) => e.inputSource === 'voice').length;
    }
    if (PARSE_TASKS.includes(kind)) {
      const c = sum(ok, 'confirmed');
      row.accuracy = { pct: pct(sum(ok, 'confirmedUnedited'), c), basis: 'unedited', n: c };
    } else if (kind === 'plan-advice' || kind === 'chat') {
      const up = sum(ok, 'ratedUp');
      const down = sum(ok, 'ratedDown');
      row.accuracy = { pct: pct(up, up + down), basis: 'liked', n: up + down };
    } else if (kind === 'ticket-classify') {
      row.accuracy = { pct: pct(ticketMatch, aiTickets.length), basis: 'match', n: aiTickets.length };
    }
    return row;
  });

  const resp = { typhoon: 0, gemini: 0, rules: 0 };
  okRows.forEach((e) => { resp[responderOf(e)] += 1; });
  resp.rules = events.filter((e) => ['rules-text', 'chat-rules'].includes(kindOf(e))).length;

  const edits = EDIT_FIELDS.map(([field, k]) => ({ field, count: sum(parseOk, k), pct: pct(sum(parseOk, k), confirmed) }));

  const first = since || (events.length ? new Date(Math.min(...events.map((e) => new Date(e.createdAt).getTime()))) : new Date(now));
  const bs = buckets(first, now);
  const series = bs.map((b) => ({ date: b.key, unit: b.unit, ok: 0, failed: 0 }));
  called.forEach((e) => {
    const i = bucketIndex(bs, e.createdAt);
    if (i >= 0) series[i][e.ok ? 'ok' : 'failed'] += 1;
  });

  return {
    cards: {
      total: called.length,
      users: new Set(called.map((e) => String(e.user))).size,
      rejected: rejected.length,
      ok_pct: pct(okRows.length, called.length),
      fallback_ok: okRows.filter((e) => e.fallbackUsed).length,
      avg_ms: avg(lat),
      p90_ms: percentile(lat, 90),
      unedited_pct: pct(sum(parseOk, 'confirmedUnedited'), confirmed),
      confirmed,
    },
    tasks: tasks.filter((t) => t.total > 0 || (t.by && (t.by.rules > 0 || t.by.ml > 0))), // แชตที่ปิด AI ยังเห็นแถว (กฎตอบ)
    responders: resp,
    edits,
    series,
  };
}

/** สรุปแท็บคำร้อง (tickets = คำร้องที่ส่งในช่วง) */
function ticketSummary(tickets, { since = null, now = Date.now() } = {}) {
  const replied = tickets.filter((t) => t.firstReplyAt);
  const done = tickets.filter((t) => t.status === 'closed' && (t.resolvedAt || t.closedAt));
  const hours = (a, b) => (new Date(b).getTime() - new Date(a).getTime()) / 3600000;
  const count = (fn) => tickets.filter(fn).length;
  const problems = tickets.filter((t) => t.type === 'problem');

  const pageMap = new Map();
  problems.forEach((t) => {
    const p = String((t.context && t.context.page) || '').split('?')[0];
    if (p) pageMap.set(p, (pageMap.get(p) || 0) + 1);
  });

  const first = since || (tickets.length ? new Date(Math.min(...tickets.map((t) => new Date(t.createdAt).getTime()))) : new Date(now));
  const bs = buckets(first, now, { weeklyOnly: true });
  const series = bs.map((b) => ({ date: b.key, unit: b.unit, problem: 0, suggestion: 0, other: 0 }));
  tickets.forEach((t) => {
    const i = bucketIndex(bs, t.createdAt);
    if (i >= 0 && series[i][t.type] !== undefined) series[i][t.type] += 1;
  });

  return {
    cards: {
      total: tickets.length,
      users: new Set(tickets.map((t) => String(t.user))).size,
      open: count((t) => OPEN.includes(t.status)),
      pending: count((t) => t.status === 'pending'),
      in_progress: count((t) => t.status === 'in_progress'),
      first_reply_hours: avg(replied.map((t) => hours(t.createdAt, t.firstReplyAt))),
      replied: replied.length,
      resolve_hours: avg(done.map((t) => hours(t.createdAt, t.resolvedAt || t.closedAt))),
      closed: done.length,
    },
    categories: [...CATS.map((c) => ({ category: c, count: count((t) => t.category === c) })), { category: null, count: count((t) => !t.category) }],
    types: ['problem', 'suggestion', 'other'].map((type) => ({ type, count: count((t) => t.type === type) })),
    devices: ['มือถือ', 'แท็บเล็ต', 'คอมพิวเตอร์'].map((device) => ({ device, count: problems.filter((t) => t.context && t.context.device === device).length })).filter((d) => d.count > 0),
    devices_unknown: problems.filter((t) => !(t.context && t.context.device)).length,
    pages: [...pageMap].map(([page, n]) => ({ page, count: n })).sort((a, b) => b.count - a.count).slice(0, 5),
    series,
  };
}

module.exports = { rangeOf, buckets, aiSummary, ticketSummary, responderOf, AI_TASKS, CATS, TH_OFFSET_MS };

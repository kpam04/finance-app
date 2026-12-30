// วัดผลโมเดลจำแนกประเภทคำถามของผู้ช่วยแชต (บทที่ 4) — ไม่ต้องต่อฐานข้อมูล
//   node scripts/mlEval.js            สรุปในหน้าจอ
//   node scripts/mlEval.js --csv      + บันทึก scripts/ml-eval-YYYY-MM-DD.csv (ผลรายประโยคของชุดทดสอบ)
// วัด: (1) 5-fold cross validation บนชุด train (2) ชุด test ที่แยกไว้ (3) ความแม่นต่อประเภท + confusion matrix
//      (4) เกณฑ์ความมั่นใจ: ตอบได้กี่ % / ตอบถูกกี่ % (5) เทียบ กฎอย่างเดียว / กฎ + ML บนชุด test
const fs = require('fs');
const path = require('path');
const C = require('../services/chat/ml/classifier');
const data = require('../services/chat/ml/dataset');
const { understandLocal } = require('../services/chat/pipeline');
const { THRESHOLD } = require('../services/chat/ml');

const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : '–');
const train = C.toSamples(data.train);
const test = C.toSamples(data.test);
const cats = [{ name: 'อาหาร', type: 'expense' }, { name: 'เดินทาง', type: 'expense' }, { name: 'ช้อปปิ้ง', type: 'expense' }, { name: 'เงินเดือน', type: 'income' }];
const sameIntent = (a, b) => a === b || (a === 'record' && b === 'help');

function cv(kind, k = 5) {
  const r = (() => { let s = 11; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
  const idx = train.map((_, i) => i).sort(() => r() - 0.5);
  let ok = 0;
  for (let f = 0; f < k; f += 1) {
    const te = new Set(idx.filter((_, i) => i % k === f));
    const m = C.train(train.filter((_, i) => !te.has(i)), { kind });
    for (const i of te) if (m.predict(train[i].text)[0].label === train[i].label) ok += 1;
  }
  return ok / train.length;
}

console.log(`ชุดข้อมูล: ${Object.keys(data.train).length} ประเภท · train ${train.length} ประโยค · test ${test.length} ประโยค (ไม่ซ้ำกับ train)\n`);
for (const kind of ['logreg', 'nb']) {
  const t0 = Date.now();
  const m = C.train(train, { kind });
  const ms = Date.now() - t0;
  const acc = test.filter((s) => m.predict(s.text)[0].label === s.label).length / test.length;
  console.log(`${kind === 'logreg' ? 'Logistic Regression' : 'Naive Bayes'}: 5-fold CV ${(cv(kind) * 100).toFixed(1)}% · test ${(acc * 100).toFixed(1)}% · เทรน ${ms} ms · features ${m.features}`);
}

const model = C.train(train);
const rows = test.map((s) => { const p = model.predict(s.text); return { ...s, pred: p[0].label, p: p[0].p }; });

console.log('\nความแม่นต่อประเภท (test, Logistic Regression)');
const labels = model.labels;
for (const l of labels) {
  const tp = rows.filter((r) => r.label === l && r.pred === l).length;
  const fp = rows.filter((r) => r.label !== l && r.pred === l).length;
  const fn = rows.filter((r) => r.label === l && r.pred !== l).length;
  console.log(`  ${l.padEnd(16)} precision ${pct(tp, tp + fp).padStart(6)} · recall ${pct(tp, tp + fn).padStart(6)}`);
}

console.log('\nConfusion (เฉพาะที่ทายผิด): จริง → ทาย');
const conf = new Map();
rows.filter((r) => r.pred !== r.label).forEach((r) => { const k = `${r.label} → ${r.pred}`; conf.set(k, (conf.get(k) || 0) + 1); });
if (!conf.size) console.log('  (ไม่มี)'); else for (const [k, n] of conf) console.log(`  ${k}  ${n}`);

console.log('\nเกณฑ์ความมั่นใจ (test): ตอบเมื่อมั่นใจ ≥ เกณฑ์ ที่เหลือถามผู้ใช้');
for (const th of [0.3, 0.4, 0.5, 0.6, 0.7, 0.8]) {
  const acc = rows.filter((r) => r.p >= th);
  console.log(`  ≥ ${th.toFixed(1)}${th === THRESHOLD ? ' (ใช้จริง)' : '          '} ตอบ ${pct(acc.length, rows.length).padStart(6)} · ในนั้นถูก ${pct(acc.filter((r) => r.pred === r.label).length, acc.length).padStart(6)}`);
}

console.log('\nเทียบบนชุด test');
let rulesOk = 0; let rulesAns = 0; let mixOk = 0; let mixAns = 0;
const detail = rows.map((r) => {
  const sp = understandLocal(r.text, { cats, terms: [], ctx: null });
  const rule = sp ? sp.intent : '';
  if (rule) { rulesAns += 1; if (sameIntent(rule, r.label)) rulesOk += 1; }
  const use = rule || (r.p >= THRESHOLD ? r.pred : '');
  if (use) { mixAns += 1; if (sameIntent(use, r.label)) mixOk += 1; }
  return { ...r, rule, final: use };
});
console.log(`  กฎอย่างเดียว      ตอบได้ ${pct(rulesAns, rows.length)} · ตอบถูก ${pct(rulesOk, rows.length)} ของทั้งหมด`);
console.log(`  กฎ + ML (≥ ${THRESHOLD})  ตอบได้ ${pct(mixAns, rows.length)} · ตอบถูก ${pct(mixOk, rows.length)} ของทั้งหมด (ที่เหลือถามผู้ใช้ให้ช่วยสอน)`);

if (process.argv.includes('--csv')) {
  const f = path.join(__dirname, `ml-eval-${new Date().toISOString().slice(0, 10)}.csv`);
  const cell = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = ['ประโยค,ประเภทจริง,กฎ,ML ทาย,ความมั่นใจ,ใช้ตอบ,ถูก'].concat(detail.map((r) => [r.text, r.label, r.rule || '-', r.pred, r.p.toFixed(3), r.final || 'ถามผู้ใช้', r.final ? (sameIntent(r.final, r.label) ? 'ใช่' : 'ไม่') : '-'].map(cell).join(',')));
  fs.writeFileSync(f, `\uFEFF${lines.join('\n')}\n`);
  console.log(`\nบันทึก ${f}`);
}

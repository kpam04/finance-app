// ตัวจำแนกประเภทคำถามที่ใช้งานจริง: เทรนจากชุดข้อมูลที่เขียนเอง (dataset.train) ครั้งแรกที่ถูกเรียก (< 1 วินาที) แล้วเก็บในหน่วยความจำ
// ปิดได้ด้วย CHAT_ML_ENABLED=false / เปลี่ยนเกณฑ์ด้วย CHAT_ML_THRESHOLD (ค่าเริ่มต้น 0.5 เลือกจากผล scripts/mlEval.js)
const C = require('./classifier');
const data = require('./dataset');

const THRESHOLD = Number(process.env.CHAT_ML_THRESHOLD) > 0 ? Number(process.env.CHAT_ML_THRESHOLD) : 0.5;
let model = null;
const enabled = () => process.env.CHAT_ML_ENABLED !== 'false';
function getModel() {
  if (!model) model = C.train(C.toSamples(data.train));
  return model;
}
// คืน { intent, p } เมื่อมั่นใจพอ ไม่งั้น null
function classify(text) {
  if (!enabled()) return null;
  const top = getModel().predict(text)[0];
  return top && top.p >= THRESHOLD ? { intent: top.label, p: top.p } : null;
}

module.exports = { classify, getModel, THRESHOLD, enabled };

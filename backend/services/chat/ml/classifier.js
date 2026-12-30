// โมเดลจำแนกประเภทคำถามของผู้ช่วยแชต (Machine Learning แบบ supervised text classification)
// เขียนเองทั้งหมด ไม่พึ่งไลบรารี/บริการภายนอก รันในเซิร์ฟเวอร์ ไม่ส่งข้อความออกนอกระบบ
//  ลักษณะเด่น (features): character n-gram 2–4 ตัวอักษร (ภาษาไทยไม่เว้นวรรค จึงไม่ต้องตัดคำ) → TF-IDF (sublinear tf) → L2 normalize
//  ตัวจำแนก: multinomial logistic regression (softmax) เทรนด้วย SGD + L2 regularization → ได้ความน่าจะเป็นของทุกประเภท
//  มีตัวจำแนก Multinomial Naive Bayes ไว้เทียบในสคริปต์วัดผลด้วย (kind: 'nb')
const N_MIN = 2;
const N_MAX = 4;

// ทำข้อความให้เป็นรูปเดียวกัน: ตัวเล็ก ตัวเลขทุกตัว = 0 ตัดเครื่องหมาย ช่องว่างหลายช่อง = ช่องเดียว
function normalize(text) {
  return ` ${String(text || '').toLowerCase().replace(/[?？!.,，、"'“”()]/g, ' ').replace(/\d+([.,]\d+)?/g, '0').replace(/\s+/g, ' ').trim()} `;
}
function grams(text) {
  const a = Array.from(normalize(text));
  const out = [];
  for (let n = N_MIN; n <= N_MAX; n += 1) for (let i = 0; i + n <= a.length; i += 1) out.push(a.slice(i, i + n).join(''));
  return out;
}

// ตัวสุ่มแบบกำหนด seed (ผลเทรนเหมือนเดิมทุกครั้ง)
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function vectorizer(texts) {
  const df = new Map();
  for (const t of texts) for (const g of new Set(grams(t))) df.set(g, (df.get(g) || 0) + 1);
  const vocab = new Map();
  for (const [g, n] of df) if (n >= 1) vocab.set(g, vocab.size);
  const N = texts.length;
  const idf = new Float64Array(vocab.size);
  for (const [g, i] of vocab) idf[i] = Math.log((1 + N) / (1 + df.get(g))) + 1;
  // คืนเวกเตอร์แบบ sparse: [[index, value], ...]
  const transform = (text) => {
    const tf = new Map();
    for (const g of grams(text)) { const i = vocab.get(g); if (i !== undefined) tf.set(i, (tf.get(i) || 0) + 1); }
    const v = [...tf].map(([i, c]) => [i, (1 + Math.log(c)) * idf[i]]);
    const norm = Math.sqrt(v.reduce((s, [, x]) => s + x * x, 0)) || 1;
    return v.map(([i, x]) => [i, x / norm]);
  };
  return { vocab, idf, transform };
}

const softmax = (z) => { const m = Math.max(...z); const e = z.map((x) => Math.exp(x - m)); const s = e.reduce((a, b) => a + b, 0); return e.map((x) => x / s); };

function trainLogReg(samples, { epochs = 40, lr = 0.8, l2 = 1e-4, seed = 7 } = {}) {
  const labels = [...new Set(samples.map((s) => s.label))].sort();
  const li = new Map(labels.map((l, i) => [l, i]));
  const vec = vectorizer(samples.map((s) => s.text));
  const X = samples.map((s) => vec.transform(s.text));
  const Y = samples.map((s) => li.get(s.label));
  const D = vec.vocab.size; const K = labels.length;
  const W = Array.from({ length: K }, () => new Float64Array(D));
  const b = new Float64Array(K);
  const rand = rng(seed);
  const order = samples.map((_, i) => i);
  for (let ep = 0; ep < epochs; ep += 1) {
    for (let i = order.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const step = lr / (1 + ep * 0.1);
    for (const n of order) {
      const x = X[n];
      const p = softmax(W.map((w, k) => b[k] + x.reduce((s, [i, v]) => s + w[i] * v, 0)));
      for (let k = 0; k < K; k += 1) {
        const g = p[k] - (k === Y[n] ? 1 : 0);
        const w = W[k];
        for (const [i, v] of x) w[i] -= step * (g * v + l2 * w[i]);
        b[k] -= step * g;
      }
    }
  }
  const predict = (text) => {
    const x = vec.transform(text);
    const p = softmax(W.map((w, k) => b[k] + x.reduce((s, [i, v]) => s + w[i] * v, 0)));
    return labels.map((label, k) => ({ label, p: p[k] })).sort((a1, a2) => a2.p - a1.p);
  };
  return { kind: 'logreg', labels, features: D, predict };
}

function trainNB(samples, { alpha = 0.3 } = {}) {
  const labels = [...new Set(samples.map((s) => s.label))].sort();
  const vocab = new Set(); const count = new Map(); const total = new Map(); const docs = new Map();
  for (const s of samples) {
    docs.set(s.label, (docs.get(s.label) || 0) + 1);
    const c = count.get(s.label) || new Map();
    for (const g of grams(s.text)) { vocab.add(g); c.set(g, (c.get(g) || 0) + 1); total.set(s.label, (total.get(s.label) || 0) + 1); }
    count.set(s.label, c);
  }
  const V = vocab.size;
  const predict = (text) => {
    const gs = grams(text).filter((g) => vocab.has(g));
    const z = labels.map((l) => Math.log(docs.get(l) / samples.length) + gs.reduce((s, g) => s + Math.log(((count.get(l).get(g) || 0) + alpha) / (total.get(l) + alpha * V)), 0));
    const p = softmax(z);
    return labels.map((label, k) => ({ label, p: p[k] })).sort((a1, a2) => a2.p - a1.p);
  };
  return { kind: 'nb', labels, features: V, predict };
}

const toSamples = (byLabel) => Object.entries(byLabel).flatMap(([label, list]) => list.map((text) => ({ text, label })));
const train = (samples, opts = {}) => (opts.kind === 'nb' ? trainNB(samples, opts) : trainLogReg(samples, opts));

module.exports = { train, toSamples, grams, normalize };

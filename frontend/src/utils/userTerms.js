// ใช้คำที่ผู้ใช้เคยแก้หมวดไว้ (จากหลังบ้าน /api/terms) เลือกหมวดให้ร่างรายการ ก่อนแสดงการ์ดยืนยัน
// terms = [{ term, category_id, type }] / cats = หมวดของผู้ใช้ (category_id, name, type)
export function applyTerms(drafts, terms = [], cats = []) {
  if (!terms.length) return drafts;
  return drafts.map((d) => {
    const text = String(d.note || d.raw_text || '').toLowerCase();
    const hit = terms.filter((t) => t.type === d.type && text.includes(t.term)).sort((a, b) => b.term.length - a.term.length)[0];
    if (!hit) return d;
    const cat = cats.find((c) => String(c.category_id) === String(hit.category_id));
    if (!cat || String(d.category_id) === String(cat.category_id)) return d;
    return { ...d, category_id: cat.category_id, category_name: cat.name, term: hit.term };
  });
}

import { useEffect, useState } from 'react';
import { api } from '../api.js';

// การ์ด "คำที่ระบบจำได้" (หน้าโปรไฟล์): เมื่อผู้ใช้แก้หมวดเอง ระบบจำคำจากบันทึกช่วยจำไว้เลือกหมวดครั้งหน้า
// ใช้ทั้งช่องเพิ่มรายการและผู้ช่วยการเงิน ผู้ใช้ลบคำที่ไม่ต้องการได้
const css = `
.mt-head h3 { margin: 0 0 2px; }
.mt-desc { margin: 0 0 6px; font-size: 13px; color: #6b7280; line-height: 1.6; }
.mt-row { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-top: 1px solid #ECE6DC; font-size: 14px; }
.mt-term { font-weight: 600; word-break: break-word; }
.mt-arrow { color: #A79E93; }
.mt-cat { display: inline-flex; align-items: center; gap: 6px; padding: 2px 10px; border-radius: 999px; background: #EEF2EA; color: #4F6449; font-size: 12.5px; }
.mt-cat i { width: 8px; height: 8px; border-radius: 50%; }
.mt-del { margin-left: auto; border: 0; background: none; color: #B9B0A4; padding: 4px 6px; border-radius: 6px; cursor: pointer; font-size: 13px; }
.mt-del:hover { background: #FBF1EE; color: #A65A4F; }
.mt-empty { margin: 10px 0 2px; color: #9ca3af; font-size: 14px; }
.mt-note { margin-top: 8px; font-size: 12px; color: #A79E93; }
.mt-sec { margin-top: 16px; padding-top: 12px; border-top: 1px solid #ECE6DC; }
.mt-sec h4 { margin: 0 0 2px; font-size: 15px; }
.mt-uses { font-size: 12px; color: #A79E93; white-space: nowrap; }
.mt-more { margin-top: 6px; border: 0; background: none; padding: 0; font: inherit; font-size: 13px; color: #74896F; text-decoration: underline; cursor: pointer; }
`;
const SHOW = 8;

export default function MyTerms() {
  const [rows, setRows] = useState(null);
  const [max, setMax] = useState(200);
  const [all, setAll] = useState(false);
  const [err, setErr] = useState('');
  const [phrases, setPhrases] = useState(null); // คำถามที่สอนผู้ช่วยแชต (รอบ 3)
  const [pMax, setPMax] = useState(50);

  useEffect(() => {
    api.getTerms().then((r) => { setRows(r.data || []); if (r.max) setMax(r.max); }).catch((e) => { setErr(e.message); setRows([]); });
    api.getChatPhrases().then((r) => { setPhrases(r.data || []); if (r.max) setPMax(r.max); }).catch(() => setPhrases([]));
  }, []);

  const removePhrase = async (p) => {
    if (!window.confirm(`ลบคำถาม "${p.example}"?\nครั้งหน้าผู้ช่วยจะถามความหมายใหม่`)) return;
    try {
      await api.deleteChatPhrase(p.phrase_id);
      setPhrases((ps) => ps.filter((x) => x.phrase_id !== p.phrase_id));
    } catch (e) {
      setErr(e.message);
    }
  };

  const remove = async (t) => {
    if (!window.confirm(`ลบคำว่า "${t.term}"?\nครั้งหน้าระบบจะเดาหมวดของคำนี้แบบเดิม`)) return;
    try {
      await api.deleteTerm(t.term_id);
      setRows((rs) => rs.filter((x) => x.term_id !== t.term_id));
    } catch (e) {
      setErr(e.message);
    }
  };

  const list = rows || [];
  const shown = all ? list : list.slice(0, SHOW);
  return (
    <div className="card" data-my-terms>
      <style>{css}</style>
      <div className="mt-head"><h3>คำที่ระบบจำได้</h3></div>
      <p className="mt-desc">เมื่อคุณแก้หมวดเอง ระบบจะจำคำนั้นไว้ ครั้งหน้าพิมพ์คำเดิม ระบบจะเลือกหมวดให้ (ใช้ทั้งช่องเพิ่มรายการและผู้ช่วยการเงิน)</p>
      {err && <div className="alert">{err}</div>}
      {rows === null ? <p className="mt-empty">กำลังโหลด...</p> : list.length === 0 ? (
        <p className="mt-empty" data-terms-empty>ยังไม่มีคำที่จำไว้ ลองแก้หมวดของรายการที่ระบบเดาผิด แล้วคำนั้นจะมาอยู่ที่นี่</p>
      ) : (
        <>
          {shown.map((t) => (
            <div className="mt-row" key={t.term_id} data-term-row>
              <span className="mt-term">{t.term}</span>
              <span className="mt-arrow">→</span>
              <span className="mt-cat"><i style={{ background: t.color || '#9AAB91' }} />{t.category_name}</span>
              <button type="button" className="mt-del" onClick={() => remove(t)} aria-label={`ลบคำว่า ${t.term}`} data-term-del>ลบ</button>
            </div>
          ))}
          {list.length > SHOW && <button type="button" className="mt-more" onClick={() => setAll((v) => !v)}>{all ? 'ย่อ' : `ดูทั้งหมด ${list.length} คำ`}</button>}
        </>
      )}
      <div className="mt-note">จำได้สูงสุด {max} คำ · ลบคำไหนแล้ว ระบบจะกลับไปเดาหมวดแบบเดิม</div>

      <div className="mt-sec" data-my-phrases>
        <h4>คำถามในแชต</h4>
        <p className="mt-desc">เมื่อผู้ช่วยไม่เข้าใจคำถาม แล้วคุณเลือกความหมาย ระบบจะจำแบบประโยคนั้นไว้ ครั้งหน้าถามคล้ายเดิม ผู้ช่วยจะเข้าใจเลย</p>
        {phrases === null ? <p className="mt-empty">กำลังโหลด...</p> : phrases.length === 0 ? (
          <p className="mt-empty" data-phrases-empty>ยังไม่มีคำถามที่จำไว้</p>
        ) : phrases.map((p) => (
          <div className="mt-row" key={p.phrase_id} data-phrase-row>
            <span className="mt-term">“{p.example}”</span>
            <span className="mt-arrow">=</span>
            <span className="mt-cat">{p.label}</span>
            <span className="mt-uses">{p.uses ? `ใช้แล้ว ${p.uses} ครั้ง` : ''}</span>
            <button type="button" className="mt-del" onClick={() => removePhrase(p)} aria-label={`ลบคำถาม ${p.example}`} data-phrase-del>ลบ</button>
          </div>
        ))}
        <div className="mt-note">จำได้สูงสุด {pMax} แบบ (เกินแล้วลบแบบที่ไม่ได้ใช้นานที่สุด) · ไม่ใช้ AI · เฉพาะบัญชีคุณ</div>
      </div>
    </div>
  );
}

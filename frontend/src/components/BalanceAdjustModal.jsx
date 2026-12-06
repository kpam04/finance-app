import { useEffect, useState } from 'react';
import { api } from '../api.js';

// ปรับยอดเงินคงเหลือให้ตรงกับเงินจริง
//  - สร้างใหม่ (จากแดชบอร์ด): กรอกเงินที่มีจริง → ระบบบันทึกส่วนต่างเป็นรายการ "ปรับยอด" วันนี้
//  - แก้ไข (จากหน้ารายการ, ส่ง tx): แก้ทิศทาง เพิ่ม/ลด จำนวน และบันทึกช่วยจำ
// รายการปรับยอดมีผลกับเงินคงเหลือเท่านั้น ไม่นับเป็นรายรับ-รายจ่าย ไม่กระทบงบ/การวิเคราะห์
const css = `
.ba-overlay { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(63, 58, 52, 0.4); }
.ba-box { width: 100%; max-width: 440px; max-height: calc(100vh - 32px); overflow-y: auto; box-sizing: border-box; padding: 20px 22px; border-radius: 16px; background: #FFFDFA; box-shadow: 0 20px 50px rgba(0, 0, 0, 0.22); }
.ba-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 6px; }
.ba-head h3 { margin: 0; font-size: 17px; }
.ba-x { border: none; background: none; padding: 4px; color: #8A8177; cursor: pointer; display: grid; place-items: center; }
.ba-sub { margin: 0 0 14px; color: #8A8177; font-size: 13px; line-height: 1.55; }
.ba-row { display: flex; justify-content: space-between; padding: 9px 0; border-bottom: 1px solid #EFE8DE; font-size: 14px; }
.ba-row span { color: #8A8177; }
.ba-lbl { display: block; font-size: 13px; color: #8A8177; margin: 14px 0 6px; }
.ba-money { display: flex; align-items: center; gap: 6px; border: 1px solid #D9CFC2; border-radius: 10px; padding: 0 12px; background: #fff; }
.ba-money:focus-within { border-color: #9AAB91; box-shadow: 0 0 0 3px rgba(145, 166, 138, 0.2); }
.ba-money span { color: #8A8177; }
.ba-box .ba-money input { border: none; box-shadow: none; padding: 10px 0; font-size: 18px; font-weight: 600; background: transparent; min-width: 0; flex: 1; outline: none; }
.ba-box input.ba-note { width: 100%; box-sizing: border-box; border: 1px solid #D9CFC2; border-radius: 10px; padding: 9px 12px; font-size: 14px; background: #fff; box-shadow: none; }
.ba-hint { font-size: 12px; color: #8A8177; margin-top: 6px; }
.ba-diff { margin-top: 14px; background: #FBF5E6; border: 1px solid #EEDFB8; border-radius: 10px; padding: 10px 12px; color: #866A2C; font-size: 13.5px; line-height: 1.55; }
.ba-diff b { color: #6E5520; }
.ba-diff.same { background: #F3F6F1; border-color: #DCE5D7; color: #5E7259; }
.ba-err { margin: 12px 0 0; padding: 8px 12px; border-radius: 8px; background: #FDF6F4; color: #A65A4F; font-size: 13px; }
.ba-tog { display: inline-flex; border: 1px solid #E9E1D6; border-radius: 10px; overflow: hidden; }
.ba-tog button { border: none; background: #fff; padding: 7px 14px; font: inherit; font-size: 13.5px; cursor: pointer; color: #3F3A34; }
.ba-tog button.on { background: #EEF2EA; color: #4F6449; font-weight: 600; }
.ba-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; }
.ba-actions .btn-line { background: #fff; color: #3F3A34; border: 1px solid #E9E1D6; }
`;

const fmt = (n) => Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DEFAULT_NOTE = 'ปรับยอดให้ตรงกับเงินจริง';
// ตัวเลขที่พิมพ์ (มีจุลภาคได้ ติดลบได้) → number หรือ null
const toNum = (s) => {
  const t = String(s).replace(/[,\s฿]/g, '');
  return /^-?\d+(\.\d{0,2})?$/.test(t) ? Number(t) : null;
};

export default function BalanceAdjustModal({ balance = 0, tx = null, onClose, onSaved }) {
  const editing = !!tx;
  const [actual, setActual] = useState('');
  const [dir, setDir] = useState(tx ? tx.adj_dir || 'in' : 'in');
  const [amount, setAmount] = useState(tx ? String(tx.amount) : '');
  const [note, setNote] = useState(tx && tx.note !== DEFAULT_NOTE ? tx.note : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const actualNum = toNum(actual);
  const diff = actualNum === null ? null : Math.round((actualNum - balance) * 100) / 100;
  const canSave = editing ? toNum(amount) !== null && toNum(amount) > 0 : diff !== null && Math.abs(diff) >= 0.01;

  const submit = async (e) => {
    e.preventDefault();
    if (busy || !canSave) return;
    setError('');
    setBusy(true);
    try {
      const res = editing
        ? await api.updateTransaction(tx.transaction_id, { adj_dir: dir, amount: String(toNum(amount)), note })
        : await api.adjustBalance({ actual_balance: actualNum, note });
      onSaved(res);
    } catch (err) {
      setError(err.message || 'บันทึกไม่สำเร็จ');
      setBusy(false);
    }
  };

  return (
    <div className="ba-overlay" data-balance-adjust onClick={() => !busy && onClose()}>
      <style>{css}</style>
      <form className="ba-box" role="dialog" aria-modal="true" aria-labelledby="ba-title" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="ba-head">
          <h3 id="ba-title">{editing ? 'แก้ไขการปรับยอด' : 'ปรับยอดเงินคงเหลือ'}</h3>
          <button type="button" className="ba-x" aria-label="ปิด" onClick={onClose} disabled={busy}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <p className="ba-sub">
          ใช้เมื่อยอดในแอปไม่ตรงกับเงินที่มีจริง เช่น มีรายการที่ไม่ได้บันทึก หรือมีเงินอยู่ก่อนเริ่มใช้แอป
          รายการปรับยอดไม่นับเป็นรายรับ-รายจ่าย และไม่มีผลกับงบหรือการวิเคราะห์
        </p>

        {editing ? (
          <>
            <span className="ba-lbl">ปรับยอด</span>
            <span className="ba-tog">
              <button type="button" className={dir === 'in' ? 'on' : ''} onClick={() => setDir('in')} data-ba-dir="in">เพิ่มเงินคงเหลือ</button>
              <button type="button" className={dir === 'out' ? 'on' : ''} onClick={() => setDir('out')} data-ba-dir="out">ลดเงินคงเหลือ</button>
            </span>
            <label className="ba-lbl" htmlFor="ba-amount">จำนวนเงิน</label>
            <div className="ba-money"><span>฿</span><input id="ba-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus data-ba-amount /></div>
          </>
        ) : (
          <>
            <div className="ba-row"><span>ยอดคงเหลือในแอปตอนนี้</span><b data-ba-current>฿{fmt(balance)}</b></div>
            <label className="ba-lbl" htmlFor="ba-actual">เงินที่มีอยู่จริงตอนนี้</label>
            <div className="ba-money"><span>฿</span><input id="ba-actual" inputMode="decimal" placeholder="0.00" value={actual} onChange={(e) => setActual(e.target.value)} autoFocus data-ba-actual /></div>
            <div className="ba-hint">รวมเงินสดและเงินในบัญชีที่ใช้จ่ายได้ ไม่รวมเงินในเป้าหมายการออม</div>
            {diff !== null && (
              Math.abs(diff) < 0.01
                ? <div className="ba-diff same" data-ba-diff>ยอดตรงกันแล้ว ไม่ต้องปรับ</div>
                : (
                  <div className="ba-diff" data-ba-diff>
                    ยอดในแอป<b>{diff < 0 ? 'มากกว่า' : 'น้อยกว่า'}</b>เงินจริง <b>฿{fmt(Math.abs(diff))}</b><br />
                    ระบบจะบันทึกรายการ “ปรับยอด {diff < 0 ? '−' : '+'}฿{fmt(Math.abs(diff))}” วันนี้ แล้วเงินคงเหลือจะเป็น <b>฿{fmt(actualNum)}</b>
                  </div>
                )
            )}
          </>
        )}

        <label className="ba-lbl" htmlFor="ba-note">บันทึกช่วยจำ (ไม่บังคับ)</label>
        <input id="ba-note" className="ba-note" maxLength={200} placeholder={DEFAULT_NOTE} value={note} onChange={(e) => setNote(e.target.value)} data-ba-note />

        {error && <p className="ba-err" role="alert">{error}</p>}
        <div className="ba-actions">
          <button type="button" className="btn btn-line" onClick={onClose} disabled={busy}>ยกเลิก</button>
          <button type="submit" className="btn" disabled={!canSave || busy} data-ba-save>{busy ? 'กำลังบันทึก...' : editing ? 'บันทึก' : 'บันทึกการปรับยอด'}</button>
        </div>
      </form>
    </div>
  );
}

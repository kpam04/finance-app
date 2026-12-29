// เตือนเมื่อวันที่ของรายการอยู่ในอนาคต (BUG-09: กันเลือกวัน/ปีผิด) ใช้ทั้งฟอร์มกรอกเองและการ์ดยืนยันของ AI
//  - FutureDateNote: กล่องเตือนใต้ช่องวันที่ + ลิงก์ "เปลี่ยนเป็นวันนี้"
//  - FutureConfirm: กด "บันทึก" แล้วถามยืนยันอีกครั้งก่อนบันทึกจริง (ปุ่มยืนยันเป็น submit ของฟอร์ม)
const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

export const todayIso = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
// จำนวนวันที่เลยวันนี้ (0 = ไม่ใช่อนาคต / วันที่ไม่ถูกต้อง)
export const daysAhead = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return 0;
  const diff = Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${todayIso()}T00:00:00Z`)) / 86400000);
  return diff > 0 ? diff : 0;
};
const thDay = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${TH_MON[m - 1]} ${y + 543}`; };
const thMonth = (iso) => { const [y, m] = iso.split('-').map(Number); return `${TH_MON[m - 1]} ${y + 543}`; };

const css = `
.fd-note { display: flex; gap: 8px; align-items: flex-start; margin-top: 8px; padding: 10px 12px; border: 1px solid #F1DFA6; border-radius: 10px; background: #FFF8E6; color: #6B5200; font-size: 12.5px; line-height: 1.5; text-align: left; }
.fd-note svg { flex: 0 0 auto; margin-top: 1px; color: #B08900; }
.fd-note b { font-size: 13px; }
.fd-today { display: inline; margin: 2px 0 0; padding: 0; border: none; background: none; font: inherit; font-weight: 600; color: #5F7359; text-decoration: underline; cursor: pointer; }
.fd-confirm { margin-top: 14px; padding: 12px 14px; border: 1px solid #F1DFA6; border-radius: 10px; background: #FFF8E6; text-align: left; }
.fd-confirm b { display: block; font-size: 14px; color: #3F3A34; }
.fd-confirm p { margin: 3px 0 10px; font-size: 12.5px; line-height: 1.5; color: #6B5200; }
.fd-act { display: flex; justify-content: flex-end; gap: 8px; }
`;
const IconWarn = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 2 20h20L12 3z" /><path d="M12 10v4M12 17h.01" /></svg>
);

export function FutureDateNote({ date, onToday }) {
  const n = daysAhead(date);
  if (!n) return null;
  return (
    <div className="fd-note" data-future-note role="status">
      <style>{css}</style>
      <IconWarn />
      <div>
        <b>วันที่นี้อยู่ในอนาคต (อีก {n.toLocaleString('en-US')} วัน)</b><br />
        ตรวจว่าเลือกวันหรือปีถูกไหม<br />
        {onToday && <button type="button" className="fd-today" data-future-today onClick={onToday}>เปลี่ยนเป็นวันนี้</button>}
      </div>
    </div>
  );
}

export function FutureConfirm({ date, onBack, busy = false }) {
  return (
    <div className="fd-confirm" data-future-confirm>
      <style>{css}</style>
      <b>บันทึกเป็นวันที่ {thDay(date)} ใช่ไหม?</b>
      <p>{date.slice(0, 7) === todayIso().slice(0, 7) ? 'วันที่นี้ยังมาไม่ถึง' : `รายการนี้จะไม่ขึ้นในเดือนนี้ จะไปอยู่ในเดือน ${thMonth(date)}`}</p>
      <div className="fd-act">
        <button type="button" className="btn btn-light" data-future-back onClick={onBack} disabled={busy}>แก้วันที่</button>
        <button type="submit" className="btn" data-future-yes disabled={busy} autoFocus>{busy ? 'กำลังบันทึก...' : 'ยืนยันบันทึก'}</button>
      </div>
    </div>
  );
}

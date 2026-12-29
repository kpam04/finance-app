import { useState } from 'react';
import CategorySelect from './CategorySelect.jsx';
import ReceiptPanel from './ReceiptPanel.jsx';
import UnusualHint, { useUnusual, resetTypical } from './UnusualHint.jsx';
import { IconBot, IconSpark, IconCheckCircle } from './PlanIcons.jsx';
import GoalFundPicker, { guessGoal } from './GoalFundPicker.jsx';
import { FutureDateNote, FutureConfirm, daysAhead, todayIso } from './FutureDate.jsx';

// หัวข้อกล่องแจ้ง เมื่อร่างรายการมาจากการแยกแบบกฎ (ไม่ได้ใช้ผลของ AI)
const FB_SLOW = ['timeout', 'busy', 'rate', 'unavailable', 'error'];
function fallbackTitle(code) {
  if (FB_SLOW.includes(code)) return 'ตอนนี้ AI ตอบช้า ระบบแยกรายการให้แบบอัตโนมัติแทน';
  if (code === 'cancel') return 'ยกเลิกการรอ AI แล้ว ระบบแยกรายการให้แบบอัตโนมัติแทน';
  if (code === 'quota') return 'ใช้ AI ครบโควตาวันนี้แล้ว ระบบแยกรายการให้แบบอัตโนมัติแทน';
  if (code === 'empty') return 'AI ไม่พบรายการ ระบบลองแยกให้แบบอัตโนมัติแทน';
  return 'ระบบแยกรายการให้แบบอัตโนมัติ (ไม่ได้ใช้ AI)';
}

const overlay = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000,
  display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
};
const box = {
  background: '#fff', borderRadius: 14, padding: 22, width: 520, maxWidth: '100%',
  maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
};
const label = { display: 'block', fontSize: 13, marginBottom: 4, color: '#4b5563' };
const field = { width: '100%', boxSizing: 'border-box' };
const grid = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 };

// สีป้ายความมั่นใจของ AI: เขียว (>= 80%) เหลือง (>= 50%) แดง (ต่ำกว่านั้น)
const confTone = (c) => (c >= 0.8 ? { bg: '#ecfdf5', fg: '#065f46', label: 'มั่นใจ' } : c >= 0.5 ? { bg: '#fef3c7', fg: '#92400e', label: 'ค่อนข้างมั่นใจ' } : { bg: '#fee2e2', fg: '#991b1b', label: 'ไม่ค่อยมั่นใจ' });
const warnRing = { boxShadow: '0 0 0 2px #fbbf24', borderRadius: 8 };
const hint = { fontSize: 12, color: '#b45309', marginTop: 4 };

// รายการที่พิมพ์เองแต่เป็นค่าผ่อน ("ผ่อนมือถือ 2,500" / "งวด 3 ทีวี"): ชวนผูกกับระบบรายการผ่อน
//  มีแผนผ่อนอยู่แล้ว = เลือกแผน → บันทึกเป็น "จ่ายแล้ว" ของงวดถัดไป (หลังบ้านสร้างรายการรายจ่ายให้ ผูกกับแผน ไม่นับเป็นผิดปกติ)
//  ยังไม่มี = ปุ่มสร้างรายการผ่อน (หน้าต่างเดิม เติมชื่อ/ยอดต่องวด/วันครบกำหนดให้) ไม่บังคับ
export const looksInstallment = (text) => /ผ่อน(?!คลาย|ปรน|ผัน|ลม|หนัก)|งวด(?:ที่)?\s*\d/.test(String(text || ''));
export const instName = (note) => String(note || '').replace(/ผ่อน(?:ชำระ)?|งวด(?:ที่)?\s*\d+(?:\s*\/\s*\d+)?|ค่า/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
const normTh = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');
export function bestPlan(plans, note, amount) {
  const n = normTh(note);
  const score = (p) => (n && normTh(p.name) && n.includes(normTh(p.name)) ? 2 : 0) + (p.next_due && Math.abs(Number(p.next_due.amount) - Number(amount)) < 1 ? 1 : 0);
  const ranked = plans.map((p) => ({ p, s: score(p) })).sort((a, b) => b.s - a.s);
  return ranked.length && ranked[0].s > 0 ? ranked[0].p.plan_id : '';
}
const ICAL = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>;
const ilCss = `
.il-box { margin: 0 0 14px; padding: 12px 14px; border: 1px solid #E3DBEF; background: #FAF8FD; border-radius: 12px; }
.il-t { display: flex; align-items: center; gap: 7px; font-weight: 700; font-size: 14px; color: #4A3F68; }
.il-d { font-size: 12.5px; color: #6B6258; margin: 4px 0 10px; line-height: 1.5; }
.il-opt { display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 11px; margin-bottom: 7px; border: 1px solid #EAE3F3; border-radius: 10px; background: #fff; font: inherit; font-size: 13.5px; text-align: left; color: #3F3A34; cursor: pointer; }
.il-opt.on { border-color: #B9A9D9; box-shadow: 0 0 0 2px #EDE6F8; }
.il-rd { width: 16px; height: 16px; flex: none; border-radius: 50%; border: 1.6px solid #B5ABC8; display: inline-flex; align-items: center; justify-content: center; }
.il-opt.on .il-rd::after { content: ''; width: 8px; height: 8px; border-radius: 50%; background: #6B5E8A; }
.il-opt small { display: block; color: #9a9184; font-size: 12px; }
.il-opt .r { margin-left: auto; font-size: 12px; font-weight: 600; color: #6B5E8A; white-space: nowrap; }
.il-new { display: block; width: 100%; padding: 9px 12px; border: 1px solid #D8CDEB; border-radius: 9px; background: #fff; font: inherit; font-size: 14px; color: #5B4E80; cursor: pointer; }
.il-new:hover { background: #F6F2FC; }
.il-n { margin-top: 8px; font-size: 12px; color: #7A7268; text-align: center; }
.il-w { margin-top: 6px; font-size: 12px; color: #92400e; }
`;
const thD = (iso) => { const [, m, d] = String(iso || '').split('-').map(Number); return m ? `${d} ${['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][m - 1]}` : ''; };
const bahtS = (n) => `฿${Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 })}`;

// กล่อง "นี่คืองวดผ่อนใช่ไหม?" ใช้ทั้งการ์ดยืนยัน (พิมพ์/พูด) และฟอร์มกรอกเอง
//  plans = แผนที่ยังมีงวดค้าง / value = plan_id ที่เลือก ('' = ไม่ใช่งวดผ่อน) / onCreate = เปิดหน้าต่างสร้างรายการผ่อน (ไม่มี = ไม่แสดงปุ่ม)
export function InstallmentLinkBox({ plans, amount, value, onChange, onCreate, busy = false }) {
  return (
    <div className="il-box" data-inst-link>
      <style>{ilCss}</style>
      {plans.length > 0 ? (
        <>
          <div className="il-t">{ICAL}นี่คืองวดผ่อนใช่ไหม?</div>
          <div className="il-d">เลือกรายการผ่อน ระบบจะบันทึกเป็น “จ่ายแล้ว” ของงวดถัดไป ยอดผ่อนคงเหลือลดลง และไม่นับเป็นการใช้จ่ายผิดปกติ (หมวดใช้ตามรายการผ่อน)</div>
          {plans.slice(0, 4).map((p) => (
            <button type="button" key={p.plan_id} className={`il-opt${value === p.plan_id ? ' on' : ''}`} data-inst-plan={p.plan_id} onClick={() => onChange(p.plan_id)}>
              <span className="il-rd" />
              <span>{p.name} · {p.channel_label}<small>งวด {p.next_due.n}/{p.months} · ครบกำหนด {thD(p.next_due.due_date)}</small></span>
              <span className="r">{bahtS(p.next_due.amount)}</span>
            </button>
          ))}
          <button type="button" className={`il-opt${!value ? ' on' : ''}`} data-inst-plan="" onClick={() => onChange('')}>
            <span className="il-rd" /><span>ไม่ใช่งวดผ่อน<small>บันทึกเป็นรายจ่ายธรรมดา</small></span>
          </button>
          {value && (() => { const p = plans.find((x) => x.plan_id === value); return p && Number(amount) > 0 && Math.abs(Number(p.next_due.amount) - Number(amount)) >= 1 ? <div className="il-w">ยอดที่กรอก ({bahtS(amount)}) ไม่เท่ายอดงวดตามตาราง ({bahtS(p.next_due.amount)}) — ส่วนต่างจะไปปรับที่งวดท้าย ๆ</div> : null; })()}
        </>
      ) : (
        <>
          <div className="il-t">{ICAL}นี่คือค่าผ่อนใช่ไหม?</div>
          <div className="il-d">ยังไม่มีรายการผ่อนในระบบ — ให้ระบบช่วยจำงวด บอกยอดคงเหลือ และเตือนก่อนครบกำหนดไหม</div>
          {onCreate && <button type="button" className="il-new" data-inst-new disabled={busy} onClick={onCreate}>＋ สร้างรายการผ่อน (นับรายการนี้เป็นงวดที่จ่ายแล้ว)</button>}
          <div className="il-n">ไม่ใช่ / ไม่ต้องการ — บันทึกเป็นรายจ่ายธรรมดาได้เลย</div>
        </>
      )}
    </div>
  );
}

// AI วิเคราะห์ข้อความก่อนเปิดการ์ดนี้แล้ว (ถ้า AI ใช้ไม่ได้ ร่างมาจากกฎพร้อมเหตุผล fallback_reason) การ์ดนี้จึงไม่มีปุ่มเรียก AI ซ้ำ
export default function AiConfirmModal({ draft, categories, onConfirm, onClose, onSkip, onCategoryCreated, usableGoals = [], installmentPlans = null, onCreateInstallment = null }) {
  const [form, setForm] = useState({
    type: draft.type || 'expense',
    category_id: draft.category_id || '',
    amount: draft.amount === '' || draft.amount == null ? '' : String(draft.amount),
    transaction_date: draft.transaction_date,
    note: draft.note || '',
    // จ่ายจากเงินออม: เดาจากข้อความ (ชื่อเป้า หรือคำว่า เงินออม/จากเป้า) ผู้ใช้เปลี่ยนได้
    goal_id: (draft.type || 'expense') === 'expense' ? guessGoal(`${draft.note || ''} ${draft.raw_text || ''}`, usableGoals) : '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [futureAsk, setFutureAsk] = useState(false); // กำลังถามยืนยันบันทึกวันที่ในอนาคต
  // ผูกกับรายการผ่อน: '' = ไม่ใช่งวดผ่อน / plan_id = จ่ายงวดถัดไปของแผนนั้น (ระบบเลือกแผนที่ชื่อหรือยอดตรงให้ก่อน)
  const instText = `${draft.note || ''} ${draft.raw_text || ''}`;
  const instOn = !!installmentPlans && (draft.type || 'expense') === 'expense' && !draft.receipt && looksInstallment(instText);
  const openPlans = (installmentPlans || []).filter((p) => p.next_due);
  const [instPlan, setInstPlan] = useState(() => (instOn ? bestPlan(openPlans, instText, draft.amount) : ''));

  const set = (k) => (e) => { if (k === 'transaction_date') setFutureAsk(false); setForm({ ...form, [k]: e.target.value }); };
  const future = daysAhead(form.transaction_date) > 0;

  // ข้อมูลจาก AI: ความมั่นใจ ลำดับในชุด (กรณีข้อความเดียวมีหลายรายการ) และฟิลด์ที่ AI ไม่แน่ใจ (ธงหายเมื่อผู้ใช้แก้ฟิลด์นั้นแล้ว)
  const ai = draft.ai || null;
  const total = ai ? ai.total : 1;
  const tone = ai ? confTone(ai.confidence) : null;
  const flagCategory = !!ai && ai.flags.category_guessed && form.category_id === (draft.category_id || '');
  const flagDate = !!ai && (ai.flags.date_defaulted || ai.flags.date_conflict) && form.transaction_date === draft.transaction_date;
  const isReceipt = !!draft.receipt; // ร่างที่ได้จากการสแกนใบเสร็จ (แสดงแผงใบเสร็จ รูปย่อ และธงเตือนเฉพาะใบเสร็จ)
  const amountUntouched = form.amount === (draft.amount === '' || draft.amount == null ? '' : String(draft.amount));
  // ช่องจำนวนเงิน: ไฮไลต์เมื่อยอดน่าสงสัย (ใบเสร็จใช้เกณฑ์ความมั่นใจ 80% ข้อความพิมพ์ใช้ 60%)
  // ยอดตรงกับตัวเลขหลังคำว่า ยอดสุทธิ/รวม แล้ว (total_checked) ไม่ต้องเตือนเพราะรายการสินค้าไม่ตรง (แค่ซ่อนรายการ)
  const lowConf = isReceipt ? 0.8 : 0.6;
  const amountFlag = !ai ? null
    : ai.flags.total_conflict ? 'conflict'
    : ai.flags.amount_from_rules ? 'rules'
    : ai.flags.amount_from_items ? 'items'
    : ai.flags.total_mismatch && !ai.flags.total_checked ? 'mismatch'
    : !ai.flags.total_checked && ai.confidence < lowConf ? 'low' : null;
  const flagAmount = !!amountFlag && amountUntouched;

  const unusual = useUnusual(form.goal_id ? '' : form.type, form.category_id, form.amount, draft);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const amount = parseFloat(form.amount);
    if (!form.category_id) return setError('กรุณาเลือกหมวดหมู่');
    if (!(amount > 0)) return setError('กรุณากรอกจำนวนเงินให้ถูกต้อง');
    if (future && !futureAsk) return setFutureAsk(true); // วันที่ในอนาคต: ถามยืนยันก่อน 1 ครั้ง

    setBusy(true);
    const chosen = instOn && form.type === 'expense' && instPlan ? openPlans.find((p) => p.plan_id === instPlan) : null;
    try {
      await onConfirm({
        ...(chosen ? { installment: { plan_id: chosen.plan_id, n: chosen.next_due.n, name: chosen.name } } : {}),
        type: form.type,
        category_id: form.category_id,
        amount,
        transaction_date: form.transaction_date,
        note: form.note.trim(),
        ...(form.type === 'expense' && form.goal_id ? { goal_id: form.goal_id } : {}),
        ...(unusual.flag ? { unusual: unusual.flag } : {}),
      });
      resetTypical();
    } catch (err) {
      setError(err.message || 'บันทึกรายการไม่สำเร็จ');
      setBusy(false);
    }
  };

  return (
    <div style={overlay} onClick={onClose}>
      <div style={box} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}><IconBot size={20} style={{ color: 'var(--primary-dark, #74896F)' }} />ตรวจสอบก่อนบันทึก</h3>

        {total > 1 && (
          <div data-queue style={{ fontSize: 13, color: '#6b7280', margin: '-4px 0 10px' }}>
            รายการที่ {ai.index + 1} จาก {total} (ข้อความเดียวมีหลายรายการ ตรวจทีละรายการ)
          </div>
        )}

        {ai && (
          <div data-ai-badge style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <span style={{ fontSize: 12, fontWeight: 600, padding: '2px 10px', borderRadius: 999, background: '#EEEDFE', color: '#3C3489' }}><IconSpark size={13} /> {isReceipt ? 'AI อ่านจากรูปใบเสร็จ' : 'AI แยกรายการให้'}</span>
            <span data-ai-confidence style={{ fontSize: 12, fontWeight: 600, padding: '2px 10px', borderRadius: 999, background: tone.bg, color: tone.fg }}>
              {tone.label} {Math.round(ai.confidence * 100)}%
            </span>
            <span style={{ fontSize: 12, color: '#9ca3af' }}>{isReceipt ? 'ตรวจเทียบกับรูปใบเสร็จก่อนกดยืนยันเสมอ' : 'ตรวจให้ตรงกับที่ต้องการก่อนกดยืนยันเสมอ'}</span>
          </div>
        )}

        {isReceipt && <ReceiptPanel receipt={draft.receipt} image={draft.receipt_image} flags={ai ? ai.flags : {}} clientMs={ai ? ai.client_ms : undefined} engine={ai ? ai.engine : undefined} attempts={ai ? ai.attempts : undefined} />}

        {draft.fallback_reason && (
          <div data-fallback className="fb-note">
            <svg className="fb-ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v5" /><path d="M12 16.5h.01" /></svg>
            <div>
              <div className="fb-t">{fallbackTitle(draft.fallback_code)}</div>
              <div className="fb-b">การแยกแบบอัตโนมัติอาจอ่านยอดเงิน หมวด หรือวันที่ผิดได้ กรุณาตรวจก่อนกดยืนยัน</div>
              <div className="fb-r">สาเหตุ: {draft.fallback_reason}</div>
            </div>
          </div>
        )}

        {draft.is_simulated ? (
          <div className="alert" style={{ marginBottom: 14 }}>
            โหมดสาธิต: ระบบยังไม่ได้อ่านตัวอักษรในรูปจริง ตัวเลขและร้านค้าเป็นค่าตัวอย่างที่เดาจากชื่อไฟล์
            กรุณาแก้ให้ตรงกับใบเสร็จก่อนบันทึก
          </div>
        ) : (
          !draft.ai && draft.confidence !== 'high' && (
            <div className="alert" style={{ marginBottom: 14 }}>
              ระบบไม่แน่ใจบางส่วน (จำนวนเงินหรือหมวดหมู่) กรุณาตรวจสอบก่อนบันทึก
            </div>
          )
        )}

        {draft.image_url && (
          <div style={{ textAlign: 'center', marginBottom: 14 }}>
            <img src={draft.image_url} alt="ตัวอย่างใบเสร็จ" style={{ maxHeight: 160, borderRadius: 8, border: '1px solid #e5e7eb' }} />
          </div>
        )}

        {draft.raw_text && (
          <p style={{ fontSize: 13, color: '#6b7280', marginTop: 0 }} data-heard>
            {draft.source === 'voice' ? 'ข้อความที่ได้ยิน' : 'ข้อความที่พิมพ์'}: “{draft.raw_text}”
            {draft.source === 'voice' && draft.normalized_text && draft.normalized_text !== draft.raw_text && (
              <>
                <br />
                แปลงเลขเป็น: “{draft.normalized_text}”
              </>
            )}
          </p>
        )}
        {draft.source === 'voice' && (
          <p data-voice-hint style={{ fontSize: 12, color: '#9ca3af', marginTop: -6 }}>
            การถอดเสียงอาจผิดพลาด โปรดตรวจจำนวนเงิน วันที่ และหมวดหมู่ให้ตรงกับที่พูดก่อนบันทึก
          </p>
        )}

        <form onSubmit={submit}>
          <div style={grid}>
            <div>
              <label style={label}>ประเภท</label>
              <select style={field} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value, category_id: '', goal_id: e.target.value === 'expense' ? form.goal_id : '' })}>
                <option value="expense">รายจ่าย</option>
                <option value="income">รายรับ</option>
              </select>
            </div>
            <div>
              <label style={label}>หมวดหมู่</label>
              <CategorySelect
                style={flagCategory ? { ...field, ...warnRing } : field}
                categories={categories}
                type={form.type}
                value={form.category_id}
                onChange={(v) => setForm((f) => ({ ...f, category_id: v }))}
                onCreated={onCategoryCreated}
                required
              />
              {flagCategory && <div data-flag-category style={hint}>AI เดาหมวดนี้ (ไม่พบหมวดที่ตรง) ตรวจสอบอีกครั้ง</div>}
            </div>
          </div>

          <div style={grid}>
            <div>
              <label style={label}>จำนวนเงิน</label>
              <input style={flagAmount ? { ...field, ...warnRing } : field} type="number" min="0.01" step="0.01" value={form.amount} onChange={set('amount')} required />
              {flagAmount && <div data-flag-amount style={hint}>{amountFlag === 'conflict' ? 'ระบบใช้ตัวเลขหลังคำว่า ยอดสุทธิ/รวม แทนค่าที่ AI อ่าน ตรวจกับรูปใบเสร็จ' : amountFlag === 'rules' ? 'ยอดนี้ได้จากการค้นหาคำว่า ยอดสุทธิ/รวม ในใบเสร็จ ตรวจกับรูปใบเสร็จ' : amountFlag === 'mismatch' ? 'ยอดรวมไม่ตรงกับผลรวมรายการสินค้า ตรวจกับรูปใบเสร็จ' : amountFlag === 'items' ? 'อ่านยอดรวมไม่ชัด ใช้ผลรวมรายการแทน ตรวจกับรูปใบเสร็จ' : 'AI ไม่ค่อยมั่นใจ ตรวจจำนวนเงินอีกครั้ง'}</div>}
              <UnusualHint info={unusual.info} />
            </div>
            <div>
              <label style={label}>วันที่</label>
              <input style={flagDate ? { ...field, ...warnRing } : field} type="date" value={form.transaction_date} onChange={set('transaction_date')} required />
              {flagDate && <div data-flag-date style={hint}>{ai.flags.date_conflict ? (ai.flags.date_from_rules ? 'AI อ่านวันที่ไม่ตรงกับที่พบในใบเสร็จ ระบบใช้วันที่ในใบเสร็จให้ ตรวจอีกครั้ง' : 'วันที่ที่ AI อ่าน ไม่ตรงกับวันที่ที่พบในใบเสร็จ ตรวจอีกครั้ง') : isReceipt ? 'AI ไม่พบวันที่ในใบเสร็จ ใช้วันนี้ให้' : 'AI ไม่พบวันที่ในข้อความ ใช้วันนี้ให้'}</div>}
              <FutureDateNote date={form.transaction_date} onToday={() => { setFutureAsk(false); setForm((f) => ({ ...f, transaction_date: todayIso() })); }} />
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <label style={label}>บันทึกช่วยจำ</label>
            <input style={field} value={form.note} onChange={set('note')} placeholder="ไม่บังคับ" />
          </div>

          {instOn && form.type === 'expense' && (
            <InstallmentLinkBox plans={openPlans} amount={form.amount} value={instPlan} onChange={setInstPlan} busy={busy} onCreate={onCreateInstallment ? () => {
              const amount = parseFloat(form.amount);
              if (!(amount > 0)) return setError('กรุณากรอกจำนวนเงินให้ถูกต้อง');
              onCreateInstallment({ name: instName(form.note) || instName(draft.raw_text), amount, transaction_date: form.transaction_date, category_id: form.category_id, note: form.note.trim() });
            } : null} />
          )}

          {form.type === 'expense' && usableGoals.length > 0 && (
            <GoalFundPicker goals={usableGoals} value={form.goal_id} amount={form.amount} onChange={(v) => setForm((f) => ({ ...f, goal_id: v }))} />
          )}

          {error && <div className="alert" style={{ marginBottom: 12 }}>{error}</div>}

          {future && futureAsk ? (
            <FutureConfirm date={form.transaction_date} busy={busy} onBack={() => setFutureAsk(false)} />
          ) : (
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="btn btn-light" data-cancel onClick={onClose} disabled={busy}>{total > 1 ? 'ยกเลิกทั้งหมด' : 'ยกเลิก'}</button>
            {total > 1 && onSkip && <button type="button" className="btn btn-light" data-skip onClick={onSkip} disabled={busy}>ข้ามรายการนี้</button>}
            <button className="btn" style={{ flex: 1 }} disabled={busy}>
              {busy ? 'กำลังบันทึก...' : <><IconCheckCircle size={16} /> ยืนยันบันทึก</>}
            </button>
          </div>
          )}
        </form>
      </div>
    </div>
  );
}

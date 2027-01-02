import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import AiQuickInput from '../components/AiQuickInput.jsx';
import AiConfirmModal, { looksInstallment, InstallmentLinkBox, bestPlan, instName } from '../components/AiConfirmModal.jsx';
import InstallmentModal from '../components/InstallmentModal.jsx';
import { editedFields, statsEventId } from '../utils/aiDrafts.js';
import { applyTerms } from '../utils/userTerms.js';
import CategorySelect from '../components/CategorySelect.jsx';
import CategoryFilterSelect from '../components/CategoryFilterSelect.jsx';
import InfoTitle from '../components/InfoTitle.jsx';
import ExportCsvModal from '../components/ExportCsvModal.jsx';
import SavingEditModal from '../components/SavingEditModal.jsx';
import BalanceAdjustModal from '../components/BalanceAdjustModal.jsx';
import GoalFundPicker, { IconGoalSm } from '../components/GoalFundPicker.jsx';
import SoftSelect from '../components/SoftSelect.jsx';
import UnusualHint, { useUnusual, resetTypical } from '../components/UnusualHint.jsx';
import { IconList, IconFilter, IconDownload } from '../components/PlanIcons.jsx';
import { FutureDateNote, FutureConfirm, daysAhead } from '../components/FutureDate.jsx';

// ไอคอนนำเข้า (ลูกศรขึ้นจากถาด)
const IconUpload = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
);

// คืนค่าวันที่ปัจจุบันในรูปแบบ YYYY-MM-DD
const today = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');

  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

// จัดรูปแบบตัวเลขจำนวนเงิน
const money = (n) =>
  Number(n).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// ค่าเริ่มต้นของฟอร์มเพิ่มรายการ
const emptyForm = () => ({
  type: '', // ยังไม่เลือก: ต้องเลือกรายรับหรือรายจ่ายเองก่อนบันทึก
  amount: '',
  category_id: '',
  note: '',
  transaction_date: today(),
  goal_id: '', // จ่ายจากเงินออม (เฉพาะรายจ่าย)
});

// แจ้งให้กระดิ่งแจ้งเตือนโหลดใหม่ทันที (บันทึกรายจ่ายแล้วอาจใช้งบถึงเกณฑ์ ไม่ต้องรอรอบ 60 วินาที)
const refreshBell = () => {
  try {
    window.dispatchEvent(new Event('notifications:refresh'));
  } catch {
    /* การรีเฟรชกระดิ่งล้มเหลวต้องไม่กระทบการบันทึก */
  }
};


// ไอคอนปุ่มแก้ไข/ลบ (แสดงบนมือถือแทนตัวหนังสือเพื่อประหยัดที่ บนคอมยังเป็นตัวหนังสือเหมือนเดิม)
// วันที่แบบสั้นบนมือถือ: "27 ธ.ค." + บอกวันนี้ / เมื่อวาน
const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const localIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function ShortDate({ iso }) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return iso || '-';
  const now = new Date();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  const rel = m[0] === localIso(now) ? 'วันนี้' : m[0] === localIso(y) ? 'เมื่อวาน' : '';
  return <>{Number(m[3])} {TH_MON[Number(m[2]) - 1]}{rel && <small>{rel}</small>}</>;
}
// วันที่แบบเต็มสำหรับจอใหญ่: 28 ธ.ค. 2569 (พ.ศ. ให้ตรงกับส่วนอื่นของแอป)
const thDate = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${Number(m[3])} ${TH_MON[Number(m[2]) - 1]} ${Number(m[1]) + 543}` : iso || '-';
};
const IconMore = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="18.5" cy="12" r="1.7" /></svg>);

const IconEdit = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);
const IconTrash = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 6h18" />
    <path d="M8 6V4h8v2" />
    <path d="M19 6l-1 14H6L5 6" />
    <path d="M10 11v6M14 11v6" />
  </svg>
);

const TYPE_OPTIONS = [['', 'ทั้งหมด'], ['expense', 'รายจ่าย'], ['income', 'รายรับ']];
// "การออม" เลือกได้จากช่องหมวดหมู่ (หัวข้อพิเศษบนสุด เฉพาะตอนประเภท = ทั้งหมด) → ตัวกรอง type = 'saving'
const SAVING_OPT = '__saving';
const ADJUST_OPT = '__adjust'; // "ปรับยอด" (ปรับยอดคงเหลือให้ตรงกับเงินจริง) → ตัวกรอง type = 'adjust'
const SPECIAL_TYPES = ['saving', 'adjust']; // ประเภทพิเศษที่เลือกจากช่องหมวดหมู่ (ไม่มีหมวดให้กรอง)
const TYPE_LABEL = { income: 'รายรับ', expense: 'รายจ่าย', saving: 'การออม', adjust: 'ปรับยอด' };

// รายการออม/ถอน (สร้างจากหน้าเป้าหมายเท่านั้น): ออมเข้าเป้า = เงินคงเหลือลด / ถอนจากเป้า = เงินคงเหลือเพิ่ม ไม่ใช่รายรับ-รายจ่าย
const isSaving = (t) => t.type === 'saving' || t.type === 'withdraw';
const IconGoal = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /></svg>
);
const IconScale = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v16M6 20h12" /><path d="M5 8h14" /><path d="M5 8l-2.5 5a2.5 2.5 0 0 0 5 0zM19 8l-2.5 5a2.5 2.5 0 0 0 5 0z" /></svg>
);
const isAdjust = (t) => t.type === 'adjust';
const SPECIAL_CATS = [{ value: SAVING_OPT, name: 'การออม', icon: <IconGoal /> }, { value: ADJUST_OPT, name: 'ปรับยอด', icon: <IconScale /> }];
const IconLockSm = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);

// สไตล์เฉพาะหน้านี้ (เพิ่มชื่อโซน ป้ายกำกับช่องกรอง และกันช่องวันที่ล้นขอบบนมือถือ) ไม่แตะ index.css
const txCss = `
.ai-quick-section > .card { border: 1px solid var(--primary, #9AAB91); }
.tx-list-head { margin-bottom: 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.tx-export { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; }
.tx-export svg { color: var(--primary-dark, #74896F); }
.tx-head-btns { display: flex; gap: 8px; flex-wrap: wrap; }
.tx-list-head h3 { margin: 0; font-size: 17px; }
.tx-filter-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; font-size: 13px; font-weight: 600; color: #4b5563; }
.tx-clear { padding: 0; border: none; background: none; font: inherit; font-size: 13px; font-weight: 400; color: var(--primary-dark, #74896F); text-decoration: underline; cursor: pointer; }
.tx-filter-grid { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1fr); gap: 10px 12px; margin-bottom: 6px; }
.tx-seg { display: flex; border: 1px solid var(--border, #E9E1D6); border-radius: 10px; overflow: hidden; background: #fff; }
.tx-seg button { flex: 1; min-height: 42px; padding: 8px 6px; border: none; background: #fff; color: #6b7280; font: inherit; font-size: 14px; cursor: pointer; }
.tx-seg button + button { border-left: 1px solid var(--border, #E9E1D6); }
.tx-seg button.on { background: #E8EDE4; color: #40563C; font-weight: 600; }
.tx-seg button:focus-visible { outline: 2px solid var(--primary, #9AAB91); outline-offset: -2px; }
.tx-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; margin: 0; }
.tx-field > span { font-size: 12px; font-weight: 400; color: #6b7280; }
.tx-field select, .tx-field input { width: 100%; min-width: 0; max-width: 100%; box-sizing: border-box; margin: 0; }
.transactions-table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }
.transactions-table td.actions { display: table-cell; vertical-align: middle; text-align: center; white-space: nowrap; }
.tx-actions { display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
.tx-empty strong { display: block; margin-bottom: 4px; color: #3F3A34; font-weight: 600; }
.tx-empty .btn { margin-top: 10px; }
.tx-scroll-hint { margin: 6px 0 0; font-size: 12px; color: #8A8177; text-align: center; }
/* ข้อความ + ป้าย: อยู่บรรทัดเดียวกัน ถ้าไม่พอจะตกบรรทัดใหม่พร้อมระยะห่าง (เฉพาะแถวที่ตก) */
.tx-note-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 6px; padding: 2px 0; }
.tx-fund-tag { display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px; border-radius: 999px; background: #EEF6F5; color: #3E7E7A; font-size: 12px; }
.tx-sav-cat { display: inline-flex; align-items: center; gap: 6px; }
.tx-sav-cat svg { width: 11px; height: 11px; color: #3E7E7A; }
.tx-sav-cat.w svg { color: #6F8FA0; }
.tx-sav-note small { font-size: 12px; color: #8A8177; }
.tx-sav-gone { color: #9a9184; font-size: 12px; }
.transactions-table td.num.saving { color: #3E7E7A; }
.transactions-table td.num.adjust { color: #6F6860; }
.transactions-table tr.tx-adj-row td { background: #FAF9F7; }
.tx-adj-cat { display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px; border-radius: 999px; background: #EEEDEA; color: #6F6860; font-size: 12.5px; font-weight: 600; }
.transactions-table td.num.withdraw { color: #4F6E80; }
.tx-locked { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; color: #9a9184; }
.tx-sav-sum { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 6px 0 4px; padding: 8px 12px; border-radius: 10px; background: #F1F6F5; font-size: 13.5px; color: #4b5563; }
.tx-sav-sum b { color: #3F3A34; }
.tx-sav-sum .in b { color: #3E7E7A; }
.tx-sav-sum .out b { color: #4F6E80; }
/* แท็บเล็ตขึ้นไป: ตารางเต็มความกว้างกรอบ (เดิมเต็มเฉพาะจอ ≥ 900px จอ 641–899 จึงหดตามเนื้อหา) */
@media (min-width: 641px) { .transactions-table { display: table; width: 100%; overflow: visible; white-space: normal; } .transactions-table td[data-label="วันที่"], .transactions-table td[data-label="จำนวนเงิน"], .transactions-table td.actions, .transactions-table th { white-space: nowrap; } }
@media (max-width: 760px) { .tx-filter-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .tx-field.tx-wide { grid-column: 1 / -1; } }
/* จอกว้าง: ทั้งหน้ากว้างสุด 1040px อยู่กลางจอ (การ์ดเพิ่มรายการกับการ์ดรายการขอบตรงกัน) และช่องกรองกว้างพอดีข้อมูล ชิดซ้าย */
.transactions-page { max-width: 1040px; margin-left: auto; margin-right: auto; }
@media (min-width: 900px) {
  /* ความกว้างคอลัมน์คงที่ทุกหน้า (เดิมตารางคำนวณตามเนื้อหา คอลัมน์จึงขยับเมื่อเปลี่ยนหน้าหรือกรอง) */
  .transactions-table { table-layout: fixed; width: 100%; }
  .transactions-table th.tx-th-date { width: 120px; }
  .transactions-table th.tx-th-cat { width: 170px; }
  .transactions-table th.num { width: 160px; }
  .transactions-table th.actions { width: 210px; }
  .transactions-table th.num, .transactions-table td[data-label="จำนวนเงิน"] { padding-right: 28px; }
  .transactions-table td[data-label="บันทึก"] { overflow-wrap: anywhere; }
  .tx-filter-grid { display: flex; flex-wrap: nowrap; align-items: flex-start; justify-content: space-between; gap: 10px 14px; }
  /* ประเภทยืดเต็มพื้นที่ที่เหลือ / ช่องวันที่กว้างเท่ากล่องปฏิทินที่เด้งขึ้นมา */
  /* จอเล็กลง: ทุกช่องหดตามสัดส่วน (ไม่ตกบรรทัด) แต่ไม่ต่ำกว่า min-width */
  .tx-filter-grid > .tx-field:nth-child(1) { flex: 1 1 260px; min-width: 230px; }
  .tx-filter-grid > .tx-field:nth-child(2) { flex: 0 1 230px; min-width: 170px; }
  .tx-filter-grid > .tx-field:nth-child(3), .tx-filter-grid > .tx-field:nth-child(4) { flex: 0 1 215px; min-width: 150px; }
  .tx-filter-grid .tx-seg button { flex: 1 1 0; padding: 8px 12px; white-space: nowrap; }
}
.tx-act .tx-ico { display: none; }
@media (max-width: 640px) {
  .ai-actions .btn { font-size: 13px; padding-left: 6px; padding-right: 6px; }
  .transactions-page .transaction-card { width: auto; margin-left: -8px; margin-right: -8px; padding-left: 8px; padding-right: 8px; }
  .tx-act .tx-txt { display: none; }
  .tx-act .tx-ico { display: inline-flex; }
  .transactions-table td.actions .tx-act { width: 34px; min-width: 34px; height: 34px; min-height: 34px; padding: 0; }
  .transactions-table { display: table; width: 100%; overflow: visible; white-space: normal; }
  .transactions-table th, .transactions-table td { padding: 10px 4px; font-size: 13px; }
  .transactions-table th { font-size: 12px; }
  .transactions-table td[data-label="วันที่"], .transactions-table td[data-label="จำนวนเงิน"], .transactions-table td.actions, .transactions-table th { white-space: nowrap; }
  .tx-actions { gap: 4px; }
}
.tx-m-only { display: none; }
.tx-ftoggle, .tx-fquick, .tx-fact, .tx-fchips, .tx-seg-m { display: none; }
@media (max-width: 640px) {
  /* ส่วนหัว: ปุ่มนำเข้า/ส่งออกเหลือไอคอน */
  .tx-list-head { flex-wrap: nowrap; margin-bottom: 10px; }
  .tx-head-btns { flex-wrap: nowrap; gap: 6px; }
  .tx-head-btns .tx-export { width: 38px; height: 38px; padding: 0; justify-content: center; }
  .tx-head-btns .tx-export span { display: none; }
  .tx-filter-head { display: none; }
  /* ประเภท: ปุ่มแบ่งช่องแบบนุ่ม (ใช้ชุดของมือถือ ซ่อนชุดในแถวตัวกรอง) */
  .tx-filter-grid > .tx-type-field { display: none !important; }
  .tx-seg-m { display: flex !important; padding: 3px; gap: 2px; border: 0; border-radius: 12px; background: #F1EDE4; }
  .tx-seg-m button { min-height: 36px; border: 0 !important; border-radius: 9px; background: transparent; }
  .tx-seg-m button.on { background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.06); }
  /* หมวดหมู่ + วันที่: ซ่อนจนกว่าจะกดปุ่มตัวกรอง */
  .tx-fwrap:not(.f-open) .tx-filter-grid > .tx-field:not(.tx-type-field) { display: none; }
  .tx-fwrap .tx-filter-grid { margin-bottom: 0; }
  .tx-ftoggle { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; margin-top: 10px; padding: 10px 12px; border: 1px solid var(--border, #E5DDD0); border-radius: 11px; background: #fff; font: inherit; font-size: 13.5px; color: #6b6358; cursor: pointer; }
  .tx-ftoggle > span:first-child { display: inline-flex; align-items: center; gap: 6px; }
  .tx-ftoggle.on { border-color: #C9D5C2; background: #F6F8F3; }
  .tx-fchev { font-size: 12px; color: #A39A8C; }
  .tx-fbadge { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: #74896F; color: #fff; font-size: 11px; font-weight: 600; }
  .tx-fwrap.f-open { display: flex; flex-direction: column; }
  .tx-fwrap.f-open .tx-ftoggle { order: 1; }
  .tx-fwrap.f-open .tx-filter-grid { order: 2; margin-top: 10px; padding: 12px 12px 4px; border: 1px solid var(--border, #E5DDD0); border-bottom: 0; border-radius: 14px 14px 0 0; background: #FBF9F5; }
  .tx-fquick { order: 3; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 4px 12px 10px; border-left: 1px solid var(--border, #E5DDD0); border-right: 1px solid var(--border, #E5DDD0); background: #FBF9F5; }
  .tx-fql { width: 100%; font-size: 12px; color: #8A8177; }
  .tx-fquick button { padding: 5px 11px; border: 1px solid #E5DDD0; border-radius: 999px; background: #fff; font: inherit; font-size: 12.5px; color: #6b6358; cursor: pointer; }
  .tx-fquick button.on { border-color: #C9D5C2; background: #E8EDE4; color: #40563C; font-weight: 600; }
  .tx-fact { order: 4; display: flex; justify-content: flex-end; gap: 8px; padding: 4px 12px 12px; border: 1px solid var(--border, #E5DDD0); border-top: 0; border-radius: 0 0 14px 14px; background: #FBF9F5; }
  .tx-fchips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 10px; }
  .tx-fchip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 4px 3px 10px; border-radius: 999px; background: #EEF2EA; color: #40563C; font-size: 12.5px; }
  .tx-fchip i { width: 8px; height: 8px; border-radius: 9px; }
  .tx-fchip button { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 10px; background: #fff; font-size: 11px; color: #7A7268; cursor: pointer; }
  .tx-fchips .tx-clear { font-size: 12.5px; }
}
@media (max-width: 640px) {
  /* ตาราง 4 คอลัมน์: วันที่ / รายการ (บันทึก + หมวด) / จำนวนเงิน / ⋯ */
  .tx-d-only, .transactions-table td[data-label="หมวดหมู่"], .transactions-table td[data-label="บันทึก"] { display: none !important; }
  .transactions-table th.tx-m-only, .transactions-table td.tx-m-only { display: table-cell; }
  span.tx-m-only { display: inline; }
  .transactions-table { table-layout: fixed; }
  .transactions-table th.tx-th-date { width: 58px; }
  .transactions-table th.actions { width: 38px; font-size: 0; }
  .transactions-table th.num { width: 94px; }
  .tx-dshort { font-size: 12.5px; color: #6b6358; line-height: 1.3; }
  .tx-dshort small { display: block; font-size: 11px; color: #A39A8C; }
  .tx-item { min-width: 0; }
  .tx-in { display: block; font-weight: 600; color: #3F3A34; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tx-in.none { font-weight: 400; color: #A39A8C; }
  .tx-in.open { white-space: normal; overflow: visible; overflow-wrap: anywhere; line-height: 1.45; }
  .tx-ic { display: flex; align-items: center; gap: 5px; margin-top: 1px; font-size: 11.5px; color: #9a9184; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tx-ic .dot { width: 7px; height: 7px; margin: 0; flex: none; }
  .tx-ic .tx-adj-cat, .tx-ic .tx-fund-tag { padding: 0 6px; font-size: 11px; }
  .transactions-table td.num { font-weight: 600; }
  .transactions-table td.actions .tx-actions { display: none; }
  .transactions-table td.actions .tx-locked { font-size: 0; gap: 0; }
  .tx-more-wrap { position: relative; display: inline-block; }
  .tx-more { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 8px; background: #F6F2EC; color: #8A8177; cursor: pointer; }
  .tx-more[aria-expanded="true"] { background: #ECE6DA; color: #4B4740; }
  .tx-menu { position: absolute; right: 0; top: 34px; z-index: 30; display: flex; flex-direction: column; min-width: 120px; padding: 5px; background: #fff; border: 1px solid #ECE5DA; border-radius: 12px; box-shadow: 0 10px 24px rgba(63, 58, 52, 0.14); }
  .tx-menu button { padding: 9px 12px; border: 0; border-radius: 8px; background: none; font: inherit; font-size: 14px; text-align: left; color: #3F3A34; cursor: pointer; }
  .tx-menu button:hover { background: #F6F2EC; }
  .tx-menu button.d { color: #B8304F; }
  .transactions-table-wrap { overflow: visible; }
  .transactions-page { padding-bottom: 72px; } /* เว้นที่ให้ปุ่มแชตลอย ไม่ทับแถวล่างสุด */
}
`;

// อ่านตัวกรองเริ่มต้นจาก query: month=YYYY-MM → ช่วงวันที่ทั้งเดือน / category=<id> → หมวด (ประเภทรายจ่าย)
function filterFromQuery(search) {
  const f = { type: '', category_id: '', start: '', end: '' };
  const q = new URLSearchParams(search || '');
  const m = /^(\d{4})-(\d{2})$/.exec(q.get('month') || '');
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
    const last = new Date(Number(m[1]), Number(m[2]), 0).getDate();
    f.start = `${m[1]}-${m[2]}-01`;
    f.end = `${m[1]}-${m[2]}-${String(last).padStart(2, '0')}`;
  }
  // ช่วงวันที่ (เช่น ?from=2026-12-21&to=2026-12-27 จากการ์ด "ซื้อถี่กว่าปกติ")
  const okIso = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
  if (okIso(q.get('from')) && okIso(q.get('to')) && q.get('from') <= q.get('to')) { f.start = q.get('from'); f.end = q.get('to'); }
  const tp = q.get('type') || '';
  if (tp === 'income' || tp === 'expense') f.type = tp;
  const c = q.get('category') || '';
  if (/^[a-f0-9]{24}$/i.test(c)) {
    f.category_id = c;
    if (!f.type) f.type = 'expense';
  }
  return f;
}

export default function Transactions() {
  // ข้อมูลหมวดหมู่และรายการธุรกรรม
  const [cats, setCats] = useState([]);
  const [terms, setTerms] = useState([]); // คำที่ระบบจำได้ (ใช้เลือกหมวดให้ร่างจากช่องเพิ่มรายการ)
  const loadTerms = useCallback(() => { if (api.getTerms) api.getTerms().then((r) => setTerms(r.data || [])).catch(() => {}); }, []);
  useEffect(() => { loadTerms(); }, [loadTerms]);
  const [rows, setRows] = useState([]);

  // ข้อมูล Pagination
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
  });

  // ตัวกรองรายการ (เปิดจากลิงก์ได้ เช่น /transactions?month=2026-11&category=<id> จากปุ่ม "ดูรายการ" ในหน้าวางแผน)
  const [filter, setFilter] = useState(() => filterFromQuery(window.location.search));
  useEffect(() => {
    if (!window.location.search) return;
    setFilter(filterFromQuery(window.location.search));
    setPage(1);
  }, [location.search]);

  // สถานะของหน้าและฟอร์ม
  const [page, setPage] = useState(1);
  const [fOpen, setFOpen] = useState(false); // มือถือ: แผงตัวกรอง (หมวดหมู่ + ช่วงวันที่) เปิดอยู่ไหม
  const [noteOpen, setNoteOpen] = useState(null); // มือถือ: แตะบันทึกที่ถูกตัด (…) เพื่อดูข้อความเต็ม
  const [menuId, setMenuId] = useState(null); // มือถือ: เมนู ⋯ (แก้ไข/ลบ) ของแถวที่เปิดอยู่
  const toggleNote = (id) => (e) => {
    const el = e.currentTarget;
    if (noteOpen === id) setNoteOpen(null);
    else if (el.scrollWidth > el.clientWidth + 1) setNoteOpen(id); // ข้อความสั้นที่ไม่ถูกตัด แตะแล้วไม่ต้องทำอะไร
  };
  useEffect(() => {
    if (!menuId) return undefined;
    const close = (e) => { if (!e.target.closest || !e.target.closest('[data-tx-menu]')) setMenuId(null); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menuId]);
  const [form, setForm] = useState(emptyForm());
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [origDate, setOrigDate] = useState(null); // วันที่เดิมของรายการที่แก้ไข (ไม่เตือนวันอนาคตถ้าไม่ได้เปลี่ยน)
  const [futureAsk, setFutureAsk] = useState(false); // กำลังถามยืนยันบันทึกวันที่ในอนาคต

  // สถานะการแจ้งเตือนและการบันทึก
  const [showExport, setShowExport] = useState(false); // หน้าต่างส่งออก CSV
  const [savingSum, setSavingSum] = useState(null); // สรุปตอนกรอง "การออม" { saved, withdrawn, net, count }
  const [savingEdit, setSavingEdit] = useState(null); // รายการออม/ถอนที่กำลังแก้
  const [adjustEdit, setAdjustEdit] = useState(null); // รายการปรับยอดที่กำลังแก้
  const [usableGoals, setUsableGoals] = useState([]); // เป้าที่สำเร็จแล้วและยังมีเงินเหลือ (จ่ายจากเงินออม)
  const [formGoals, setFormGoals] = useState([]); // ตัวเลือกในฟอร์มเพิ่ม/แก้ (ตอนแก้นับยอดเดิมของรายการนั้นคืน)
  const refreshGoals = useCallback(() => {
    if (!api.getUsableGoals) return;
    Promise.resolve(api.getUsableGoals()).then((r) => setUsableGoals((r && r.data) || [])).catch(() => {});
  }, []);
  useEffect(() => { refreshGoals(); }, [refreshGoals]);
  // รายการผ่อนที่กำลังผ่อน (ใช้ชวนผูกงวดผ่อนในการ์ดยืนยัน เมื่อพิมพ์ "ผ่อน…" เอง) — null = ยังไม่โหลด/โหลดไม่ได้ (ไม่แสดงกล่อง)
  const [instPlans, setInstPlans] = useState(null);
  const [instCreate, setInstCreate] = useState(null); // { name, amount, transaction_date, category_id, note } เปิดหน้าต่างสร้างรายการผ่อนจากการ์ดยืนยัน
  const refreshInst = useCallback(() => {
    if (!api.getInstallments) return;
    Promise.resolve(api.getInstallments()).then((r) => setInstPlans((r && r.data && r.data.plans) || [])).catch(() => setInstPlans(null));
  }, []);
  useEffect(() => { refreshInst(); }, [refreshInst]);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  // ข้อมูลที่ AI วิเคราะห์และรอผู้ใช้ยืนยัน
  // คิวร่างรายการจาก AI/กฎ (ข้อความเดียวอาจได้หลายรายการ ตรวจยืนยันทีละรายการ)
  const [aiQueue, setAiQueue] = useState([]);
  const aiDraft = aiQueue[0] || null;
  // เวลาที่การ์ดยืนยันใบปัจจุบันเปิด (สถิติ: ผู้ใช้ใช้เวลาตรวจนานแค่ไหนก่อนกดยืนยัน)
  const draftShownAt = useRef(0);
  useEffect(() => { draftShownAt.current = aiDraft ? Date.now() : 0; }, [aiDraft]);
  const [aiStatus, setAiStatus] = useState(null); // สถานะผู้ช่วย AI (มีคีย์ไหม ผู้ใช้เปิดไหม) ใช้ตัดสินว่าจะแสดงปุ่ม "ให้ AI ช่วยตรวจ" ในหน้ายืนยัน

  // โหลดหมวดหมู่จาก API
  useEffect(() => {
    api
      .getCategories({ include_hidden: 1 }) // รวมหมวดที่ซ่อน เพื่อให้กรองรายการเก่าด้วยหมวดนั้นได้ (ฟอร์ม/AI ใช้เฉพาะหมวดที่ไม่ซ่อน)
      .then((r) => setCats(r.data))
      .catch((e) => setError(e.message));
  }, []);

  // โหลดรายการรายรับ-รายจ่ายตามตัวกรองและหน้าปัจจุบัน
  const load = useCallback(async () => {
    try {
      const res = await api.getTransactions({
        ...filter,
        page,
        limit: 20,
      });

      setRows(res.data);
      setPagination(res.pagination);
      setSavingSum(res.saving_summary || null);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [filter, page]);

  useEffect(() => {
    load();
  }, [load]);


  // หมวดที่ใช้เลือกได้ (ไม่รวมหมวดที่ซ่อน) สำหรับฟอร์มและ AI
  const activeCats = useMemo(() => cats.filter((c) => !c.hidden), [cats]);

  // หมวดเดิมของรายการที่กำลังแก้ไข (ถ้าถูกซ่อนไปแล้วก็ยังต้องแสดงในช่องเลือก)
  const [editExtra, setEditExtra] = useState(null);

  // เพิ่ม/อัปเดตหมวดที่เพิ่งสร้างหรือเพิ่งแสดงอีกครั้ง เข้าในรายการหมวดทันที
  const addCat = useCallback((cat) => {
    setCats((prev) => (prev.some((c) => String(c.category_id) === String(cat.category_id))
      ? prev.map((c) => (String(c.category_id) === String(cat.category_id) ? cat : c))
      : [...prev, cat]));
  }, []);

  // เปิดฟอร์มเพิ่มรายการ
  const openAdd = () => {
    setEditingId(null);
    setEditExtra(null);
    setForm(emptyForm());
    setFormError('');
    setShowForm(true);
  };

  // มาจากปุ่ม "+ เพิ่มรายการ" ในแดชบอร์ด (navigate('/transactions', { state: { openAdd: true } })): เปิดฟอร์มเพิ่มรายการทันที
  // แล้วล้าง state ออกจากประวัติ กันฟอร์มเด้งซ้ำเมื่อรีเฟรชหรือกดย้อนกลับ
  const location = useLocation();
  const navigate = useNavigate();
  const wantAdd = !!(location.state && location.state.openAdd);
  // มาจากแชต ("ช่วยจด ค่าน้ำ 20 บาท" → ปุ่มไปเพิ่มรายการ): ใส่ข้อความในช่องเพิ่มรายการ ผู้ใช้กดส่งเอง
  const [quickPreset, setQuickPreset] = useState(null);
  const chatText = location.state && typeof location.state.quickText === 'string' ? location.state.quickText : '';
  useEffect(() => {
    if (!chatText) return;
    setQuickPreset({ text: chatText, at: Date.now() });
    navigate(location.pathname, { replace: true, state: null });
  }, [chatText, location.pathname, navigate]);
  useEffect(() => {
    if (!wantAdd) return;
    setEditingId(null);
    setEditExtra(null);
    setForm(emptyForm());
    setFormError('');
    setShowForm(true);
    navigate(location.pathname, { replace: true, state: null });
  }, [wantAdd, location.pathname, navigate]);

  // ปิดฟอร์มและคืนค่าเริ่มต้น
  // เปิดฟอร์ม: โหลดเป้าที่ใช้ได้ (ตอนแก้ ส่งรหัสรายการเพื่อให้ยอดเดิมของรายการนี้นับคืน)
  useEffect(() => {
    if (!showForm || !api.getUsableGoals) return undefined;
    let live = true;
    Promise.resolve(api.getUsableGoals(editingId || undefined))
      .then((r) => {
        if (!live) return;
        let list = (r && r.data) || [];
        // รายจ่ายเดิมผูกเป้าที่ถูกลบไปแล้ว: ยังแสดงเป้าเดิมให้เห็น
        if (editExtra && editExtra.goal_id && !list.some((g) => g.goal_id === editExtra.goal_id)) {
          list = [{ goal_id: editExtra.goal_id, name: `${editExtra.goal_name} (ลบเป้าแล้ว)`, remaining: editExtra.goal_used || 0 }, ...list];
        }
        setFormGoals(list);
      })
      .catch(() => { if (live) setFormGoals([]); });
    return () => { live = false; };
  }, [showForm, editingId, editExtra]);

  const closeForm = useCallback(() => {
    setShowForm(false);
    setEditingId(null);
    setOrigDate(null);
    setFutureAsk(false);
    setForm(emptyForm());
    setFormError('');
  }, []);

  // กด Esc เพื่อปิดฟอร์ม
  useEffect(() => {
    if (!showForm) return undefined;

    const onKey = (e) => {
      if (e.key === 'Escape') closeForm();
    };

    window.addEventListener('keydown', onKey);

    return () => window.removeEventListener('keydown', onKey);
  }, [showForm, closeForm]);

  // เปลี่ยนประเภทแล้วล้างหมวดหมู่เดิม
  const changeType = (type) => {
    setForm({
      ...form,
      type,
      category_id: '',
    });
  };

  // เตือนยอดสูงผิดปกติของหมวด (นับใหม่ทุกครั้งที่เปิดฟอร์ม)
  // จ่ายจากเงินออม = ใช้เงินที่ตั้งใจเก็บไว้ ไม่ต้องเตือนยอดสูงผิดปกติ
  const unusual = useUnusual(form.goal_id ? '' : form.type, form.category_id, form.amount, `${showForm}-${editingId || 'new'}`);

  // บันทึกข้อมูลเพิ่มหรือแก้ไขรายการ
  // ฟอร์มกรอกเอง (เพิ่มใหม่เท่านั้น): บันทึกช่วยจำมีคำว่า ผ่อน/งวด → กล่องเดียวกับการ์ดยืนยัน ให้ผูกกับรายการผ่อน
  const formInstOn = !editingId && form.type === 'expense' && !form.goal_id && !!instPlans && looksInstallment(form.note);
  const formOpenPlans = (instPlans || []).filter((p) => p.next_due);
  const [formInst, setFormInst] = useState(null); // null = ยังไม่ได้เลือก (ระบบเลือกให้ครั้งแรกที่เจอคำว่าผ่อน) / '' = ไม่ใช่งวดผ่อน / plan_id
  useEffect(() => {
    if (!formInstOn) { if (formInst !== null) setFormInst(null); return; }
    if (formInst === null) setFormInst(bestPlan(formOpenPlans, form.note, form.amount));
  }, [formInstOn, form.note]); // eslint-disable-line react-hooks/exhaustive-deps

  const futureCheck = daysAhead(form.transaction_date) > 0 && form.transaction_date !== origDate;
  const submit = async (e) => {
    e.preventDefault();

    // กันกรณีที่เบราว์เซอร์ไม่ตรวจช่องบังคับ: ต้องเลือกประเภทก่อนเสมอ
    if (!form.type) {
      setFormError('โปรดระบุประเภท');
      return;
    }
    // วันที่ในอนาคต (และไม่ใช่วันเดิมของรายการที่แก้): ถามยืนยันก่อน 1 ครั้ง
    if (futureCheck && !futureAsk) {
      setFutureAsk(true);
      return;
    }

    setFormError('');
    setBusy(true);

    const { goal_id: goalId, ...rest } = form;
    const payload = {
      ...rest,
      ...(form.type === 'expense' ? { goal_id: goalId || '' } : {}),
      amount: Number(form.amount),
      ...(unusual.flag ? { unusual: unusual.flag } : {}),
    };

    try {
      const instChosen = formInstOn && formInst ? formOpenPlans.find((p) => p.plan_id === formInst) : null;
      if (instChosen) {
        // เป็นงวดของรายการผ่อน: บันทึกเป็น "จ่ายแล้ว" ของงวดถัดไป (หลังบ้านสร้างรายการรายจ่ายที่ผูกกับแผนให้)
        await api.payInstallments({ items: [{ plan_id: instChosen.plan_id, n: instChosen.next_due.n, amount: Number(form.amount) }], date: form.transaction_date });
        refreshInst();
      } else if (editingId) {
        await api.updateTransaction(editingId, payload);
        setTimeout(loadTerms, 800); // ย้ายหมวดเอง → หลังบ้านอาจจำคำใหม่
      } else {
        await api.createTransaction(payload);
      }

      resetTypical();
      closeForm();
      await load();
      refreshGoals();
      refreshBell();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // ยืนยันรายการที่ได้จาก AI และบันทึกลงระบบ
  // รายงานผลตอบรับของผู้ใช้ต่อรายการที่ AI สกัด (ไม่ส่งเนื้อหา ใช้วัดความแม่นยำ) ล้มเหลวก็ไม่กระทบการใช้งาน
  //  ร่างจากกฎก็รายงานเหมือนกัน (มีบันทึกสถิติแยก) / confirmed แนบเวลาที่อยู่ในการ์ด และบอกว่าแก้หมวดไปเป็นหมวดที่สร้างเองหรือไม่
  const reportAi = (draft, action, data) => {
    if (!draft || !api.aiFeedback) return;
    const shownAt = draftShownAt.current;
    statsEventId(draft).then((id) => {
      if (!id) return;
      const body = { action };
      if (action === 'confirmed' && data) {
        body.edited = editedFields(draft, data);
        if (shownAt) body.confirm_ms = Date.now() - shownAt;
        const cat = cats.find((c) => String(c.category_id) === String(data.category_id));
        if (body.edited.category && cat && !cat.is_default) body.custom_category = true;
      }
      return Promise.resolve(api.aiFeedback(id, body));
    }).catch(() => {});
  };

  const skipAiDraft = () => {
    reportAi(aiDraft, 'skipped');
    setAiQueue((q) => q.slice(1));
  };

  useEffect(() => {
    let live = true;
    if (api && typeof api.aiStatus === 'function') {
      api.aiStatus().then((r) => { if (live) setAiStatus(r.data); }).catch(() => { if (live) setAiStatus({ configured: false }); });
    }
    return () => { live = false; };
  }, []);

  const closeAiQueue = () => {
    aiQueue.forEach((d) => reportAi(d, 'cancelled'));
    setAiQueue([]);
  };

  const confirmAiDraft = async (data, meta) => {
    // ผู้ใช้เลือกว่าเป็นงวดของรายการผ่อน: บันทึกเป็น "จ่ายแล้ว" ของงวดนั้น (หลังบ้านสร้างรายการรายจ่ายที่ผูกกับแผนให้เอง)
    if (data.installment) {
      const { plan_id: planId, n } = data.installment;
      await api.payInstallments({ items: [{ plan_id: planId, n, amount: data.amount }], date: data.transaction_date });
      const { installment, ...rest } = data;
      reportAi(aiDraft, 'confirmed', rest);
      setAiQueue((q) => q.slice(1));
      setError('');
      refreshInst();
      await load();
      refreshBell();
      return;
    }
    const evId = await statsEventId(aiDraft); // ผูกรายการกับบันทึกสถิติ (ใช้นับ "แก้ทีหลัง") ไม่มีก็บันทึกตามปกติ
    const learn = editedFields(aiDraft, data).category; // แก้หมวดเองในการ์ดยืนยัน → ให้หลังบ้านจำคำจากบันทึกช่วยจำ
    const termUsed = aiDraft && aiDraft.term ? (learn ? 'changed' : 'kept') : null; // สถิติ: หมวดที่เลือกจากคำที่ระบบจำได้ ผู้ใช้ใช้ต่อหรือเปลี่ยน
    await api.createTransaction({ ...data, ...(evId ? { ai_event_id: evId } : {}), ...(learn ? { learn_term: true } : {}), ...(termUsed ? { term_used: termUsed } : {}) });
    if (learn) setTimeout(loadTerms, 800); // หลังบ้านจำคำแบบไม่รอผล

    reportAi(aiDraft, 'confirmed', data);
    // ผู้ใช้เคยให้ AI ตรวจแล้วเลือกเก็บค่าของกฎ: รายงานว่าแก้ฟิลด์ไหนจากที่กฎอ่านได้ (วัดความแม่นของกฎเทียบกับ AI)
    if (meta && meta.keptEventId && api.aiFeedback) {
      Promise.resolve(api.aiFeedback(meta.keptEventId, { action: 'rules_confirmed', edited: editedFields(aiDraft, data) })).catch(() => {});
    }
    setAiQueue((q) => q.slice(1));
    setError('');

    await load();
    refreshGoals();
    refreshBell();
  };

  // เปิดฟอร์มแก้ไขรายการ
  const startEdit = (t) => {
    if (isSaving(t)) { setSavingEdit(t); return; } // รายการออม/ถอน: แก้ได้แค่จำนวนเงินกับวันที่
    if (isAdjust(t)) { setAdjustEdit(t); return; } // ปรับยอด: แก้ทิศทาง/จำนวน/บันทึก
    setEditingId(t.transaction_id);
    setOrigDate(t.transaction_date);
    setFutureAsk(false);

    setForm({
      type: t.type,
      amount: String(t.amount),
      category_id: t.category_id,
      note: t.note || '',
      transaction_date: t.transaction_date,
      goal_id: t.goal_id ? String(t.goal_id) : '',
    });

    setEditExtra({ category_id: t.category_id, name: t.category_name, type: t.type, goal_id: t.goal_id ? String(t.goal_id) : '', goal_name: t.goal_name, goal_used: t.goal_used });
    setFormError('');
    setShowForm(true);
  };

  // ลบรายการ
  const remove = async (t) => {
    const confirmed = window.confirm(
      isSaving(t)
        ? `ลบรายการ${t.type === 'withdraw' ? 'ถอน' : 'ออม'} ${money(t.amount)} ของเป้า "${t.goal_name}" ใช่หรือไม่?\n${t.type === 'withdraw' ? 'ยอดในเป้าจะเพิ่มกลับ และเงินคงเหลือลดลง' : 'ยอดในเป้าจะลดลง และเงินกลับไปที่เงินคงเหลือ'}`
        : isAdjust(t)
          ? `ลบการปรับยอด ${t.adj_dir === 'out' ? '−' : '+'}${money(t.amount)} ใช่หรือไม่?\nเงินคงเหลือจะกลับไปเป็นยอดก่อนปรับ`
          : `ลบรายการ "${t.note || t.category_name}" ใช่หรือไม่?`
    );

    if (!confirmed) return;

    try {
      await api.deleteTransaction(t.transaction_id);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  // ตารางกว้างกว่าจอ (จอแคบมาก) ถึงต้องเลื่อนไปทางขวา: ตรวจจริงทุกครั้งที่รายการหรือขนาดจอเปลี่ยน แล้วค่อยบอกผู้ใช้ให้เลื่อน
  const wrapRef = useRef(null);
  const [scrollable, setScrollable] = useState(false);
  useEffect(() => {
    const check = () => {
      const el = wrapRef.current;
      setScrollable(!!el && el.scrollWidth > el.clientWidth + 6);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [rows]);

  // มีตัวกรองที่ใช้อยู่หรือไม่ (ใช้ขึ้นปุ่ม "ล้างตัวกรอง" และเลือกข้อความหน้าว่าง)
  const hasFilter = !!(filter.type || filter.category_id || filter.start || filter.end);

  // สรุปตัวกรองที่เลือกอยู่ (แสดงในหน้าต่างส่งออก CSV)
  const filterSummary = useMemo(() => {
    const th = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('th-TH', { dateStyle: 'medium' });
    const parts = [];
    if (filter.type) parts.push(TYPE_LABEL[filter.type] || filter.type);
    if (filter.category_id) {
      const c = cats.find((x) => String(x.category_id) === String(filter.category_id));
      if (c) parts.push(c.name);
    }
    if (filter.start && filter.end) parts.push(`${th(filter.start)} – ${th(filter.end)}`);
    else if (filter.start) parts.push(`ตั้งแต่ ${th(filter.start)}`);
    else if (filter.end) parts.push(`ถึง ${th(filter.end)}`);
    return parts.join(' · ');
  }, [filter, cats]);
  const clearFilters = () => {
    setPage(1);
    setFilter({ type: '', category_id: '', start: '', end: '' });
  };

  // มือถือ: ช่วงวันที่ลัด / ป้ายตัวกรองที่ใช้อยู่ (กดลบทีละอัน)
  const todayIso = localIso(new Date());
  const quickRanges = (() => {
    const d = new Date();
    const back = (n) => { const x = new Date(d); x.setDate(d.getDate() - n); return localIso(x); };
    const ms = localIso(new Date(d.getFullYear(), d.getMonth(), 1));
    const me = localIso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
    const ps = localIso(new Date(d.getFullYear(), d.getMonth() - 1, 1));
    const pe = localIso(new Date(d.getFullYear(), d.getMonth(), 0));
    return [['today', 'วันนี้', todayIso, todayIso], ['7d', '7 วัน', back(6), todayIso], ['month', 'เดือนนี้', ms, me], ['prev', 'เดือนที่แล้ว', ps, pe]];
  })();
  const setRange = (start, end) => { setPage(1); setFilter((f) => ({ ...f, start, end })); };
  const shortTh = (iso, withYear) => { const [y, m, dd] = iso.split('-').map(Number); return `${dd} ${TH_MON[m - 1]}${withYear ? ` ${String(y + 543).slice(2)}` : ''}`; };
  const rangeLabel = (() => {
    const { start, end } = filter;
    if (start && end) {
      const q = quickRanges.find(([, , a, b]) => a === start && b === end);
      if (q) return q[1];
      if (start === end) return shortTh(start, true);
      return start.slice(0, 7) === end.slice(0, 7) ? `${Number(start.slice(8))}–${shortTh(end, true)}` : `${shortTh(start, true)} – ${shortTh(end, true)}`;
    }
    if (start) return `ตั้งแต่ ${shortTh(start, true)}`;
    if (end) return `ถึง ${shortTh(end, true)}`;
    return '';
  })();
  const catChip = (() => {
    if (filter.type === 'saving') return { name: 'การออม' };
    if (filter.type === 'adjust') return { name: 'ปรับยอด' };
    const c = filter.category_id && cats.find((x) => String(x.category_id) === String(filter.category_id));
    return c ? { name: c.name, color: c.color } : null;
  })();
  const extraCount = (catChip ? 1 : 0) + (rangeLabel ? 1 : 0);

  // เลือกประเภท: ถ้าหมวดที่เลือกค้างอยู่เป็นของอีกประเภท ให้ล้างกลับเป็น "ทุกหมวดหมู่" (รายการหมวดแสดงเฉพาะประเภทที่เลือก)
  const setType = (val) => {
    setPage(1);
    setFilter((f) => {
      const cat = cats.find((c) => String(c.category_id) === String(f.category_id));
      const keep = !SPECIAL_TYPES.includes(val) && (!val || !cat || cat.type === val); // การออม/ปรับยอดไม่มีหมวดให้กรอง
      return { ...f, type: val, category_id: keep ? f.category_id : '' };
    });
  };
  const setCategory = (id) => {
    setPage(1);
    if (id === SAVING_OPT) setFilter((f) => ({ ...f, type: 'saving', category_id: '' }));
    else if (id === ADJUST_OPT) setFilter((f) => ({ ...f, type: 'adjust', category_id: '' }));
    else setFilter((f) => ({ ...f, category_id: id, type: SPECIAL_TYPES.includes(f.type) ? '' : f.type }));
  };
  // การออมอยู่ใต้ "ทั้งหมด": ปุ่มประเภทแสดง "ทั้งหมด" ตอนกรองการออม
  const segType = SPECIAL_TYPES.includes(filter.type) ? '' : filter.type;
  const typeKey = (e) => {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (!(e.key in keys)) return;
    e.preventDefault();
    const i = Math.max(0, TYPE_OPTIONS.findIndex(([v]) => v === filter.type));
    setType(TYPE_OPTIONS[(i + keys[e.key] + TYPE_OPTIONS.length) % TYPE_OPTIONS.length][0]);
  };

  // เปลี่ยนค่าตัวกรองและกลับไปหน้าแรก
  const setF = (key) => (e) => {
    setPage(1);

    setFilter({
      ...filter,
      [key]: e.target.value,
    });
  };

  // คำนวณจำนวนหน้าทั้งหมด
  const totalPages = Math.max(
    1,
    Math.ceil(pagination.total / pagination.limit)
  );

  return (
    <div className="transactions-page">
      <style>{txCss}</style>

      {/* =================================
          PAGE HEADER
      ================================= */}

      <div className="transaction-heading">
        <h2>รายการรายรับ-รายจ่าย</h2>
      </div>

      {/* แจ้งเตือนข้อผิดพลาด */}
      {error && (
        <div className="alert">
          {error}
        </div>
      )}

      {/* =================================
          AI QUICK INPUT
      ================================= */}

      <div className="ai-quick-section">
        <AiQuickInput
          categories={activeCats}
          onDraftGenerated={(d) => setAiQueue(applyTerms(Array.isArray(d) ? d : [d], terms, cats))}
          aiStatus={aiStatus}
          onAiStatusChange={setAiStatus}
          onManualAdd={openAdd}
          presetText={quickPreset}
        />
      </div>

      {/* =================================
          FILTER & TRANSACTION TABLE
      ================================= */}

      <div className="card transaction-card">

        {/* ชื่อโซน: บอกว่าข้างล่างคือรายการที่บันทึกแล้ว คำอธิบายอยู่ในไอคอน i (ไม่ให้การ์ดแน่น) */}
        <div className="tx-list-head" data-tx-list-head>
          <InfoTitle title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><IconList size={18} style={{ color: 'var(--primary-dark, #74896F)' }} />รายการที่บันทึกแล้ว</span>} label="คำอธิบายส่วนนี้" popId="tx-info-pop">
            <p>ใช้ตัวกรองเพื่อค้นหาเท่านั้น ไม่ได้ใช้เพิ่มรายการ ถ้าจะเพิ่มรายการใช้กล่อง “เพิ่มรายการใหม่” ด้านบน</p>
            <p>ปุ่ม “ส่งออก CSV” ดาวน์โหลดรายการเป็นไฟล์ที่เปิดด้วย Excel ได้ เลือกได้ทั้งช่วงเดือน ทั้งหมด หรือตามตัวกรองที่เลือกอยู่</p>
            <p>ปุ่ม “นำเข้า” เพิ่มรายการทีละหลายรายการจากไฟล์ CSV / Excel, ข้อมูลที่คัดลอกจาก Google Sheets หรือลิงก์ชีต ตรวจได้ก่อนบันทึก</p>
          </InfoTitle>
          <div className="tx-head-btns">
          <button
            type="button"
            className="btn btn-sm btn-light tx-export"
            data-tx-import
            onClick={() => navigate('/transactions/import')}
            title="นำเข้ารายการจากไฟล์ CSV / Excel หรือ Google Sheets"
          >
            <IconUpload size={16} />
            <span>นำเข้า</span>
          </button>
          <button
            type="button"
            className="btn btn-sm btn-light tx-export"
            data-tx-export
            onClick={() => setShowExport(true)}
            title="ดาวน์โหลดรายการเป็นไฟล์ CSV (เลือกช่วงเดือนได้)"
          >
            <IconDownload size={16} />
            <span>ส่งออก CSV</span>
          </button>
          </div>
        </div>

        {/* ตัวกรองรายการ (มีป้ายชื่อทุกช่อง) */}
        <div className="tx-filter-head" data-tx-filter-head>
          <span><IconFilter size={14} /> กรองรายการ</span>
          {hasFilter && (
            <button type="button" className="tx-clear" data-tx-clear onClick={clearFilters}>
              ล้างตัวกรอง
            </button>
          )}
        </div>

        {/* มือถือ: ปุ่มประเภทอยู่บนสุดเสมอ (จอคอมอยู่ในแถวตัวกรอง) */}
        <div className="tx-seg tx-seg-m" role="radiogroup" aria-label="กรองตามประเภท" onKeyDown={typeKey}>
          {TYPE_OPTIONS.map(([v, label]) => (
            <button key={v || 'all'} type="button" role="radio" aria-checked={segType === v} tabIndex={segType === v ? 0 : -1} className={segType === v ? 'on' : ''} onClick={() => setType(v)}>{label}</button>
          ))}
        </div>
        <div className={`tx-fwrap${fOpen ? ' f-open' : ''}`}>
        <div className="transaction-filters tx-filter-grid">

          <div className="tx-field tx-wide tx-type-field">
            <span>ประเภท</span>
            <div className="tx-seg" role="radiogroup" aria-label="กรองตามประเภท" data-tx-type onKeyDown={typeKey}>
              {TYPE_OPTIONS.map(([v, label]) => (
                <button
                  key={v || 'all'}
                  type="button"
                  role="radio"
                  aria-checked={segType === v}
                  tabIndex={segType === v ? 0 : -1}
                  className={segType === v ? 'on' : ''}
                  data-tx-type-opt={v || 'all'}
                  onClick={() => setType(v)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="tx-field tx-wide">
            <span data-tx-cat-label>หมวดหมู่{filter.type === 'income' || filter.type === 'expense' ? ` (เฉพาะ${TYPE_LABEL[filter.type]})` : ''}</span>
            <CategoryFilterSelect
              categories={cats}
              type={segType}
              value={filter.type === 'saving' ? SAVING_OPT : filter.type === 'adjust' ? ADJUST_OPT : filter.category_id}
              onChange={setCategory}
              ariaLabel="กรองตามหมวดหมู่"
              special={SPECIAL_CATS}
            />
          </div>

          <label className="tx-field">
            <span>ตั้งแต่วันที่</span>
            <input
              type="date"
              value={filter.start}
              onChange={setF('start')}
              aria-label="ตั้งแต่วันที่"
            />
          </label>

          <label className="tx-field">
            <span>ถึงวันที่</span>
            <input
              type="date"
              value={filter.end}
              onChange={setF('end')}
              aria-label="ถึงวันที่"
            />
          </label>

        </div>

        {/* มือถือ: ปุ่มเปิดแผงตัวกรอง (ประเภทอยู่ด้านบนเสมอ) */}
        <button type="button" className={`tx-ftoggle${fOpen ? ' on' : ''}`} aria-expanded={fOpen} onClick={() => setFOpen((v) => !v)} data-tx-ftoggle>
          <span><IconFilter size={14} /> {extraCount ? <>ตัวกรอง <b className="tx-fbadge">{extraCount}</b></> : 'หมวดหมู่ · ช่วงวันที่'}</span>
          <span className="tx-fchev">{fOpen ? '▴' : extraCount ? '▾' : 'ทั้งหมด ▾'}</span>
        </button>
        {fOpen && (
          <div className="tx-fact">
            <button type="button" className="btn btn-sm btn-light" onClick={() => { setPage(1); setFilter((f) => ({ ...f, category_id: '', start: '', end: '', type: SPECIAL_TYPES.includes(f.type) ? '' : f.type })); }}>ล้าง</button>
            <button type="button" className="btn btn-sm" onClick={() => setFOpen(false)} data-tx-fdone>เสร็จ</button>
          </div>
        )}
        {!fOpen && extraCount > 0 && (
          <div className="tx-fchips" data-tx-chips>
            {catChip && <span className="tx-fchip">{catChip.color && <i style={{ background: catChip.color }} />}{catChip.name}<button type="button" aria-label={`ลบตัวกรอง ${catChip.name}`} onClick={() => { setPage(1); setFilter((f) => ({ ...f, category_id: '', type: SPECIAL_TYPES.includes(f.type) ? '' : f.type })); }}>✕</button></span>}
            {rangeLabel && <span className="tx-fchip">{rangeLabel}<button type="button" aria-label="ลบตัวกรองช่วงวันที่" onClick={() => setRange('', '')}>✕</button></span>}
            <button type="button" className="tx-clear" onClick={clearFilters}>ล้างทั้งหมด</button>
          </div>
        )}
        </div>

        {/* กรอง "การออม": สรุปออมเข้า / ถอนออก / สุทธิ ตามช่วงที่กรอง */}
        {filter.type === 'saving' && savingSum && savingSum.count > 0 && (
          <div className="tx-sav-sum" data-tx-saving-sum>
            <span className="in">ออมเข้า <b>{money(savingSum.saved)}</b></span>
            <span className="out">ถอนออก <b>{money(savingSum.withdrawn)}</b></span>
            <span>สุทธิ <b>{money(savingSum.net)}</b></span>
            <span style={{ color: '#8A8177' }}>{savingSum.count} รายการ</span>
          </div>
        )}

        {/* ตารางรายการรายรับ-รายจ่าย */}
        <div className="transactions-table-wrap" ref={wrapRef}>

          <table className={`table transactions-table${rows.length > 0 ? ' has-rows' : ''}`}>

            <thead>
              <tr>
                <th className="tx-th-date">วันที่</th>
                <th className="tx-m-only">รายการ</th>
                <th className="tx-d-only tx-th-cat">หมวดหมู่</th>
                <th className="tx-d-only">บันทึก</th>
                <th className="num">จำนวนเงิน</th>
                <th className="actions">จัดการ</th>
              </tr>
            </thead>

            <tbody>

              {/* กรณีไม่มีข้อมูล */}
              {rows.length === 0 && (
                <tr className="empty-row">
                  <td colSpan="5" className="center-msg tx-empty" data-tx-empty>
                    {hasFilter ? (
                      <>
                        <strong>ไม่พบรายการตามตัวกรอง</strong>
                        ลองเปลี่ยนหรือล้างตัวกรอง
                        <br />
                        <button type="button" className="btn btn-sm btn-light" data-tx-empty-clear onClick={clearFilters}>
                          ล้างตัวกรอง
                        </button>
                      </>
                    ) : (
                      <>
                        <strong>ยังไม่มีรายการที่บันทึก</strong>
                        เพิ่มรายการได้ที่กล่อง “เพิ่มรายการใหม่” ด้านบน
                      </>
                    )}
                  </td>
                </tr>
              )}

              {/* แสดงข้อมูลแต่ละรายการ */}
              {rows.map((t) => (
                <tr key={t.transaction_id} className={isAdjust(t) ? 'tx-adj-row' : undefined}>

                  <td data-label="วันที่">
                    <span className="tx-d-only">{thDate(t.transaction_date)}</span>
                    <span className="tx-m-only tx-dshort"><ShortDate iso={t.transaction_date} /></span>
                  </td>

                  {/* มือถือ: รวมบันทึก + หมวดไว้คอลัมน์เดียว (จอคอมใช้ 2 คอลัมน์เดิม) */}
                  <td className="tx-m-only tx-item">
                    {isAdjust(t) ? (
                      <><span className={`tx-in${noteOpen === t.transaction_id ? ' open' : ''}`} onClick={toggleNote(t.transaction_id)}>{t.note || 'ปรับยอดเงินคงเหลือ'}</span><span className="tx-ic"><span className="tx-adj-cat"><IconScale />ปรับยอด</span></span></>
                    ) : isSaving(t) ? (
                      <><span className={`tx-in${noteOpen === t.transaction_id ? ' open' : ''}`} onClick={toggleNote(t.transaction_id)}>{t.type === 'withdraw' ? 'ถอนจากเป้า' : 'ออมเข้าเป้า'} {t.goal_name}{t.goal_state === 'deleted' ? ' (ลบเป้าแล้ว)' : ''}</span><span className="tx-ic"><span className={`tx-sav-cat${t.type === 'withdraw' ? ' w' : ''}`}><IconGoal />การออม</span>{t.reason ? ` · ${t.reason}` : ''}</span></>
                    ) : (
                      <><span className={`tx-in${t.note ? '' : ' none'}${noteOpen === t.transaction_id ? ' open' : ''}`} onClick={toggleNote(t.transaction_id)}>{t.note || '-'}</span><span className="tx-ic"><span className="dot" style={{ background: t.category_color }} />{t.category_name}{t.goal_used > 0 && <span className="tx-fund-tag"><IconGoalSm />จ่ายจากเงินออม</span>}</span></>
                    )}
                  </td>

                  {isAdjust(t) ? (
                    <>
                      <td data-label="หมวดหมู่">
                        <span className="tx-adj-cat" data-tx-adjust-cat><IconScale />ปรับยอด</span>
                      </td>
                      <td data-label="บันทึก">{t.note || '-'}</td>
                    </>
                  ) : isSaving(t) ? (
                    <>
                      <td data-label="หมวดหมู่">
                        <span className={`tx-sav-cat${t.type === 'withdraw' ? ' w' : ''}`} data-tx-saving-cat><IconGoal />การออม</span>
                      </td>
                      <td data-label="บันทึก" className="tx-sav-note" data-tx-saving-note>
                        <span className="tx-note-line">
                          <span>{t.type === 'withdraw' ? 'ถอนจากเป้า' : 'ออมเข้าเป้า'} {t.goal_name}{t.goal_state === 'deleted' && <span className="tx-sav-gone"> (ลบเป้าแล้ว)</span>}</span>
                          {t.reason && <small>· {t.reason}</small>}
                        </span>
                      </td>
                    </>
                  ) : (
                    <>
                  <td data-label="หมวดหมู่">
                    <span
                      className="dot"
                      style={{
                        background: t.category_color,
                      }}
                    />

                    {t.category_name}
                  </td>

                  <td data-label="บันทึก">
                    {t.goal_used > 0 ? (
                      <span className="tx-note-line">
                        {t.note && <span>{t.note}</span>}
                        <span className="tx-fund-tag" title={`ใช้เงินออม ${money(t.goal_used)}`} data-tx-fund-tag><IconGoalSm />จ่ายจากเงินออม: {t.goal_name}</span>
                      </span>
                    ) : (t.note || '-')}
                  </td>
                    </>
                  )}

                  <td
                    data-label="จำนวนเงิน"
                    className={`num ${t.type}`}
                  >
                    {/* ออมเข้าเป้า = เงินคงเหลือลด (−) / ถอนจากเป้า = เงินคงเหลือเพิ่ม (+) / ปรับยอด ตามทิศทาง */}
                    {t.type === 'income' || t.type === 'withdraw' || (isAdjust(t) && t.adj_dir !== 'out') ? '+' : '-'}
                    {money(t.amount)}
                  </td>

                  <td data-label="จัดการ" className="actions">
                    {/* มือถือ: ปุ่ม ⋯ เปิดเมนูแก้ไข/ลบ (จอคอมใช้ปุ่มเดิม) */}
                    {!(isSaving(t) && !t.editable && !t.deletable) && (
                      <span className="tx-m-only tx-more-wrap" data-tx-menu>
                        <button type="button" className="tx-more" aria-label="ตัวเลือก" aria-expanded={menuId === t.transaction_id} onClick={() => setMenuId(menuId === t.transaction_id ? null : t.transaction_id)} data-tx-more><IconMore /></button>
                        {menuId === t.transaction_id && (
                          <span className="tx-menu" role="menu">
                            {!(isSaving(t) && !t.editable) && <button type="button" role="menuitem" onClick={() => { setMenuId(null); startEdit(t); }}>แก้ไข</button>}
                            <button type="button" role="menuitem" className="d" onClick={() => { setMenuId(null); remove(t); }}>ลบ</button>
                          </span>
                        )}
                      </span>
                    )}
                    {isSaving(t) && !t.editable && t.deletable ? (
                      <span className="tx-actions">
                        <button className="btn btn-sm btn-danger tx-act" aria-label="ลบ" title="ลบ (ยกเลิกการย้ายเงินกลับ)" onClick={() => remove(t)}>
                          <span className="tx-ico"><IconTrash /></span>
                          <span className="tx-txt">ลบ</span>
                        </button>
                      </span>
                    ) : isSaving(t) && !t.editable ? (
                      <span className="tx-locked" title={t.goal_state === 'done' ? 'เป้าหมายนี้สำเร็จแล้ว ดูได้อย่างเดียว' : 'เป้าหมายถูกลบแล้ว ดูได้อย่างเดียว'} data-tx-locked><IconLockSm />ดูอย่างเดียว</span>
                    ) : (
                    /* ครอบปุ่มด้วย span (ไม่ใช้ display:flex ที่ตัว td) เส้นขอบแถวจึงต่อเนื่องไม่เหลื่อม */
                    <span className="tx-actions">
                      <button
                        className="btn btn-sm btn-light tx-act"
                        aria-label="แก้ไข"
                        title="แก้ไข"
                        onClick={() => startEdit(t)}
                      >
                        <span className="tx-ico"><IconEdit /></span>
                        <span className="tx-txt">แก้ไข</span>
                      </button>

                      <button
                        className="btn btn-sm btn-danger tx-act"
                        aria-label="ลบ"
                        title="ลบ"
                        onClick={() => remove(t)}
                      >
                        <span className="tx-ico"><IconTrash /></span>
                        <span className="tx-txt">ลบ</span>
                      </button>
                    </span>
                    )}
                  </td>

                </tr>
              ))}

            </tbody>
          </table>

        </div>

        {/* จอแคบมากจนตารางไม่พอดี: บอกให้เลื่อนไปทางขวา (ขึ้นเฉพาะเมื่อกว้างกว่าจอจริง ๆ) */}
        {rows.length > 0 && scrollable && <p className="tx-scroll-hint" data-tx-scroll-hint>เลื่อนตารางไปทางขวาเพื่อดูจำนวนเงินและปุ่มแก้ไข/ลบ</p>}

        {/* =================================
            PAGINATION
        ================================= */}

        <div className="pager">

          <button
            className="btn btn-light btn-sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            ก่อนหน้า
          </button>

          <span>
            หน้า {page} / {totalPages}
            {' '} (ทั้งหมด {pagination.total} รายการ)
          </span>

          <button
            className="btn btn-light btn-sm"
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
          >
            ถัดไป
          </button>

        </div>

      </div>

      {adjustEdit && (
        <BalanceAdjustModal
          tx={adjustEdit}
          onClose={() => setAdjustEdit(null)}
          onSaved={async () => { setAdjustEdit(null); await load(); }}
        />
      )}
      {savingEdit && (
        <SavingEditModal
          tx={savingEdit}
          onClose={() => setSavingEdit(null)}
          onSaved={async () => { setSavingEdit(null); await load(); }}
        />
      )}

      {/* =================================
          ADD / EDIT MODAL
      ================================= */}

      {showForm && (
        <div
          className="transaction-overlay"
          onClick={closeForm}
        >

          <div
            className="transaction-modal"
            onClick={(e) => e.stopPropagation()}
          >

            <h3>
              {editingId ? 'แก้ไขรายการ' : 'เพิ่มรายการ'}
            </h3>

            <form onSubmit={submit}>

              {/* ประเภทและหมวดหมู่ */}
              <div className="transaction-form-grid">

                <div>
                  <label>ประเภท</label>

                  {/* หน้าตาเดียวกับช่องหมวดหมู่ */}
                  <SoftSelect
                    options={[{ value: 'expense', label: 'รายจ่าย', dot: '#C98278' }, { value: 'income', label: 'รายรับ', dot: '#6F987B' }]}
                    value={form.type}
                    onChange={changeType}
                    placeholder="-- เลือกประเภท --"
                    invalidMessage="โปรดระบุประเภท"
                    ariaLabel="ประเภท"
                    disabled={!!editingId}
                    required
                    data-tx-form-type
                  />

                  {editingId && (
                    <small className="muted" data-type-locked>
                      เปลี่ยนประเภทไม่ได้ ถ้าเลือกผิดให้ลบแล้วเพิ่มใหม่
                    </small>
                  )}
                </div>

                <div>
                  <label>หมวดหมู่</label>

                  <CategorySelect
                    categories={cats}
                    type={form.type}
                    value={form.category_id}
                    onChange={(v) => setForm({ ...form, category_id: v })}
                    onCreated={addCat}
                    extra={editExtra}
                    placeholder={form.type ? '-- เลือกหมวดหมู่ --' : '-- เลือกประเภทก่อน --'}
                    disabled={!form.type}
                    required
                  />
                </div>

              </div>

              {/* จำนวนเงินและวันที่ */}
              <div className="transaction-form-grid">

                <div>
                  <label>จำนวนเงิน</label>

                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="0.00"
                    value={form.amount}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        amount: e.target.value,
                      })
                    }
                    required
                  />
                  <UnusualHint info={unusual.info} />
                </div>

                <div>
                  <label>วันที่</label>

                  <input
                    type="date"
                    value={form.transaction_date}
                    onChange={(e) => {
                      setFutureAsk(false);
                      setForm({
                        ...form,
                        transaction_date: e.target.value,
                      });
                    }}
                    required
                  />
                  {futureCheck && <FutureDateNote date={form.transaction_date} onToday={() => { setFutureAsk(false); setForm((f) => ({ ...f, transaction_date: today() })); }} />}
                </div>

              </div>

              {/* บันทึกช่วยจำ */}
              <div className="transaction-note-field">

                <label>บันทึกช่วยจำ</label>

                <input
                  type="text"
                  placeholder="ไม่บังคับ"
                  maxLength={200}
                  value={form.note}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      note: e.target.value,
                    })
                  }
                />

              </div>

              {/* เป็นงวดผ่อนไหม: เฉพาะเพิ่มใหม่ รายจ่าย และบันทึกช่วยจำมีคำว่า ผ่อน/งวด */}
              {formInstOn && (
                <InstallmentLinkBox plans={formOpenPlans} amount={form.amount} value={formInst || ''} onChange={setFormInst} busy={busy} onCreate={() => {
                  const amount = Number(form.amount);
                  if (!(amount > 0)) { setFormError('กรุณากรอกจำนวนเงินก่อน'); return; }
                  if (!form.category_id) { setFormError('กรุณาเลือกหมวดหมู่ก่อน'); return; }
                  setInstCreate({ source: 'form', name: instName(form.note), amount, transaction_date: form.transaction_date, category_id: form.category_id, note: form.note.trim() });
                }} />
              )}

              {/* จ่ายจากเงินออม: เฉพาะรายจ่าย และมีเป้าที่สำเร็จแล้วที่ยังมีเงินเหลือ */}
              {form.type === 'expense' && (formGoals.length > 0 || form.goal_id) && (
                <GoalFundPicker goals={formGoals} value={form.goal_id} amount={form.amount} onChange={(v) => setForm((fm) => ({ ...fm, goal_id: v }))} />
              )}

              {/* แจ้งเตือนข้อผิดพลาดในฟอร์ม */}
              {formError && (
                <div className="alert">
                  {formError}
                </div>
              )}

              {/* ปุ่มยกเลิกและบันทึก */}
              {futureAsk && futureCheck ? (
                <FutureConfirm date={form.transaction_date} busy={busy} onBack={() => setFutureAsk(false)} />
              ) : (
              <div className="transaction-form-actions">

                <button
                  type="button"
                  className="btn btn-light"
                  onClick={closeForm}
                  disabled={busy}
                >
                  ยกเลิก
                </button>

                <button
                  type="submit"
                  className="btn"
                  disabled={busy}
                >
                  {busy
                    ? 'กำลังบันทึก...'
                    : editingId
                      ? 'บันทึกการแก้ไข'
                      : 'เพิ่มรายการ'}
                </button>

              </div>
              )}

            </form>

          </div>

        </div>
      )}

      {/* =================================
          AI CONFIRMATION MODAL
      ================================= */}

      {showExport && <ExportCsvModal filter={filter} filterSummary={filterSummary} onClose={() => setShowExport(false)} />}

      {aiDraft && (
        <AiConfirmModal
          key={aiDraft.ai ? `${aiDraft.ai.event_id}-${aiDraft.ai.index}` : 'single'}
          draft={aiDraft}
          categories={activeCats}
          usableGoals={usableGoals}
          onCategoryCreated={addCat}
          onConfirm={confirmAiDraft}
          installmentPlans={instPlans}
          onCreateInstallment={(d) => setInstCreate(d)}
          onSkip={skipAiDraft}
          onClose={closeAiQueue}
          aiStatus={aiStatus}
          onAiStatusChange={setAiStatus}
          onUseAiDrafts={(ds) => setAiQueue((q) => [...ds, ...q.slice(1)])}
        />
      )}

      {instCreate && (
        <InstallmentModal
          plan={null}
          draft={{ from_tx: true, name: instCreate.name, per_amount: instCreate.amount, first_month: String(instCreate.transaction_date).slice(0, 7), due_day: Number(String(instCreate.transaction_date).slice(8, 10)) || '', category_id: instCreate.category_id }}
          categories={activeCats.filter((c) => c.type === 'expense')}
          history={[]}
          onCategoryCreated={addCat}
          onClose={() => setInstCreate(null)}
          onSaved={async (res) => {
            // สร้างแผนแล้ว: รายการที่กำลังบันทึก = งวดถัดไปที่ยังไม่จ่าย (งวดก่อนหน้าที่กรอก "จ่ายไปแล้ว" ไม่หักเงินซ้ำ)
            const d = instCreate;
            const plan = res && res.plan;
            setInstCreate(null);
            try {
              if (plan && plan.next_due) {
                await api.payInstallments({ items: [{ plan_id: plan.plan_id, n: plan.next_due.n, amount: d.amount }], date: d.transaction_date });
                if (d.source === 'form') closeForm(); // มาจากฟอร์มกรอกเอง: ปิดฟอร์ม (รายการถูกบันทึกผ่านรายการผ่อนแล้ว)
                else {
                  reportAi(aiDraft, 'confirmed', { type: 'expense', category_id: d.category_id, amount: d.amount, transaction_date: d.transaction_date, note: d.note });
                  setAiQueue((q) => q.slice(1));
                }
              }
              setError('');
            } catch (err) {
              setError(`สร้างรายการผ่อนแล้ว แต่บันทึกงวดนี้ไม่สำเร็จ: ${err.message || ''} ลองกด "จ่ายแล้ว" ในหน้าวางแผน › รายการผ่อน`);
            }
            refreshInst();
            await load();
            refreshBell();
          }}
        />
      )}

    </div>
  );
}
